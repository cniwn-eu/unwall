const $ = (s) => document.querySelector(s),
  app = $("#app"),
  list = $("#list");
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt() + ";");
const uid = () => crypto.getRandomValues(new Uint32Array(2)).join("-");
const srv = (name, cc, type = "vless", extra = {}) => ({
  id: uid(),
  name,
  cc,
  type,
  host: (cc || "auto").toLowerCase() + ".example.com",
  port: 443,
  user: "00000000-0000-4000-8000-000000000000",
  net: "tcp",
  sec: "tls",
  q: {},
  ping: null,
  ...extra,
});
const demoGroup = () => ({
  id: uid(),
  sample: true,
  name: "Впнокс",
  url: "",
  used: 125.8,
  total: 200,
  expire: "25.06.2028",
  updated: Date.now(),
  note: "Первый сервер — лучший выбор. LTE работает только при БС",
  servers: [
    srv("Авто Лучший", "", "vless", { ping: 354, auto: true }),
    srv("Германия Текст", "DE", "vless", { net: "ws", ping: 594 }),
    srv("Швеция TCP", "SE", "ss", {
      user: "aes-256-gcm:test",
      sec: "none",
      ping: 152,
    }),
    srv("Украина", "UA", "vless", { sec: "reality", ping: 594 }),
    srv("Казахстан", "KZ", "vless", { net: "ws", ping: 594 }),
    srv("Россия WS", "RU", "vless", { net: "ws", ping: 594 }),
  ],
});
const defaults = {
  version: 2,
  subs: [],
  sel: "",
  wall: "peaks",
  appearance: "dark",
  shade: 0,
  accent: "#43f662",
  compact: false,
  details: true,
  showPing: true,
  mode: "global",
  direct: "",
  proxy: "",
  block: "",
  region: "ru",
  ads: false,
  lan: false,
  dns: "https://1.1.1.1/dns-query",
  mux: false,
  frag: false,
  sniff: true,
  ptype: "get",
  target: "https://www.gstatic.com/generate_204",
  timeout: "5",
  auto: false,
  best: false,
  interval: "2",
  startup: false,
  ip: "Auto",
  socks: 10808,
  http: 10809,
  httpOn: false,
  allowLAN: false,
  udp: true,
  tun: false,
  boot: false,
  apps: [],
  appMode: "off",
  geoAuto: true,
  logging: "warning",
};
const KEY = "unwall-" + (DEMO ? "demo" : "core");
function restore(data) {
  const d = { ...structuredClone(defaults), ...data };
  if (
    !Array.isArray(d.subs) ||
    !d.subs.every(
      (s) =>
        Array.isArray(s.servers) &&
        s.servers.every(
          (x) => typeof x.name === "string" && typeof x.host === "string",
        ),
    )
  )
    throw Error("Некорректная копия");
  if (!data?.version) {
    d.ptype = "get";
    d.mode = d.mode === "rules" ? "regional" : "global";
    for (const k of ["block", "direct"])
      d[k] = String(d[k])
        .split("\n")
        .filter(
          (v) =>
            ![
              "geoip:private",
              "geoip:ru",
              "geosite:category-ru",
              "geosite:category-ads-all",
            ].includes(v),
        )
        .join("\n");
    if (DEMO) {
      const old = d.subs.find(
        (s) =>
          s.name === "Тестовая подписка" &&
          !s.url &&
          s.servers.every((x) => x.host.endsWith(".example.com")),
      );
      if (old) {
        Object.assign(old, demoGroup());
        d.subs = d.subs.filter(
          (s) =>
            s.name !== "Запасная" ||
            s.url ||
            s.servers.some((x) => !x.host.endsWith(".example.com")),
        );
      }
    }
  }
  const ids = new Set();
  for (const s of d.subs) {
    for (const v of [s, ...s.servers]) {
      if (!/^[a-z\d_-]+$/i.test(v.id || "") || ids.has(v.id)) v.id = uid();
      ids.add(v.id);
    }
    s.updated ||= Date.now();
  }
  if (
    d.photo &&
    !/^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(d.photo)
  )
    delete d.photo;
  if (!/^#[\da-f]{6}$/i.test(d.accent)) d.accent = defaults.accent;
  if (!["peaks", "ocean", "night", "plain", "custom"].includes(d.wall))
    d.wall = "peaks";
  return d;
}
let S;
try {
  const cached = localStorage.getItem(KEY);
  if (cached) S = restore(JSON.parse(cached));
} catch {}
S ??= restore({ subs: DEMO ? [demoGroup()] : [] });
let state = "off",
  t0,
  timer,
  tt,
  sid,
  xid,
  logs = [],
  activeId = "";
const log = (m) => {
  logs.unshift(new Date().toLocaleTimeString("ru-RU") + "  " + m);
  logs.length = Math.min(logs.length, 100);
};
function toast(m) {
  const e = $("#toast");
  e.textContent = m;
  e.classList.add("show");
  clearTimeout(tt);
  tt = setTimeout(() => e.classList.remove("show"), 2400);
  log(m);
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch {
    toast("Не удалось сохранить настройки на устройстве");
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fake = {
  start: () => sleep(750),
  stop: () => sleep(220),
  ping: async () => {
    await sleep(280 + Math.random() * 580);
    return (38 + Math.random() * 310) | 0;
  },
  stats: () => ({ up: 20 + Math.random() * 20, down: 60 + Math.random() * 35 }),
};
const core = () => window.VPNCore || (DEMO ? fake : null);
const all = () => S.subs.flatMap((s) => s.servers),
  cur = () => all().find((x) => x.id === S.sel) || all()[0];
const sub = () => S.subs.find((s) => s.id === sid),
  one = () => all().find((x) => x.id === xid),
  owner = (x) => S.subs.find((s) => s.servers.includes(x));
const stamp = (t) =>
  new Date(t)
    .toLocaleString("ru-RU", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
    .replace(",", "");
const num = (n) =>
  Number(n).toLocaleString("ru-RU", { maximumFractionDigits: 1 });
const interval = (s) => Number(s.interval ?? S.interval),
  busy = new Set(),
  measuring = new Set();
const validUrl = (t) => {
  try {
    return /^https?:$/.test(new URL(t).protocol);
  } catch {
    return false;
  }
};
async function subscription(url) {
  if (!validUrl(url)) throw Error("Неверная ссылка");
  const c = core(),
    r = c?.fetch
      ? await c.fetch(url)
      : await fetch(url, {
          cache: "no-store",
          signal: AbortSignal.timeout(22000),
        });
  if (r?.ok === false) throw Error("Ошибка загрузки");
  const header = (k) => r.headers?.get?.(k) ?? r.headers?.[k];
  const payload =
    typeof r === "string"
      ? r
      : typeof r.text === "function"
        ? await r.text()
        : r.text;
  const servers = parse(payload);
  if (!servers.length) throw Error("Список пуст");
  const info = Object.fromEntries(
    [
      ...String(header("subscription-userinfo")).matchAll(
        /(upload|download|total|expire)\s*=\s*(\d+)/gi,
      ),
    ].map((m) => [m[1].toLowerCase(), Number(m[2])]),
  );
  const result = { servers };
  if ("download" in info || "upload" in info)
    result.used = ((info.upload || 0) + (info.download || 0)) / 2 ** 30;
  if ("total" in info) result.total = info.total / 2 ** 30;
  if ("expire" in info)
    result.expire = info.expire
      ? new Date(info.expire * 1000).toLocaleDateString("ru-RU")
      : "";
  let title = header("profile-title");
  if (title?.startsWith("base64:"))
    try {
      title = b64(title.slice(7));
    } catch {
      title = "";
    }
  return { result, title };
}
async function importText(text) {
  const t = text.trim();
  if (!t) return toast("Вставьте ссылку или конфигурацию");
  let url = "",
    name = "Мои серверы",
    data;
  if (/^https?:\/\//i.test(t)) {
    if (native && !/^https:\/\//i.test(t))
      return toast("Для подписки нужна ссылка HTTPS");
    url = t;
    try {
      const { result, title } = await subscription(t);
      name = title || new URL(t).hostname;
      data = result;
    } catch {
      return toast(
        "Подписка недоступна. Проверьте ссылку или импортируйте файл.",
      );
    }
  } else data = { servers: parse(t) };
  if (!data.servers.length) return toast("Серверы не распознаны");
  const s = { id: uid(), name, url, updated: Date.now(), ...data };
  S.subs.push(s);
  save();
  render();
  closePanel();
  list.scrollTop = list.scrollHeight;
  toast("Добавлено серверов: " + s.servers.length);
}
// Match endpoints even when a provider changes display names or rotates credentials.
function reconcile(s, data) {
  const key = (x) => JSON.stringify([x.type, x.host, x.port, x.net, x.sec]);
  const existing = new Map();
  for (const x of s.servers) {
    if (!existing.has(key(x))) existing.set(key(x), []);
    existing.get(key(x)).push(x);
  }
  for (const x of data.servers) {
    const group = existing.get(key(x));
    if (!group?.length) continue;
    const i = group.findIndex((v) => v.name === x.name && v.user === x.user);
    const old = group.splice(i < 0 ? 0 : i, 1)[0];
    x.id = old.id;
    x.ping = old.ping;
  }
  Object.assign(s, data);
  if (!all().some((x) => x.id === S.sel)) S.sel = cur()?.id || "";
}
async function refresh(s, quiet = false) {
  if (!s || busy.has(s.id)) return;
  if (!s.url && !(s.sample && DEMO))
    return toast("Добавьте ссылку в разделе «Редактировать»");
  busy.add(s.id);
  render();
  const url = s.url;
  try {
    if (url) {
      const { result } = await subscription(url);
      if (s.url !== url || !S.subs.includes(s)) return;
      reconcile(s, result);
    } else await sleep(640);
    s.updated = Date.now();
    save();
    if (!quiet) toast("Подписка обновлена");
  } catch {
    log("Ошибка обновления подписки");
    if (!quiet) toast("Не удалось обновить. Сохранён прежний список.");
  } finally {
    busy.delete(s.id);
    render();
  }
}
const lastAttempt = new WeakMap();
function refreshDue(start = false) {
  for (const s of S.subs) {
    if (!s.url) continue;
    const h = interval(s);
    if (
      (start && S.startup) ||
      (h &&
        Date.now() - Math.max(s.updated, lastAttempt.get(s) || 0) >=
          h * 3600000)
    ) {
      lastAttempt.set(s, Date.now());
      refresh(s, true);
    }
  }
}
