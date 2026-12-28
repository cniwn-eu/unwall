package app.unwall.client;
import android.app.*;
import android.content.Intent;
import android.net.VpnService;
import android.os.*;
import java.util.concurrent.*;
import libv2ray.*;
import org.json.*;

public class Tunnel extends VpnService {
  interface Callback {
    void done(String error);
  }
  static class Job {
    JSONObject args;
    Callback cb;
    Job(JSONObject a, Callback c) {
      args = a;
      cb = c;
    }
  }
  static volatile Job pending;
  static final ExecutorService worker = Executors.newSingleThreadExecutor();
  static volatile Tunnel current;
  static volatile long since, last;
  static volatile CoreController engine;
  ParcelFileDescriptor device;
  public int onStartCommand(Intent intent, int flags, int id) {
    if (intent == null || !"START".equals(intent.getAction())) {
      stop(() -> {});
      return START_NOT_STICKY;
    }
    Job job = pending;
    pending = null;
    if (job == null) {
      if (current == null)
        stopSelf();
      return START_NOT_STICKY;
    }
    NotificationManager nm = getSystemService(NotificationManager.class);
    nm.createNotificationChannel(
        new NotificationChannel("vpn", "VPN", NotificationManager.IMPORTANCE_LOW));
    PendingIntent open = PendingIntent.getActivity(
        this, 0, new Intent(this, Main.class), PendingIntent.FLAG_IMMUTABLE);
    PendingIntent end = PendingIntent.getService(
        this, 1, new Intent(this, Tunnel.class).setAction("STOP"), PendingIntent.FLAG_IMMUTABLE);
    startForeground(10,
        new Notification.Builder(this, "vpn")
            .setContentTitle("Unwall VPN")
            .setContentText("Управление подключением")
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setOngoing(true)
            .setContentIntent(open)
            .addAction(android.R.drawable.ic_delete, "Отключить", end)
            .build());
    current = this;
    worker.execute(() -> connect(job));
    return START_NOT_STICKY;
  }
  void connect(Job job) {
    try {
      Builder b = new Builder()
                      .setSession("Unwall")
                      .setMtu(1500)
                      .addAddress("10.110.0.2", 30)
                      .addAddress("fdfe:10:110::2", 126)
                      .addRoute("0.0.0.0", 0)
                      .addRoute("::", 0)
                      .addDnsServer("1.1.1.1")
                      .addDnsServer("1.0.0.1");
      if (Build.VERSION.SDK_INT >= 29)
        b.setMetered(false);
      String mode = job.args.optString("appMode");
      JSONArray pkgs = job.args.optJSONArray("apps");
      boolean only = mode.equals("include");
      if (!only)
        b.addDisallowedApplication(getPackageName());
      int count = 0;
      if (!mode.equals("off") && pkgs != null)
        for (int i = 0; i < pkgs.length(); i++) {
          String pkg = pkgs.getString(i);
          if (pkg.equals(getPackageName()))
            continue;
          try {
            if (only)
              b.addAllowedApplication(pkg);
            else
              b.addDisallowedApplication(pkg);
            count++;
          } catch (android.content.pm.PackageManager.NameNotFoundException ignored) {
          }
        }
      if (only && count == 0) {
        shutdown();
        job.cb.done("Выберите приложения в настройках");
        return;
      }
      device = b.establish();
      if (device == null)
        throw new Exception();
      engine = Libv2ray.newCoreController(new CoreCallbackHandler() {
        public long startup() {
          return 0;
        }
        public long shutdown() {
          return 0;
        }
        public long onEmitStatus(long l, String s) {
          return 0;
        }
      });
      engine.startLoop(job.args.getJSONObject("cfg").toString(), device.getFd());
      if (!engine.getIsRunning())
        throw new Exception();
      since = System.currentTimeMillis();
      last = SystemClock.elapsedRealtime();
      job.cb.done(null);
    } catch (Throwable ex) {
      shutdown();
      job.cb.done("Не удалось запустить Xray. Проверьте профиль и порты.");
    }
  }
  static synchronized JSONObject stats() throws Exception {
    CoreController c = engine;
    boolean on = c != null && c.getIsRunning();
    double up = 0, down = 0;
    if (on) {
      long now = SystemClock.elapsedRealtime();
      double factor = .008 / Math.max(1, now - last);
      last = now;
      for (String row : c.queryAllOutboundTrafficStats().split(";")) {
        String[] v = row.split(",");
        if (v.length != 3)
          continue;
        double value = Double.parseDouble(v[2]) * factor;
        if (v[1].equals("uplink"))
          up += value;
        else
          down += value;
      }
    }
    return new JSONObject().put("running", on).put("since", since).put("up", up).put("down", down);
  }
  void shutdown() {
    if (current != this)
      return;
    current = null;
    CoreController c = engine;
    engine = null;
    try {
      if (c != null)
        c.stopLoop();
    } catch (Throwable ignored) {
    }
    try {
      if (device != null)
        device.close();
    } catch (Exception ignored) {
    }
    device = null;
    stopForeground(STOP_FOREGROUND_REMOVE);
    stopSelf();
  }
  static void stop(Runnable done) {
    worker.execute(() -> {
      if (current != null)
        current.shutdown();
      done.run();
    });
  }
  public void onRevoke() {
    stop(() -> {});
  }
  public void onDestroy() {
    worker.execute(this::shutdown);
    super.onDestroy();
  }
}
