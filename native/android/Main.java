package app.unwall.client;
import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.net.*;
import android.os.*;
import android.webkit.*;
import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import libv2ray.Libv2ray;
import org.json.*;

public class Main extends Activity {
  WebView web;
  ValueCallback<Uri[]> chooser;
  static final ExecutorService pool = Executors.newFixedThreadPool(5);
  String startId;
  JSONObject startArgs;
  static final String HOME = "https://unwall.invalid/";
  @Override
  public void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().setStatusBarColor(0xff18191b);
    getWindow().setNavigationBarColor(0xff18191b);
    go.Seq.setContext(getApplicationContext());
    Libv2ray.initCoreEnv(getFilesDir().getPath(), "");
    web = new WebView(this);
    setContentView(web);
    web.setBackgroundColor(0xff18191b);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setBlockNetworkLoads(true);
    s.setTextZoom(100);
    web.setWebViewClient(new WebViewClient() {
      public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        return true;
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      public boolean onShowFileChooser(
          WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
        if (chooser != null)
          chooser.onReceiveValue(null);
        chooser = result;
        try {
          startActivityForResult(params.createIntent(), 2);
        } catch (Exception ex) {
          chooser = null;
          result.onReceiveValue(null);
        }
        return true;
      }
    });
    web.addJavascriptInterface(new Bridge(), "UnwallAndroid");
    try (InputStream is = getAssets().open("index.html")) {
      web.loadDataWithBaseURL(
          HOME, new String(read(is, 10000000), "UTF-8"), "text/html", "utf-8", HOME);
    } catch (Exception e) {
      finish();
    }
  }
  public void onBackPressed() {
    web.evaluateJavascript("window.goBack && goBack()", value -> {
      if (!"true".equals(value))
        moveTaskToBack(true);
    });
  }
  protected void onDestroy() {
    if (chooser != null)
      chooser.onReceiveValue(null);
    web.destroy();
    super.onDestroy();
  }
  protected void onActivityResult(int code, int result, Intent data) {
    super.onActivityResult(code, result, data);
    if (code == 2 && chooser != null) {
      chooser.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
      chooser = null;
    }
    if (code == 1) {
      if (result == RESULT_OK)
        start();
      else
        reply(startId, null, "Разрешение на VPN не выдано");
    }
  }
  void start() {
    try {
      Tunnel.pending = new Tunnel.Job(startArgs, (err) -> reply(startId, true, err));
      startForegroundService(new Intent(this, Tunnel.class).setAction("START"));
    } catch (Exception ex) {
      Tunnel.pending = null;
      reply(startId, null, "Не удалось запустить VPN");
    }
  }
  void reply(String id, Object value, String error) {
    try {
      String msg =
          new JSONObject().put("id", id).put("value", value).put("error", error).toString();
      runOnUiThread(() -> {
        if (!isDestroyed())
          web.evaluateJavascript("window.reply(" + msg + ")", null);
      });
    } catch (Exception ignored) {
    }
  }
  static byte[] read(InputStream in, int limit) throws Exception {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    byte[] b = new byte[32768];
    int n;
    while ((n = in.read(b)) != -1) {
      if (out.size() + n > limit)
        throw new IOException();
      out.write(b, 0, n);
    }
    return out.toByteArray();
  }
  static HttpURLConnection request(String url) throws Exception {
    URL u = new URL(url);
    if (!u.getProtocol().equals("https"))
      throw new IOException();
    HttpURLConnection c = (HttpURLConnection) u.openConnection();
    c.setRequestProperty("User-Agent", "Unwall/2.0 Android");
    c.setConnectTimeout(12000);
    c.setReadTimeout(30000);
    c.setUseCaches(false);
    return c;
  }
  static JSONObject fetch(String url) throws Exception {
    HttpURLConnection c = request(url);
    try (InputStream in = c.getInputStream()) {
      JSONObject headers = new JSONObject();
      for (String k : new String[] {"subscription-userinfo", "profile-title"})
        headers.put(k, c.getHeaderField(k));
      return new JSONObject()
          .put("headers", headers)
          .put("text", new String(read(in, 8388608), "UTF-8"));
    } finally {
      c.disconnect();
    }
  }
  void geo() throws Exception {
    for (String name : new String[] {"geoip.dat", "geosite.dat"}) {
      HttpURLConnection c =
          request("https://cdn.jsdelivr.net/gh/Loyalsoldier/v2ray-rules-dat@release/" + name);
      File f = new File(getFilesDir(), name + ".new");
      try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(f)) {
        byte[] b = new byte[65536];
        int n, total = 0;
        while ((n = in.read(b)) != -1) {
          if (total == 0 && b[0] != 10)
            throw new IOException();
          total += n;
          if (total > 67108864)
            throw new IOException();
          out.write(b, 0, n);
        }
        if (total < 100000)
          throw new IOException();
      } finally {
        c.disconnect();
      }
    }
    for (String name : new String[] {"geoip.dat", "geosite.dat"})
      if (!new File(getFilesDir(), name + ".new").renameTo(new File(getFilesDir(), name)))
        throw new IOException();
  }
  JSONArray apps() throws Exception {
    PackageManager pm = getPackageManager();
    JSONArray arr = new JSONArray();
    Set<String> seen = new HashSet<>();
    seen.add(getPackageName());
    List<ResolveInfo> infos = pm.queryIntentActivities(
        new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0);
    infos.sort(new ResolveInfo.DisplayNameComparator(pm));
    for (ResolveInfo i : infos)
      if (seen.add(i.activityInfo.packageName))
        arr.put(new JSONObject()
                .put("id", i.activityInfo.packageName)
                .put("name", i.loadLabel(pm).toString()));
    return arr;
  }
  class Bridge {
    @JavascriptInterface
    public void send(String text) {
      try {
        JSONObject msg = new JSONObject(text), a = msg.getJSONObject("args");
        String id = msg.getString("id"), m = msg.getString("method");
        if (m.equals("start")) {
          runOnUiThread(() -> {
            startId = id;
            startArgs = a;
            Intent ask = VpnService.prepare(Main.this);
            if (ask != null)
              startActivityForResult(ask, 1);
            else
              start();
          });
          return;
        }
        if (m.equals("stop")) {
          Tunnel.stop(() -> reply(id, true, null));
          return;
        }
        pool.execute(() -> {
          try {
            Object result = true;
            switch (m) {
              case "ping":
                if (a.getString("type").equals("tcp")) {
                  long t = SystemClock.elapsedRealtime();
                  try (Socket sock = new Socket()) {
                    sock.connect(new InetSocketAddress(a.getString("host"), a.getInt("port")),
                        a.getInt("timeout") * 1000);
                    result = SystemClock.elapsedRealtime() - t;
                  }
                } else
                  result = Libv2ray.measureOutboundDelay(
                      a.getJSONObject("cfg").toString(), a.getString("target"));
                break;
              case "status":
              case "stats":
                result = Tunnel.stats();
                break;
              case "fetch":
                result = fetch(a.getString("url"));
                break;
              case "arch":
                result = android.os.Process.is64Bit() ? "arm64-v8a" : "armeabi-v7a";
                break;
              case "author":
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://t.me/cniwn")));
                break;
              case "geo":
                geo();
                break;
              case "apps":
                result = apps();
                break;
              case "copy":
                getSystemService(ClipboardManager.class)
                    .setPrimaryClip(ClipData.newPlainText("Unwall", a.getString("text")));
                break;
              case "paste":
                ClipData clip = getSystemService(ClipboardManager.class).getPrimaryClip();
                result = clip == null ? "" : clip.getItemAt(0).coerceToText(Main.this).toString();
                break;
              default:
                throw new IOException();
            }
            reply(id, result, null);
          } catch (Throwable ex) {
            reply(id, null, "Не удалось выполнить запрос");
          }
        });
      } catch (Exception ignored) {
      }
    }
  }
}
