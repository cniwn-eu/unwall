using System;
using System.IO;
using Microsoft.Win32;
using System.Runtime.InteropServices;
using Obj = System.Collections.Generic.Dictionary<string, object>;

// Restore only the proxy we installed, never another program's replacement.
static class SystemProxy
{
    const string Key = @"Software\Microsoft\Windows\CurrentVersion\Internet Settings";
    static string Backup = Path.Combine(Client.Data, "proxy-backup.json");
    [DllImport("wininet.dll")]
    static extern bool InternetSetOption(IntPtr h, int option, IntPtr data, int size);
    static void Notify()
    {
        InternetSetOption(IntPtr.Zero, 39, IntPtr.Zero, 0);
        InternetSetOption(IntPtr.Zero, 37, IntPtr.Zero, 0);
    }
    internal static void Enable(int port)
    {
        if (Client.Smoke)
            throw new InvalidOperationException();
        string address = "127.0.0.1:" + port;
        using (var k = Registry.CurrentUser.OpenSubKey(Key, true))
        {
            if (!String.IsNullOrWhiteSpace(k.GetValue("AutoConfigURL") as string))
                throw new InvalidOperationException("В системе настроен сценарий PAC. Выберите режим TUN.");
            var original =
                new { address, ProxyServer = k.GetValue("ProxyServer"), ProxyEnable = k.GetValue("ProxyEnable") };
            File.WriteAllText(Backup + ".tmp", Engine.Json().Serialize(original));
            File.Move(Backup + ".tmp", Backup);
            k.SetValue("ProxyServer", address);
            k.SetValue("ProxyEnable", 1, RegistryValueKind.DWord);
        }
        Notify();
    }
    internal static void Restore()
    {
        if (Client.Smoke || !File.Exists(Backup))
            return;
        var old = Engine.Json().Deserialize<Obj>(File.ReadAllText(Backup));
        using (var k = Registry.CurrentUser.OpenSubKey(Key, true))
        {
            if ((string)k.GetValue("ProxyServer") == (string)old["address"])
            {
                bool enabled = Convert.ToInt32(k.GetValue("ProxyEnable")) == 1;
                foreach (string key in new[] { "ProxyEnable", "ProxyServer" })
                {
                    if (key == "ProxyEnable" && !enabled)
                        continue;
                    if (old[key] == null)
                        k.DeleteValue(key, false);
                    else
                        k.SetValue(key, old[key]);
                }
                Notify();
            }
        }
        File.Delete(Backup);
    }
}
