using System.Diagnostics;
using System.Runtime.Versioning;
using System.Security.Principal;
using System.ServiceProcess;
using System.Text;
using KuboAgent.Sampling;

namespace KuboAgent;

/// <summary>
/// Instalación con doble clic. <c>kubo-agent.exe</c> abierto desde el Explorador pide permisos de
/// administrador y:
/// <list type="bullet">
/// <item>si el agente no está instalado, pide el token, lo comprueba con la central y deja el
/// servicio <c>KuboAgent</c> instalado y en marcha;</item>
/// <item>si ya está instalado, ofrece cambiar el token, actualizar el agente a esta versión o
/// desinstalarlo.</item>
/// </list>
/// El token se escribe directo en la configuración protegida con DPAPI: no pasa por la línea de
/// órdenes ni queda en un script.
/// </summary>
[SupportedOSPlatform("windows")]
internal static class Installer
{
    public const string DefaultCentral = "https://docs.kuboti.com";

    public static string InstallDirectory { get; } = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "KUBO", "Agent");

    private static string InstalledExe => Path.Combine(InstallDirectory, "kubo-agent.exe");

    /// <summary>Doble clic: menú si ya está instalado; instalación si no.</summary>
    public static int Start(string[] args)
    {
        var central = ArgValue(args, "--central");
        Header();
        if (!IsAdministrator()) return RelaunchElevated("menu", central);

        using (var existing = FindService())
        {
            if (existing is null) return InstallElevated(central ?? DefaultCentral);
        }

        Console.WriteLine($"El agente ya está instalado en este servidor (servicio KuboAgent: {ServiceStatusText()}).");
        Console.WriteLine();
        Console.WriteLine("  1. Cambiar el token");
        Console.WriteLine($"  2. Actualizar el agente a esta versión ({AgentInfo.Version}), sin cambiar el token");
        Console.WriteLine("  3. Desinstalar el agente");
        Console.WriteLine("  4. Salir sin cambiar nada");
        Console.WriteLine();
        switch (ReadChoice("Elija una opción (1-4): ", '1', '2', '3', '4'))
        {
            case '1': return ChangeTokenElevated(central);
            case '2': return UpdateElevated();
            case '3':
                Console.WriteLine();
                if (ReadChoice("Se detiene el servicio y se borran el agente, su configuración y el token. ¿Continuar? (S/N): ", 'S', 'N') != 'S')
                {
                    Console.WriteLine("No se cambió nada.");
                    return Done(0);
                }
                return UninstallElevated();
            default:
                return Done(0);
        }
    }

    public static int Install(string[] args)
    {
        var central = ArgValue(args, "--central") ?? DefaultCentral;
        Header();
        if (!IsAdministrator()) return RelaunchElevated("install", central);
        return InstallElevated(central);
    }

    public static int ChangeToken(string[] args)
    {
        Header();
        if (!IsAdministrator()) return RelaunchElevated("token", ArgValue(args, "--central"));
        return ChangeTokenElevated(ArgValue(args, "--central"));
    }

    public static int Uninstall()
    {
        Header();
        if (!IsAdministrator()) return RelaunchElevated("uninstall", null);
        return UninstallElevated();
    }

    // ------------------------------------------------------------------ acciones (ya como administrador)

    private static int InstallElevated(string central)
    {
        try
        {
            if (!AgentConfig.TryValidateCentralUrl(central, out var urlError))
            {
                Console.Error.WriteLine(urlError);
                return Done(3);
            }
            Console.WriteLine($"Central: {AgentConfig.NormalizeCentralUrl(central)}");
            var token = AskToken(central);
            if (token is null) return Done(4);

            using var existing = FindService();
            Console.WriteLine();
            Step("Deteniendo la versión anterior", () => StopIfRunning(existing));
            Step($"Copiando el agente a {InstallDirectory}", () => CopySelf(InstalledExe));
            Step("Guardando la configuración", () => SaveConfig(central, token));
            Step("Registrando el servicio KuboAgent", () => RegisterService(existing is not null));
            Step("Iniciando el servicio", StartAndWait);

            Success("Listo: el agente quedó instalado y enviando datos.");
            Console.WriteLine("En unos minutos el servidor aparece con su última muestra en Monitoreo > Sondas > Agentes.");
            Console.WriteLine("Puede borrar este archivo: el agente ya está copiado en Program Files.");
            Console.WriteLine("Para cambiar el token o desinstalar, vuelva a abrir kubo-agent.exe.");
            return Done(0);
        }
        catch (Exception ex)
        {
            return Failure("No se pudo instalar", ex);
        }
    }

    private static int ChangeTokenElevated(string? centralArg)
    {
        try
        {
            using var existing = FindService();
            if (existing is null)
            {
                Console.WriteLine("El agente no está instalado: se instala ahora.");
                return InstallElevated(centralArg ?? DefaultCentral);
            }

            var central = centralArg ?? CurrentCentral() ?? DefaultCentral;
            if (!AgentConfig.TryValidateCentralUrl(central, out var urlError))
            {
                Console.Error.WriteLine(urlError);
                return Done(3);
            }
            Console.WriteLine();
            Console.WriteLine($"Central: {AgentConfig.NormalizeCentralUrl(central)}");
            Console.WriteLine("El token nuevo reemplaza al actual. Emita uno en Monitoreo > Sondas > Agentes > «Emitir token».");
            var token = AskToken(central);
            if (token is null) return Done(4);

            Console.WriteLine();
            Step("Deteniendo el servicio", () => StopIfRunning(existing));
            Step("Guardando el token nuevo", () => SaveConfig(central, token));
            Step("Iniciando el servicio", StartAndWait);

            Success("Listo: el agente usa el token nuevo.");
            return Done(0);
        }
        catch (Exception ex)
        {
            return Failure("No se pudo cambiar el token", ex);
        }
    }

    private static int UpdateElevated()
    {
        try
        {
            using var existing = FindService();
            if (existing is null)
            {
                Console.WriteLine("El agente no está instalado: se instala ahora.");
                return InstallElevated(DefaultCentral);
            }
            if (!File.Exists(Path.Combine(AgentConfig.DefaultDirectory, AgentConfig.FileName)))
            {
                Console.WriteLine("No se encontró la configuración del agente: hace falta el token.");
                return ChangeTokenElevated(null);
            }

            Console.WriteLine();
            Step("Deteniendo el servicio", () => StopIfRunning(existing));
            Step($"Copiando esta versión a {InstallDirectory}", () => CopySelf(InstalledExe));
            Step("Actualizando el servicio KuboAgent", () => RegisterService(exists: true));
            Step("Iniciando el servicio", StartAndWait);

            Success($"Listo: el agente quedó en la versión {AgentInfo.Version}, con el mismo token.");
            return Done(0);
        }
        catch (Exception ex)
        {
            return Failure("No se pudo actualizar", ex);
        }
    }

    private static int UninstallElevated()
    {
        try
        {
            using var existing = FindService();
            Console.WriteLine();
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
            Success("Agente desinstalado.");
            Console.WriteLine("Revoque también su token en Monitoreo > Sondas > Agentes.");
            return Done(0);
        }
        catch (Exception ex)
        {
            return Failure("No se pudo desinstalar", ex);
        }
    }

    // ------------------------------------------------------------------ token

    /// <summary>
    /// Pide el token, revisa su forma y lo comprueba con la central enviando una muestra real.
    /// Devuelve <c>null</c> si tras tres intentos no hay uno que sirva.
    /// </summary>
    private static string? AskToken(string central)
    {
        Console.WriteLine();
        Console.WriteLine("Pegue el token del agente (kma_...) con clic derecho o Ctrl+V y pulse Enter.");
        Console.WriteLine($"Por seguridad se ve un asterisco por cada carácter. Un token completo mide {TokenInput.Length}.");
        for (var attempt = 0; attempt < 3; attempt++)
        {
            var token = ReadSecret("Token: ");
            var problem = TokenInput.Problem(token);
            if (problem is not null)
            {
                Warn($"  {problem}");
                continue;
            }

            Console.Write("  • Comprobando el token con la central… ");
            var result = VerifyToken(central, token);
            if (result.Ok)
            {
                Ok("aceptado");
                return token;
            }
            if (result.Status == 401)
            {
                Bad("rechazado");
                Warn("  La central no reconoce ese token: es de otro servidor, se revocó o se emitió uno más nuevo. Emita uno nuevo y péguelo.");
                continue;
            }

            Warn("no se pudo comprobar");
            Warn($"  {result.Message}");
            if (ReadChoice("  ¿Guardarlo igual? El agente lo seguirá intentando solo. (S/N): ", 'S', 'N') == 'S') return token;
        }
        Bad("No se recibió un token válido. No se cambió nada.");
        return null;
    }

    /// <summary>Envía una muestra de este equipo con el token: es la misma llamada que hará el servicio.</summary>
    private static SendResult VerifyToken(string central, string token)
    {
        try
        {
            using var cpu = new CpuReader();
            var sample = Program.NewSampleBuilder(cpu, logger: null).Build([], DateTime.UtcNow);
            using var client = new CentralClient(central, token, AgentInfo.Version);
            return client.SendAsync(sample).GetAwaiter().GetResult();
        }
        catch (Exception ex)
        {
            return new SendResult(false, null, null, 0, $"No se pudo preparar la comprobación: {ex.Message}");
        }
    }

    private static void SaveConfig(string central, string token)
    {
        var err = new StringWriter();
        var rc = Program.Configure(["--central", central, "--token", token], AgentConfig.DefaultDirectory, restrictAcl: true, TextWriter.Null, err);
        if (rc != 0) throw new InvalidOperationException(err.ToString().Trim());
    }

    private static string? CurrentCentral()
    {
        try
        {
            return AgentConfig.Load(AgentConfig.DefaultDirectory).CentralUrl;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidOperationException or FormatException or System.Text.Json.JsonException)
        {
            return null;
        }
    }

    // ------------------------------------------------------------------ servicio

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

    private static void RegisterService(bool exists)
    {
        Sc(ServiceArgs(exists, InstalledExe));
        Sc($"description {Program.ServiceName} \"Agente de KUBO Monitoreo: envía CPU, memoria, discos, IIS, servicios y errores del visor de eventos.\"");
        Sc($"failure {Program.ServiceName} reset= 86400 actions= restart/60000/restart/60000/restart/60000");
        Sc($"failureflag {Program.ServiceName} 1");
    }

    private static ServiceController? FindService() =>
        ServiceController.GetServices().FirstOrDefault(s => string.Equals(s.ServiceName, Program.ServiceName, StringComparison.OrdinalIgnoreCase));

    private static string ServiceStatusText()
    {
        using var svc = FindService();
        return svc?.Status switch
        {
            ServiceControllerStatus.Running => "en ejecución",
            ServiceControllerStatus.Stopped => "detenido",
            null => "no instalado",
            var s => s.ToString()!,
        };
    }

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
        Ok("listo");
    }

    // ------------------------------------------------------------------ consola

    private static void Header()
    {
        try { Console.Title = "Instalador del agente de KUBO Monitoreo"; } catch (IOException) { }
        Console.WriteLine($"KUBO Monitoreo · agente de servidor {AgentInfo.Version}");
        Console.WriteLine(new string('─', 52));
    }

    private static void Ok(string text) => WriteColor(ConsoleColor.Green, text);

    private static void Bad(string text) => WriteColor(ConsoleColor.Red, text);

    private static void Warn(string text) => WriteColor(ConsoleColor.Yellow, text);

    private static void Success(string text)
    {
        Console.WriteLine();
        Ok(text);
    }

    private static int Failure(string what, Exception ex)
    {
        Console.WriteLine();
        Bad($"{what}: {ex.Message}");
        Console.WriteLine("Si el servicio no arranca, revise el Visor de eventos > Aplicación, origen «KUBO Agent».");
        return Done(1);
    }

    private static void WriteColor(ConsoleColor color, string text)
    {
        Console.ForegroundColor = color;
        Console.WriteLine(text);
        Console.ResetColor();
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
            Console.WriteLine("Hace falta aceptar el permiso de administrador para administrar el servicio.");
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

    /// <summary>Espera una de las teclas permitidas (sin distinguir mayúsculas) y la devuelve en mayúscula.</summary>
    private static char ReadChoice(string prompt, params char[] allowed)
    {
        Console.Write(prompt);
        while (true)
        {
            var c = char.ToUpperInvariant(Console.ReadKey(true).KeyChar);
            if (Array.IndexOf(allowed, c) >= 0)
            {
                Console.WriteLine(c);
                return c;
            }
        }
    }

    /// <summary>
    /// Lee sin mostrar lo escrito: un asterisco por carácter, para que se note que el pegado
    /// llegó y no se pegue dos veces. Al terminar dice cuántos caracteres recibió.
    /// </summary>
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
                if (sb.Length > 0)
                {
                    sb.Length--;
                    Console.Write("\b \b");
                }
                continue;
            }
            if (!char.IsControl(k.KeyChar))
            {
                sb.Append(k.KeyChar);
                Console.Write('*');
            }
        }
        Console.WriteLine(sb.Length > 0 ? $"  ({sb.Length} caracteres)" : "");
        return sb.ToString().Trim();
    }
}
