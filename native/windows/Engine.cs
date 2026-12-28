using System;
using System.IO;
using System.Text;
using System.Net;
using System.Net.Sockets;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Security.Principal;
using System.Web.Script.Serialization;
using System.Collections;
using System.Collections.Generic;
using Obj = System.Collections.Generic.Dictionary<string, object>;

class Engine : IDisposable
{
    internal static JavaScriptSerializer Json()
    {
        return new JavaScriptSerializer { MaxJsonLength = 24000000 };
    }
    readonly object gate = new object();
    readonly HashSet<Process> children = new HashSet<Process>();
    Process main;
    int metrics;
    bool disposed;
    long lastUp, lastDown;
    Stopwatch clock = new Stopwatch();
    static string GeoPath = Path.Combine(Client.Data, "geo");
    static string[] GeoFiles = { "geoip.dat", "geosite.dat" };
    internal Engine()
    {
        SystemProxy.Restore();
    }
    static int Port()
    {
        var s = new TcpListener(IPAddress.Loopback, 0);
        s.Start();
        try
        {
            return ((IPEndPoint)s.LocalEndpoint).Port;
        }
        finally
        {
            s.Stop();
        }
    }
    static void Free(int port)
    {
        var s = new TcpListener(IPAddress.Loopback, port);
        s.ExclusiveAddressUse = true;
        try
        {
            s.Start();
        }
        catch
        {
            throw new InvalidOperationException("Порт " + port + " занят. Измените его в настройках.");
        }
        finally
        {
            s.Stop();
        }
    }
    static int HttpPort(Obj cfg)
    {
        int port = 0;
        foreach (Obj input in (IEnumerable)cfg["inbounds"])
        {
            if ((string)input["protocol"] == "tun")
                continue;
            int p = Convert.ToInt32(input["port"]);
            Free(p);
            if ((string)input["protocol"] == "http")
                port = p;
        }
        if (port == 0)
            throw new InvalidOperationException("Нет HTTP-входа");
        return port;
    }
    Process Launch(Obj cfg, int port)
    {
        var info = new ProcessStartInfo(Path.Combine(Client.Bin, "xray.exe"), "run -c stdin:") {
            WorkingDirectory = Client.Bin, UseShellExecute = false,      CreateNoWindow = true,
            RedirectStandardInput = true,  RedirectStandardError = true, RedirectStandardOutput = true
        };
        info.EnvironmentVariables["XRAY_LOCATION_ASSET"] =
            Array.TrueForAll(GeoFiles, n => File.Exists(Path.Combine(GeoPath, n))) ? GeoPath : Client.Bin;
        var process = new Process { StartInfo = info };
        lock (gate)
        {
            if (disposed)
                throw new ObjectDisposedException("Unwall");
            process.Start();
            children.Add(process);
        }
        try
        {
            process.BeginErrorReadLine();
            process.BeginOutputReadLine();
            byte[] bytes = Encoding.UTF8.GetBytes(Json().Serialize(cfg));
            using (var input = process.StandardInput.BaseStream) input.Write(bytes, 0, bytes.Length);
            for (int i = 0; i < 160 && !process.HasExited; i++)
            {
                Thread.Sleep(40);
                using (var socket = new TcpClient())
                try
                {
                    if (socket.ConnectAsync(IPAddress.Loopback, port).Wait(90) && socket.Connected &&
                        !process.HasExited)
                        return process;
                }
                catch (AggregateException)
                {
                }
            }
            throw new InvalidOperationException("Не удалось запустить Xray. Проверьте настройки и профиль.");
        }
        catch
        {
            Kill(process);
            throw;
        }
    }
    void Kill(Process p)
    {
        lock (gate)
        {
            if (p == null || !children.Remove(p))
                return;
            try
            {
                if (!p.HasExited)
                {
                    p.Kill();
                    p.WaitForExit(2000);
                }
            }
            catch
            {
            }
            p.Dispose();
        }
    }
    void Stop()
    {
        lock (gate)
        {
            var p = main;
            main = null;
            try
            {
                SystemProxy.Restore();
            }
            finally
            {
                Kill(p);
            }
        }
    }
    public void Dispose()
    {
        lock (gate)
        {
            disposed = true;
            try
            {
                Stop();
            }
            finally
            {
                foreach (var p in new List<Process>(children))
                    Kill(p);
            }
        }
    }
    void Start(Obj cfg, bool tun)
    {
        lock (gate)
        {
            if (Client.Smoke || disposed)
                throw new InvalidOperationException();
            if (tun && !new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator))
                throw new InvalidOperationException("Для TUN запустите Unwall от имени администратора");
            Stop();
            int port = HttpPort(cfg);
            metrics = Port();
            cfg["metrics"] = new { tag = "metrics", listen = "127.0.0.1:" + metrics };
            try
            {
                main = Launch(cfg, port);
                var p = main;
                p.Exited += (s, e) =>
                {
                    lock (gate)
                    {
                        if (main == p)
                            Stop();
                    }
                };
                p.EnableRaisingEvents = true;
                if (p.HasExited)
                    throw new InvalidOperationException("Ядро завершило работу");
                if (!tun)
                    SystemProxy.Enable(port);
                lastUp = lastDown = 0;
                clock.Restart();
            }
            catch
            {
                Stop();
                throw;
            }
        }
    }
    object Stats()
    {
        lock (gate)
        {
            if (main == null || main.HasExited)
                return new { running = false };
            try
            {
                var req = WebRequest.CreateHttp("http://127.0.0.1:" + metrics + "/debug/vars");
                req.Proxy = null;
                req.Timeout = req.ReadWriteTimeout = 750;
                Obj data;
                using (var res = req.GetResponse()) using (var reader = new StreamReader(res.GetResponseStream()))
                    data = Json().Deserialize<Obj>(reader.ReadToEnd());
                var stats = (Obj)((Obj)data["stats"])["outbound"];
                long u = 0, d = 0;
                foreach (var key in new[] { "proxy", "direct" })
                    if (stats.ContainsKey(key))
                    {
                        var row = (Obj)stats[key];
                        if (row.ContainsKey("uplink"))
                            u += Convert.ToInt64(row["uplink"]);
                        if (row.ContainsKey("downlink"))
                            d += Convert.ToInt64(row["downlink"]);
                    }
                double factor = .008 / Math.Max(1, clock.ElapsedMilliseconds);
                clock.Restart();
                double up = (u - lastUp) * factor, down = (d - lastDown) * factor;
                lastUp = u;
                lastDown = d;
                return new { running = true, up, down };
            }
            catch
            {
                return new { running = true };
            }
        }
    }
    sealed class ProbeProxy : IWebProxy
    {
        readonly Uri uri;
        internal ProbeProxy(int port)
        {
            uri = new Uri("http://127.0.0.1:" + port);
        }
        public ICredentials Credentials { get; set; }
        public Uri GetProxy(Uri dest)
        {
            return uri;
        }
        public bool IsBypassed(Uri dest)
        {
            return false;
        }
    }
    long Ping(Obj a)
    {
        int ms = Math.Min(15, Math.Max(1, Convert.ToInt32(a["timeout"]))) * 1000;
        if ((string)a["type"] == "tcp")
        {
            using (var tcp = new TcpClient())
            {
                var t = Stopwatch.StartNew();
                if (!tcp.ConnectAsync((string)a["host"], Convert.ToInt32(a["port"])).Wait(ms))
                    throw new TimeoutException();
                return t.ElapsedMilliseconds;
            }
        }
        var cfg = (Obj)a["cfg"];
        int port = Port();
        cfg["inbounds"] = new[] { new { listen = "127.0.0.1", port, protocol = "http" } };
        var p = Launch(cfg, port);
        try
        {
            var req = WebRequest.CreateHttp((string)a["target"]);
            req.Timeout = req.ReadWriteTimeout = ms;
            req.AllowAutoRedirect = false;
            req.KeepAlive = false;
            req.Proxy = new ProbeProxy(port);
            var t = Stopwatch.StartNew();
            using (var res = (HttpWebResponse)req.GetResponse()) return res.StatusCode == HttpStatusCode.OK ||
                    res.StatusCode == HttpStatusCode.NoContent
                ? t.ElapsedMilliseconds
                : -1;
        }
        finally
        {
            Kill(p);
        }
    }
    static HttpWebResponse Get(string url)
    {
        Uri uri = new Uri(url);
        for (int redirects = 0; redirects <= 5; redirects++)
        {
            if (uri.Scheme != "https")
                throw new InvalidOperationException("Нужна ссылка HTTPS");
            var r = WebRequest.CreateHttp(uri);
            r.Timeout = r.ReadWriteTimeout = 45000;
            r.AllowAutoRedirect = false;
            r.Proxy = null;
            r.UserAgent = "Unwall/2.0.1 Windows";
            r.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
            var res = (HttpWebResponse)r.GetResponse();
            if (res.StatusCode == HttpStatusCode.OK)
                return res;
            using (res)
            {
                uri = new Uri(uri, res.Headers["Location"]);
            }
        }
        throw new IOException();
    }
    static void Read(HttpWebResponse res, Stream output, int limit)
    {
        byte[] buf = new byte[65536];
        int n;
        using (var source = res.GetResponseStream()) while ((n = source.Read(buf, 0, buf.Length)) > 0)
        {
            if (output.Length + n > limit)
                throw new IOException();
            output.Write(buf, 0, n);
        }
    }
    static object Fetch(string url)
    {
        using (var r = Get(url)) using (var data = new MemoryStream())
        {
            Read(r, data, 8388608);
            var headers = new Obj();
            foreach (var k in new[] { "profile-title", "subscription-userinfo" })
                headers[k] = r.Headers[k];
            return new { headers, text = Encoding.UTF8.GetString(data.ToArray()).TrimStart('\uFEFF') };
        }
    }
    static void Geo()
    {
        Directory.CreateDirectory(GeoPath);
        foreach (string name in GeoFiles)
        {
            using (var res = Get("https://cdn.jsdelivr.net/gh/Loyalsoldier/v2ray-rules-dat@release/" + name)) using (
                var f = File.Create(Path.Combine(GeoPath, name + ".new")))
            {
                Read(res, f, 67108864);
                f.Position = 0;
                if (f.Length < 100000 || f.ReadByte() != 10)
                    throw new IOException();
            }
        }
        foreach (string name in GeoFiles)
        {
            var path = Path.Combine(GeoPath, name);
            if (File.Exists(path))
                File.Replace(path + ".new", path, null);
            else
                File.Move(path + ".new", path);
        }
    }
    internal object Call(string method, Obj a)
    {
        switch (method)
        {
        case "start":
            Start((Obj)a["cfg"], (bool)a["tun"]);
            break;
        case "stop":
            Stop();
            break;
        case "stats":
            return Stats();
        case "fetch":
            return Fetch((string)a["url"]);
        case "ping":
            return Ping(a);
        case "geo":
            Geo();
            break;
        default:
            throw new InvalidOperationException("Неизвестная команда");
        }
        return true;
    }
    internal void Check(string profile)
    {
        if (!Client.Smoke)
            throw new InvalidOperationException();
        var test = new TcpListener(IPAddress.Loopback, 0);
        test.Start();
        try
        {
            int port = ((IPEndPoint)test.LocalEndpoint).Port;
            var listener = Task.Run(() =>
                                    {
                                        using (var conn = test.AcceptTcpClient()) using (var s = conn.GetStream())
                                        {
                                            s.ReadTimeout = 5000;
                                            byte[] buffer = new byte[2048];
                                            s.Read(buffer, 0, buffer.Length);
                                            byte[] response = Encoding.ASCII.GetBytes(
                                                "HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n");
                                            s.Write(response, 0, response.Length);
                                        }
                                    });
            // Keep both ends of the test on loopback and never modify the user's proxy.
            var cfg = Json().Deserialize<Obj>(profile);
            var settings = (Obj)((Obj)((IList)cfg["outbounds"])[0])["settings"];
            int serverPort = Port();
            settings["port"] = serverPort;
            var local =
                new Obj { { "inbounds",
                            new[] { new { protocol = "vless", listen = "127.0.0.1", port = serverPort,
                                          settings = new { decryption = "none",
                                                           users = new[] { new { id = settings["id"] } } } } } },
                          { "outbounds", new[] { new { protocol = "freedom" } } } };
            var server = Launch(local, serverPort);
            try
            {
                long delay = Ping(new Obj {
                    { "target", "http://127.0.0.1:" + port + "/" }, { "timeout", 5 }, { "cfg", cfg }, { "type", "get" }
                });
                if (delay < 0 || !listener.Wait(5000))
                    throw new Exception("Proxy GET");
                File.WriteAllText(Path.Combine(Client.Data, "probe.txt"), "Xray VLESS HTTP 204: " + delay + " ms");
            }
            finally
            {
                Kill(server);
            }
        }
        finally
        {
            test.Stop();
        }
    }
}
