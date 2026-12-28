const android = !!window.UnwallAndroid,
  windows = !!window.chrome?.webview,
  native = android || windows;
const pending = new Map();
function rpc(method, args = {}) {
  return new Promise((resolve, reject) => {
    const id = uid();
    pending.set(id, { resolve, reject });
    const msg = JSON.stringify({ method, args, id });
    if (android) UnwallAndroid.send(msg);
    else if (windows) chrome.webview.postMessage(msg);
    else reject(Error("Требуется приложение"));
  });
}
window.reply = ({ id, value, error }) => {
  const p = pending.get(id);
  if (!p) return;
  pending.delete(id);
  if (error) p.reject(Error(error));
  else p.resolve(value);
};
if (android)
  rpc("arch")
    .then((v) => (window.unwallAbi = v))
    .catch(() => {});
if (windows) chrome.webview.addEventListener("message", (e) => reply(e.data));
if (native)
  window.VPNCore = {
    start: (cfg) =>
      rpc("start", {
        cfg,
        tun: android || S.tun,
        apps: S.apps,
        appMode: S.appMode,
      }),
    stop: () => rpc("stop"),
    stats: () => rpc("stats"),
    ping: (x, type) =>
      rpc("ping", {
        cfg: config(x, true),
        host: x.host,
        port: x.port,
        type,
        target: S.target,
        timeout: +S.timeout,
      }),
    fetch: (url) => rpc("fetch", { url }),
  };
let loadingGeo = false;
async function updateGeo(quiet = false) {
  if (loadingGeo) return;
  loadingGeo = true;
  geoLabel();
  try {
    if (native) await rpc("geo");
    else {
      const files = await Promise.all(
        ["geoip", "geosite"].map(async (name) => {
          const r = await fetch(
            `https://cdn.jsdelivr.net/gh/Loyalsoldier/v2ray-rules-dat@release/${name}.dat`,
            { cache: "no-cache", signal: AbortSignal.timeout(90000) },
          );
          if (!r.ok) throw Error();
          const b = await r.arrayBuffer();
          if (b.byteLength < 100000 || new Uint8Array(b)[0] !== 10)
            throw Error();
          return b;
        }),
      );
      await geoStore(files);
    }
    S.geoTime = Date.now();
    save();
    if (!quiet) toast("Базы обновлены");
  } catch {
    if (!quiet) toast("Не удалось обновить базы. Проверьте сеть.");
    log("Обновление GeoIP / GeoSite не выполнено");
  } finally {
    loadingGeo = false;
    geoLabel();
  }
}
function geoStore(files) {
  return new Promise((resolve, reject) => {
    const q = indexedDB.open("unwall-geo", 1);
    q.onupgradeneeded = () => q.result.createObjectStore("db");
    q.onerror = reject;
    q.onsuccess = () => {
      const db = q.result,
        t = db.transaction("db", files ? "readwrite" : "readonly"),
        store = t.objectStore("db");
      let req = files ? store.put(files, "pair") : store.get("pair");
      t.oncomplete = () => {
        db.close();
        resolve(req.result);
      };
      t.onabort = reject;
    };
  });
}
function geoLabel() {
  const el = $("#geoStatus");
  if (el)
    el.textContent = loadingGeo
      ? "Загрузка…"
      : S.geoTime
        ? stamp(S.geoTime)
        : native
          ? "Встроенные базы"
          : "Загрузятся при выборе правил";
}
function ensureGeo() {
  if (!native && !S.geoTime) updateGeo(true);
  else if (S.geoAuto && Date.now() - (S.geoTime || S.firstRun) > 7 * 86400000)
    updateGeo(true);
}
