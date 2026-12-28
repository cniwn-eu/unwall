using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Obj = System.Collections.Generic.Dictionary<string, object>;
using System.Reflection;
[assembly:AssemblyTitle("Unwall")]
[assembly:AssemblyCompany("@cniwn")]
[assembly:AssemblyProduct("Unwall")]
[assembly:AssemblyVersion("2.0.1.0")]
[assembly:AssemblyFileVersion("2.0.1.0")]

class Client : Form
{
    const string Page = "https://unwall.invalid/index.html";
    internal static string Arch = Environment.Is64BitProcess ? "x64" : "x86";
    internal static string Data, Bin = Application.StartupPath;
    internal static bool Smoke;
    WebView2 view = new WebView2();
    Engine engine = new Engine();
    int result;
    [DllImport("user32.dll")]
    static extern bool ReleaseCapture();
    [DllImport("user32.dll")]
    static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr wp, IntPtr lp);
    [DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();
    [STAThread]
    static int Main(string[] args)
    {
        Smoke = args.Length == 1 && args[0] == "--smoke-test";
        Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Unwall",
                            Smoke ? "Check-" + Arch : "Client");
        Directory.CreateDirectory(Data);
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        System.Net.ServicePointManager.SecurityProtocol = System.Net.SecurityProtocolType.Tls12;
        try
        {
            using (var form = new Client())
            {
                Application.Run(form);
                return form.result;
            }
        }
        catch (Exception ex)
        {
            return Fail(ex);
        }
    }
    static int Fail(Exception ex)
    {
        if (Smoke)
            File.WriteAllText(Path.Combine(Data, "error.txt"), ex.ToString());
        else
            MessageBox.Show("Не удалось открыть Unwall. Проверьте установку Microsoft Edge WebView2 Runtime.\n" +
                                ex.Message,
                            "Unwall");
        return 1;
    }
    public Client()
    {
        Text = "Unwall";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.None;
        BackColor = view.DefaultBackgroundColor = Color.FromArgb(24, 25, 28);
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        float scale;
        using (var g = CreateGraphics()) scale = g.DpiX / 96f;
        MinimumSize = new Size((int)(368 * scale), (int)(490 * scale));
        Size = new Size(Math.Min(area.Width, (int)(950 * scale)), Math.Min(area.Height, (int)(640 * scale)));
        Padding = new Padding(4);
        view.Dock = DockStyle.Fill;
        Controls.Add(view);
        Shown += (s, e) => Init();
        FormClosing += (s, e) => engine.Dispose();
        Resize += (s, e) =>
        {
            if (WindowState == FormWindowState.Minimized)
                return;
            bool max = WindowState == FormWindowState.Maximized;
            Padding = new Padding(max ? 0 : 4);
            if (view.CoreWebView2 != null)
                view.ExecuteScriptAsync("window.windowState?.(" + (max ? "true" : "false") + ")");
        };
    }
    protected override void WndProc(ref Message m)
    {
        base.WndProc(ref m);
        if (m.Msg != 0x84 || WindowState != FormWindowState.Normal)
            return;
        Point p = PointToClient(Cursor.Position);
        int x = p.X < 5 ? -1 : p.X >= Width - 5 ? 1 : 0, y = p.Y < 5 ? -1 : p.Y >= Height - 5 ? 1 : 0;
        if (x != 0 || y != 0)
            m.Result = (IntPtr)(y < 0   ? (x < 0   ? 13
                                           : x > 0 ? 14
                                                   : 12)
                                : y > 0 ? (x < 0   ? 16
                                           : x > 0 ? 17
                                                   : 15)
                                        : (x < 0 ? 10 : 11));
    }
    async void Init()
    {
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Data, "WebView"));
            await view.EnsureCoreWebView2Async(env);
            var web = view.CoreWebView2;
            web.Settings.AreDefaultContextMenusEnabled = false;
            web.Settings.AreDevToolsEnabled = false;
            web.Settings.AreBrowserAcceleratorKeysEnabled = false;
            web.Settings.IsStatusBarEnabled = false;
            web.Settings.IsZoomControlEnabled = false;
            web.SetVirtualHostNameToFolderMapping("unwall.invalid", Path.Combine(Bin, "ui"),
                                                  CoreWebView2HostResourceAccessKind.Deny);
            web.NavigationStarting += (s, e) =>
            {
                if (e.Uri != Page)
                    e.Cancel = true;
            };
            web.NewWindowRequested += (s, e) => e.Handled = true;
            web.PermissionRequested += (s, e) => e.State =
                e.Uri == Page && e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead
                    ? CoreWebView2PermissionState.Allow
                    : CoreWebView2PermissionState.Deny;
            web.WebMessageReceived += MessageReceived;
            if (Smoke)
                web.NavigationCompleted += async (s, e) =>
                {
                    try
                    {
                        await Task.Delay(700);
                        string info = await web.ExecuteScriptAsync(
                            "[windows,document.querySelector('#arch').textContent,document.querySelector('h1')." +
                            "textContent,!!window.VPNCore,document.querySelector('#toggle').offsetWidth]");
                        File.WriteAllText(Path.Combine(Data, "check.json"), info);
                        if (!info.Contains(Arch) || !info.Contains("Отключено"))
                            throw new Exception(info);
                        using (var file = File.Create(Path.Combine(Data, "check.png")))
                            await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, file);
                        var initialSize = Size;
                        await web.ExecuteScriptAsync("S.subs=[demoGroup()];S.sel=S.subs[0].servers[2].id;render();");
                        await Task.Delay(450);
                        using (var file = File.Create(Path.Combine(Data, "sample.png")))
                            await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, file);
                        await web.ExecuteScriptAsync("document.querySelector('#max').click()");
                        await Task.Delay(350);
                        if (WindowState != FormWindowState.Maximized)
                            throw new Exception("Maximize failed");
                        await web.ExecuteScriptAsync("document.querySelector('#max').click()");
                        await Task.Delay(350);
                        if (WindowState != FormWindowState.Normal || Size != initialSize)
                            throw new Exception("Restore failed");
                        File.AppendAllText(Path.Combine(Data, "window.log"),
                                           DateTime.Now + " restored: " + Size + Environment.NewLine);
                        string config = await web.ExecuteScriptAsync(
                            "config(link('vless://" +
                            "00000000-0000-4000-8000-000000000000@127.0.0.1:12345?security=none&type=tcp#Local'))");
                        await Task.Run(() => engine.Check(config));
                    }
                    catch (Exception ex)
                    {
                        result = Fail(ex);
                    }
                    Close();
                };
            web.Navigate(Page);
        }
        catch (Exception ex)
        {
            result = Fail(ex);
            Close();
        }
    }
    async void MessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (e.Source != Page)
            return;
        string id = null, error = null;
        object value = true;
        try
        {
            var message = Engine.Json().Deserialize<Obj>(e.TryGetWebMessageAsString());
            id = (string)message["id"];
            string method = (string)message["method"];
            var args = (Obj)message["args"];
            switch (method)
            {
            case "min":
                WindowState = FormWindowState.Minimized;
                break;
            case "max":
                if (WindowState == FormWindowState.Maximized)
                    WindowState = FormWindowState.Normal;
                else
                {
                    var screen = Screen.FromControl(this);
                    var r = screen.WorkingArea;
                    r.Offset(-screen.Bounds.X, -screen.Bounds.Y);
                    MaximizedBounds = r;
                    WindowState = FormWindowState.Maximized;
                }
                break;
            case "exit":
                Close();
                return;
            case "move":
                if (MouseButtons == MouseButtons.Left)
                {
                    if (WindowState == FormWindowState.Maximized)
                    {
                        double ratio = (Cursor.Position.X - Left) / (double)Width;
                        WindowState = FormWindowState.Normal;
                        Location = new Point(Cursor.Position.X - (int)(Width * ratio), Cursor.Position.Y - 16);
                    }
                    ReleaseCapture();
                    SendMessage(Handle, 0xA1, (IntPtr)2, IntPtr.Zero);
                }
                break;
            case "arch":
                value = Arch;
                break;
            case "author":
                Process.Start(new ProcessStartInfo("https://t.me/cniwn") { UseShellExecute = true });
                break;
            default:
                value = await Task.Run(() => engine.Call(method, args));
                break;
            }
        }
        catch (InvalidOperationException ex)
        {
            error = ex.Message;
        }
        catch
        {
            error = "Не удалось выполнить запрос";
        }
        if (!IsDisposed && !Disposing && id != null)
            view.CoreWebView2.PostWebMessageAsJson(Engine.Json().Serialize(new { id, value, error }));
    }
}
