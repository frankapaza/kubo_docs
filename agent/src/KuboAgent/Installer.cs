using System.Diagnostics;
using System.Runtime.Versioning;
using System.Security.Principal;
using System.ServiceProcess;
using System.Text;

namespace KuboAgent;

/// <summary>
/// Instalación con doble clic: <c>kubo-agent.exe</c> abierto desde el Explorador (o
/// <c>kubo-agent install</c>) pide permisos de administrador, pide solo el token y deja el
/// servicio <c>KuboAgent</c> instalado y en marcha. El token se escribe directo en la
/// configuración protegida con DPAPI: no pasa por la línea de órdenes ni queda en un script.
/// </summary>
[SupportedOSPlatform("windows")]
internal static class Installer
{
    public const string DefaultCentral = "https://docs.kuboti.com";

    public static string InstallDirectory { get; } = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "KUBO", "Agent");

    public static int Install(string[] args)
    {
        var central = ArgValue(args, "--central") ?? DefaultCentral;
        Header();
        if (!IsAdministrator()) return RelaunchElevated("install", central);

        try
        {
            if (!AgentConfig.TryValidateCentralUrl(central, out var urlError))
            {
                Console.Error.WriteLine(urlError);
                return Done(3);
            }
            Console.WriteLine($"Central: {AgentConfig.NormalizeCentralUrl(central)}");
            Console.WriteLine();
            Console.WriteLine("Pegue el token del agente (kma_...). Se emite en Monitoreo > Sondas > Agentes > «Emitir token».");
            Console.WriteLine("No se muestra al escribir ni al pegar.");
            string? token = null;
            for (var attempt = 0; attempt < 3 && token is null; attempt++)
            {
                var t = ReadSecret("Token: ");
                if (AgentConfig.IsValidToken(t)) token = t;
                else Console.WriteLine("  Ese texto no es un token de agente (empieza con kma_). Inténtelo de nuevo.");
            }
            if (token is null) return Done(4);

            var exe = Path.Combine(InstallDirectory, "kubo-agent.exe");
            using var existing = FindService();
            Step("Deteniendo la versión anterior", () => StopIfRunning(existing));
            Step($"Copiando el agente a {InstallDirectory}", () => CopySelf(exe));
            Step("Guardando la configuración", () =>
            {
                var err = new StringWriter();
                var rc = Program.Configure(["--central", central, "--token", token], AgentConfig.DefaultDirectory, restrictAcl: true, TextWriter.Null, err);
                if (rc != 0) throw new InvalidOperationException(err.ToString().Trim());
            });
            Step("Registrando el servicio KuboAgent", () =>
            {
                Sc(ServiceArgs(existing is not null, exe));
                Sc($"description {Program.ServiceName} \"Agente de KUBO Monitoreo: envía CPU, memoria, discos, IIS, servicios y errores del visor de eventos.\"");
                Sc($"failure {Program.ServiceName} reset= 86400 actions= restart/60000/restart/60000/restart/60000");
                Sc($"failureflag {Program.ServiceName} 1");
            });
            Step("Iniciando el servicio", StartAndWait);

            Console.WriteLine();
            Console.ForegroundColor = ConsoleColor.Green;
            Console.WriteLine("Listo: el agente quedó instalado y enviando datos.");
            Console.ResetColor();
            Console.WriteLine("En unos minutos el servidor aparece «en línea» en Monitoreo > Sondas > Agentes.");
            Console.WriteLine("Puede borrar este archivo: el agente ya está copiado en Program Files.");
            return Done(0);
        }
        catch (Exception ex)
        {
            Console.WriteLine();
            Console.ForegroundColor = ConsoleColor.Red;
            Console.WriteLine($"No se pudo instalar: {ex.Message}");
            Console.ResetColor();
            Console.WriteLine("Si el servicio no arranca, revise el Visor de eventos > Aplicación, origen «KUBO Agent».");
            return Done(1);
        }
    }

    public static int Uninstall()
    {
        Header();
        if (!IsAdministrator()) return RelaunchElevated("uninstall", null);
        try
        {
            using var existing = FindService();
            if (existing is null)
            {
                Console.WriteLine("El servicio KuboAgent no está instalado.");
            }
            else
            {
                Step("Deteniendo el servicio", () => StopIfRunning(existing));
                Step("Eliminando el servicio", () => Sc($"delete {Program.ServiceName}"));
            }
            Step("Borrando la configuración y el token", () =>
            {
                if (Directory.Exists(AgentConfig.DefaultDirectory)) Directory.Delete(AgentConfig.DefaultDirectory, recursive: true);
            });
            var running = Environment.ProcessPath ?? "";
            if (!running.StartsWith(InstallDirectory, StringComparison.OrdinalIgnoreCase) && Directory.Exists(InstallDirectory))
            {
                Step($"Borrando {InstallDirectory}", () => Directory.Delete(InstallDirectory, recursive: true));
            }
            else if (Directory.Exists(InstallDirectory))
            {
                Console.WriteLine($"Borre a mano la carpeta {InstallDirectory} (este programa corre desde ahí).");
            }
            Console.WriteLine("Agente desinstalado.");
            return Done(0);
        }
        catch (Exception ex)
        {
            Console.WriteLine($"No se pudo desinstalar: {ex.Message}");
            return Done(1);
        }
    }

    /// <summary>Argumentos de <c>sc.exe</c> para crear o reconfigurar el servicio. La ruta va entre comillas dentro de binPath.</summary>
    internal static string ServiceArgs(bool exists, string exePath)
    {
        var bin = $"binPath= \"\\\"{exePath}\\\"\" start= auto obj= LocalSystem";
        return exists
            ? $"config {Program.ServiceName} {bin}"
            : $"create {Program.ServiceName} {bin} DisplayName= \"KUBO Agent\"";
    }

    internal static string? ArgValue(string[] args, string name)
    {
        var i = Array.FindIndex(args, a => string.Equals(a, name, StringComparison.OrdinalIgnoreCase));
        return i >= 0 && i + 1 < args.Length ? args[i + 1] : null;
    }

    // ------------------------------------------------------------------ pasos

    private static ServiceController? FindService() =>
        ServiceController.GetServices().FirstOrDefault(s => string.Equals(s.ServiceName, Program.ServiceName, StringComparison.OrdinalIgnoreCase));

    private static void StopIfRunning(ServiceController? svc)
    {
        if (svc is null) return;
        svc.Refresh();
        if (svc.Status == ServiceControllerStatus.Stopped) return;
        if (svc.Status != ServiceControllerStatus.StopPending) svc.Stop();
        svc.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(30));
    }

    private static void CopySelf(string destination)
    {
        var source = Environment.ProcessPath ?? throw new InvalidOperationException("No se pudo ubicar este ejecutable.");
        if (string.Equals(Path.GetFullPath(source), Path.GetFullPath(destination), StringComparison.OrdinalIgnoreCase)) return;
        Directory.CreateDirectory(InstallDirectory);
        File.Copy(source, destination, overwrite: true);
    }

    private static void StartAndWait()
    {
        using var svc = new ServiceController(Program.ServiceName);
        if (svc.Status != ServiceControllerStatus.Running) svc.Start();
        try
        {
            svc.WaitForStatus(ServiceControllerStatus.Running, TimeSpan.FromSeconds(30));
        }
        catch (System.ServiceProcess.TimeoutException)
        {
            throw new InvalidOperationException("El servicio no llegó a «En ejecución» en 30 segundos.");
        }
        // Si la configuración no sirve, el servicio arranca y se cae enseguida: se comprueba un momento después.
        Thread.Sleep(3000);
        svc.Refresh();
        if (svc.Status != ServiceControllerStatus.Running) throw new InvalidOperationException("El servicio arrancó pero se detuvo.");
    }

    private static void Sc(string arguments)
    {
        var psi = new ProcessStartInfo("sc.exe", arguments)
        {
            UseShellExecute = false,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true,
        };
        using var p = Process.Start(psi) ?? throw new InvalidOperationException("No se pudo ejecutar sc.exe.");
        var output = p.StandardOutput.ReadToEnd() + p.StandardError.ReadToEnd();
        p.WaitForExit();
        if (p.ExitCode != 0) throw new InvalidOperationException($"sc.exe {arguments.Split(' ')[0]} terminó con código {p.ExitCode}: {output.Trim()}");
    }

    private static void Step(string label, Action action)
    {
        Console.Write($"  • {label}… ");
        action();
        Console.ForegroundColor = ConsoleColor.Green;
        Console.WriteLine("listo");
        Console.ResetColor();
    }

    // ------------------------------------------------------------------ consola

    private static void Header()
    {
        try { Console.Title = "Instalador del agente de KUBO Monitoreo"; } catch (IOException) { }
        Console.WriteLine($"KUBO Monitoreo · agente de servidor {AgentInfo.Version}");
        Console.WriteLine(new string('─', 52));
    }

    private static bool IsAdministrator()
    {
        using var id = WindowsIdentity.GetCurrent();
        return new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator);
    }

    /// <summary>Se vuelve a abrir con «Ejecutar como administrador» (aviso de UAC).</summary>
    private static int RelaunchElevated(string command, string? central)
    {
        var psi = new ProcessStartInfo(Environment.ProcessPath!) { UseShellExecute = true, Verb = "runas" };
        psi.ArgumentList.Add(command);
        if (central is not null && central != DefaultCentral)
        {
            psi.ArgumentList.Add("--central");
            psi.ArgumentList.Add(central);
        }
        try
        {
            Process.Start(psi);
            return 0;
        }
        catch (System.ComponentModel.Win32Exception)
        {
            Console.WriteLine("Hace falta aceptar el permiso de administrador para instalar el servicio.");
            return Done(1);
        }
    }

    private static int Done(int code)
    {
        Console.WriteLine();
        Console.Write("Presione una tecla para cerrar…");
        try { Console.ReadKey(true); } catch (InvalidOperationException) { }
        return code;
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
}
