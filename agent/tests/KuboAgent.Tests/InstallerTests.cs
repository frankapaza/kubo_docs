using KuboAgent;
using Xunit;

namespace KuboAgent.Tests;

[System.Runtime.Versioning.SupportedOSPlatform("windows")]
public class InstallerTests
{
    [Fact]
    public void ServiceArgs_create_quotes_the_path_with_spaces()
    {
        var a = Installer.ServiceArgs(false, @"C:\Program Files\KUBO\Agent\kubo-agent.exe");
        Assert.Equal("""create KuboAgent binPath= "\"C:\Program Files\KUBO\Agent\kubo-agent.exe\"" start= auto obj= LocalSystem DisplayName= "KUBO Agent" """.TrimEnd(), a);
    }

    [Fact]
    public void ServiceArgs_reconfigures_an_existing_service()
    {
        Assert.StartsWith("config KuboAgent binPath= ", Installer.ServiceArgs(true, @"C:\x\kubo-agent.exe"));
    }

    [Fact]
    public void ArgValue_reads_central_case_insensitively()
    {
        Assert.Equal("https://x.test", Installer.ArgValue(["--CENTRAL", "https://x.test"], "--central"));
        Assert.Null(Installer.ArgValue(["--central"], "--central"));
    }
}
