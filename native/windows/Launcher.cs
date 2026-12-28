using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Forms;
using System.Diagnostics;
[assembly:AssemblyTitle("Unwall")]
[assembly:AssemblyCompany("@cniwn")]
[assembly:AssemblyProduct("Unwall")]
[assembly:AssemblyVersion("2.0.1.0")]
[assembly:AssemblyFileVersion("2.0.1.0")]

static class Launcher
{
    [STAThread]
    static int Main(string[] args)
    {
        bool smoke = args.Length == 1 && args[0] == "--smoke-test";
        string arch = Environment.Is64BitProcess ? "x64" : "x86";
        string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Unwall");
        bool first;
        using (var mutex = new Mutex(true, "Local\\Unwall.Client.2" + (smoke ? ".Check." + arch : ""), out first))
        {
            if (!first)
            {
                if (!smoke)
                    MessageBox.Show("Unwall уже запущен.", "Unwall");
                return 2;
            }
            try
            {
                var user = new System.Security.Principal.WindowsPrincipal(
                    System.Security.Principal.WindowsIdentity.GetCurrent());
                if (user.IsInRole(System.Security.Principal.WindowsBuiltInRole.Administrator))
                    data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Unwall");
                string bin = Path.Combine(data, "app-" + arch + "-BUNDLE_ID");
                Directory.CreateDirectory(bin);
                using (var zip =
                           new ZipArchive(Assembly.GetExecutingAssembly().GetManifestResourceStream("bundle.zip")))
                {
                    foreach (var entry in zip.Entries)
                    {
                        string file = Path.Combine(bin, entry.FullName);
                        Directory.CreateDirectory(Path.GetDirectoryName(file));
                        if (File.Exists(file) && new FileInfo(file).Length == entry.Length)
                        {
                            using (var sha = SHA256.Create()) using (var input = entry.Open()) using (
                                var existing = File.OpenRead(file))
                            {
                                if (Convert.ToBase64String(sha.ComputeHash(existing)) ==
                                    Convert.ToBase64String(sha.ComputeHash(input)))
                                    continue;
                            }
                        }
                        using (var input = entry.Open()) using (var output = File.Create(file)) input.CopyTo(output);
                    }
                }
                using (var app = Process.Start(new ProcessStartInfo(
                           Path.Combine(bin, "Unwall.exe"), smoke ? "--smoke-test" : "") { UseShellExecute = false,
                                                                                           WorkingDirectory = bin }))
                {
                    app.WaitForExit();
                    return app.ExitCode;
                }
            }
            catch (Exception ex)
            {
                if (!smoke)
                    MessageBox.Show(ex.Message, "Unwall");
                return 1;
            }
        }
    }
}
