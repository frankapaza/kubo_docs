using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

namespace KuboMonitorInstaller;

/// <summary>
/// Instala el motor de la oficina como servicio de Windows. Hace lo mismo que
/// instalar-motor.ps1, sin PowerShell: copia node20\ y engine\ a
/// C:\Program Files\KUBO, pide el token kmp_ (sin mostrarlo), instala el
/// servicio con el usuario de escritorio detectado y muestra su estado.
/// </summary>
internal static partial class Program
{
    private const string ServiceName = "KuboMonitorEngine";
    private const string DefaultCentral = "https://docs.kuboti.com";
    private static readonly string Dest = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "KUBO");

    private static int Main(string[] args)
    {
        Console.OutputEncoding = Encoding.UTF8;
        Console.Title = "Instalador de KUBO Monitor";
        try
        {
            Run(args);
            return 0;
        }
        catch (Exception e)
        {
            Console.ForegroundColor = ConsoleColor.Red;
            Console.WriteLine();
            Console.WriteLine("No se pudo completar la instalación:");
            Console.WriteLine("  " + e.Message);
            Console.ResetColor();
            Pause();
            return 1;
        }
    }

    private static void Run(string[] args)
    {
        Header();
        var src = AppContext.BaseDirectory;
        foreach (var d in new[] { "node20", "engine" })
        {
            if (!Directory.Exists(Path.Combine(src, d)))
                throw new InvalidOperationException(
                    $"No encuentro la carpeta «{d}» junto a este instalador. Descomprime el paquete completo y vuelve a abrirlo.");
        }

        var central = ArgValue(args, "--central") ?? DefaultCentral;
        var detected = InteractiveUser() ?? $"{Environment.UserDomainName}\\{Environment.UserName}";

        // Revisión sin cambios: comprueba el paquete y el usuario, no instala nada.
        if (args.Contains("--comprobar"))
        {
            Ok($"   Paquete completo en {src}");
            Ok($"   Usuario de escritorio detectado: {detected}");
            Ok($"   Central: {central}");
            var w = Directory.GetFiles(src, "KUBO-Monitor-Setup-*.exe").FirstOrDefault();
            Ok($"   Instalador del widget: {(w == null ? "no está en la carpeta" : Path.GetFileName(w))}");
            return;
        }

        Step(1, "Usuario de escritorio que usará el widget");
        Console.Write($"   Detectado: {detected}. Enter para aceptar o escribe otro (DOMINIO\\usuario): ");
        var typed = Console.ReadLine()?.Trim();
        var user = string.IsNullOrEmpty(typed) ? detected : typed;
        if (!user.Contains('\\')) user = $"{Environment.MachineName}\\{user}";

        Step(2, "Token de la sonda");
        Console.WriteLine("   Créalo en Kubo Platform → Monitoreo → Sondas → (tu sonda) → Emitir token.");
        string token;
        while (true)
        {
            token = ReadSecret("   Pega el token kmp_ (no se muestra) y presiona Enter: ");
            if (TokenRegex().IsMatch(token)) break;
            Warn("   El token debe empezar con kmp_ y no llevar espacios. Inténtalo de nuevo.");
        }

        Step(3, $"Copiando Node y el motor a {Dest}");
        RunQuiet("sc.exe", $"stop {ServiceName}", ignoreErrors: true);
        Directory.CreateDirectory(Dest);
        foreach (var d in new[] { "node20", "engine" })
        {
            var code = RunQuiet("robocopy.exe",
                $"\"{Path.Combine(src, d)}\" \"{Path.Combine(Dest, d)}\" /MIR /NFL /NDL /NJH /NJS /NP",
                ignoreErrors: true);
            if (code >= 8) throw new InvalidOperationException($"No se pudo copiar «{d}» (robocopy {code}).");
        }
        var node = Path.Combine(Dest, "node20", "node.exe");

        Step(4, "Instalando el servicio KUBO Monitor Engine");
        var psi = new ProcessStartInfo(node)
        {
            WorkingDirectory = Path.Combine(Dest, "engine"),
            UseShellExecute = false,
            RedirectStandardInput = true,
        };
        psi.ArgumentList.Add(Path.Combine("dist", "service", "install.js"));
        psi.ArgumentList.Add("--user");
        psi.ArgumentList.Add(user);
        psi.ArgumentList.Add("--central");
        psi.ArgumentList.Add(central);
        psi.ArgumentList.Add("--token-stdin");
        using (var p = Process.Start(psi) ?? throw new InvalidOperationException("No se pudo iniciar Node."))
        {
            // El token va por la entrada estándar: no queda en la línea de comandos ni en el historial.
            p.StandardInput.Write(token);
            p.StandardInput.Close();
            token = string.Empty;
            p.WaitForExit();
            if (p.ExitCode != 0) throw new InvalidOperationException($"El instalador del motor terminó con código {p.ExitCode}.");
        }

        Step(5, "Estado del servicio");
        Thread.Sleep(5000);
        var state = ServiceState();
        if (state == "RUNNING") Ok("   KUBO Monitor Engine está funcionando.");
        else Warn($"   El servicio quedó en estado {state ?? "desconocido"}. Revisa los registros en {Dest}\\engine.");

        var widget = Directory.GetFiles(src, "KUBO-Monitor-Setup-*.exe").OrderByDescending(f => f).FirstOrDefault();
        Console.WriteLine();
        if (widget != null)
        {
            Console.Write("¿Instalar ahora el widget de escritorio? (S/n): ");
            var answer = Console.ReadLine()?.Trim().ToLowerInvariant();
            if (answer is "" or "s" or "si" or "sí" or null)
            {
                // Por explorer.exe: el widget se instala sin permisos de administrador, para el usuario.
                Process.Start(new ProcessStartInfo("explorer.exe", $"\"{widget}\"") { UseShellExecute = false });
                Ok("   Se abrió el instalador del widget.");
            }
        }
        Console.WriteLine();
        Ok("Listo.");
        Pause();
    }

    // ------------------------------------------------------------------ consola

    private static void Header()
    {
        Console.ForegroundColor = ConsoleColor.Cyan;
        Console.WriteLine("==============================================");
        Console.WriteLine("   KUBO Monitor · instalador del motor");
        Console.WriteLine("==============================================");
        Console.ResetColor();
    }

    private static void Step(int n, string text)
    {
        Console.WriteLine();
        Console.ForegroundColor = ConsoleColor.White;
        Console.WriteLine($"{n}/5 {text}");
        Console.ResetColor();
    }

    private static void Ok(string text)
    {
        Console.ForegroundColor = ConsoleColor.Green;
        Console.WriteLine(text);
        Console.ResetColor();
    }

    private static void Warn(string text)
    {
        Console.ForegroundColor = ConsoleColor.Yellow;
        Console.WriteLine(text);
        Console.ResetColor();
    }

    private static void Pause()
    {
        Console.WriteLine();
        Console.Write("Presiona una tecla para cerrar…");
        try { Console.ReadKey(true); } catch (InvalidOperationException) { }
    }

    /// <summary>Lee sin mostrar lo que se escribe (o se pega).</summary>
    private static string ReadSecret(string prompt)
    {
        Console.Write(prompt);
        var sb = new StringBuilder();
        while (true)
        {
            var k = Console.ReadKey(true);
            if (k.Key == ConsoleKey.Enter) break;
            if (k.Key == ConsoleKey.Backspace)
            {
                if (sb.Length > 0) sb.Length--;
                continue;
            }
            if (!char.IsControl(k.KeyChar)) sb.Append(k.KeyChar);
        }
        Console.WriteLine(sb.Length > 0 ? $" ({sb.Length} caracteres)" : "");
        return sb.ToString().Trim();
    }

    private static string? ArgValue(string[] args, string name)
    {
        var i = Array.IndexOf(args, name);
        return i >= 0 && i + 1 < args.Length ? args[i + 1] : null;
    }

    [GeneratedRegex(@"^kmp_\S+$")]
    private static partial Regex TokenRegex();

    // ------------------------------------------------------------------ procesos

    private static int RunQuiet(string file, string arguments, bool ignoreErrors)
    {
        var psi = new ProcessStartInfo(file, arguments)
        {
            UseShellExecute = false,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true,
        };
        using var p = Process.Start(psi) ?? throw new InvalidOperationException($"No se pudo ejecutar {file}.");
        p.StandardOutput.ReadToEnd();
        p.StandardError.ReadToEnd();
        p.WaitForExit();
        if (!ignoreErrors && p.ExitCode != 0) throw new InvalidOperationException($"{file} terminó con código {p.ExitCode}.");
        return p.ExitCode;
    }

    private static string? ServiceState()
    {
        var psi = new ProcessStartInfo("sc.exe", $"query {ServiceName}")
        {
            UseShellExecute = false,
            RedirectStandardOutput = true,
            CreateNoWindow = true,
        };
        using var p = Process.Start(psi);
        if (p == null) return null;
        var output = p.StandardOutput.ReadToEnd();
        p.WaitForExit();
        var m = Regex.Match(output, @"STATE\s*:\s*\d+\s+(\w+)");
        return m.Success ? m.Groups[1].Value : null;
    }

    // ------------------------------------------------------------------ usuario de escritorio

    /// <summary>
    /// El usuario con sesión abierta en la consola. Con UAC, este proceso puede
    /// correr como otra cuenta de administrador; el widget es del usuario de la sesión.
    /// </summary>
    private static string? InteractiveUser()
    {
        try
        {
            var session = WTSGetActiveConsoleSessionId();
            if (session == 0xFFFFFFFF) return null;
            var user = QuerySession(session, 5 /* WTSUserName */);
            var domain = QuerySession(session, 7 /* WTSDomainName */);
            return string.IsNullOrEmpty(user) ? null : $"{domain}\\{user}";
        }
        catch
        {
            return null;
        }
    }

    private static string? QuerySession(uint session, int infoClass)
    {
        if (!WTSQuerySessionInformationW(IntPtr.Zero, session, infoClass, out var buffer, out _)) return null;
        try { return Marshal.PtrToStringUni(buffer); }
        finally { WTSFreeMemory(buffer); }
    }

    [LibraryImport("kernel32.dll")]
    private static partial uint WTSGetActiveConsoleSessionId();

    [LibraryImport("wtsapi32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool WTSQuerySessionInformationW(IntPtr server, uint sessionId, int infoClass, out IntPtr buffer, out uint bytes);

    [LibraryImport("wtsapi32.dll")]
    private static partial void WTSFreeMemory(IntPtr memory);
}
