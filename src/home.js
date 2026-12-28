const lines = {
  route:
    "M6 7v10m2-11 10 4v5 M6 3a2 2 0 1 0 0 4 2 2 0 1 0 0-4 M6 17a2 2 0 1 0 0 4 2 2 0 1 0 0-4 M18 15a2 2 0 1 0 0 4 2 2 0 1 0 0-4",
  pin: "M3 21l6-6m-4-4 8-3 2-5 6 6-5 2-3 8z",
  spinner: "M21 12a9 9 0 1 1-9-9",
  sort: "M4 5h16M4 12h11M4 19h6",
};
const ic = (n) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[n] || `<path stroke="currentColor" stroke-width="2" fill="none" d="${lines[n]}"/>`}</svg>`;
const put = (el, html) => {
  if (el._html !== html) {
    el.innerHTML = html;
    el._html = html;
  }
};
const ib = (a, label, icon, cls = "") =>
  `<button class="${cls}" data-a="${a}" aria-label="${label}" title="${label}">${ic(icon)}</button>`;
for (const [i, n] of ["settings", "plus", "qr-code"].entries())
  document.querySelectorAll("header button")[i].innerHTML = ic(n);
for (const [i, n] of ["upload", "download"].entries())
  document
    .querySelectorAll("#stats>div")
    [i].insertAdjacentHTML("afterbegin", ic(n));
$("header").insertAdjacentHTML(
  "afterbegin",
  `<div class="brand">${LOGO}unwall</div>`,
);
if (windows) {
  document.body.classList.add("desktop");
  document.body.insertAdjacentHTML(
    "afterbegin",
    `<div id="caption"><div id="grip">${LOGO}<b>Unwall</b><span id="arch"></span></div><button aria-label="Свернуть" title="Свернуть" id="min"><svg viewBox="0 0 12 12"><path d="M1 6h10"/></svg></button><button aria-label="Развернуть" title="Развернуть" id="max"><svg viewBox="0 0 12 12"><path d="M1.5 1.5h9v9h-9Z"/></svg></button><button aria-label="Закрыть" title="Закрыть" id="exit"><svg viewBox="0 0 12 12"><path d="M1 1l10 10M11 1L1 11"/></svg></button></div>`,
  );
  for (const command of ["min", "max", "exit"])
    $("#" + command).onclick = () => rpc(command);
  $("#grip").ondblclick = () => rpc("max");
  $("#grip").onpointerdown = (e) => {
    if (e.button !== 0) return;
    const x = e.screenX,
      y = e.screenY;
    document.onpointermove = (v) => {
      if (!v.buttons) return (document.onpointermove = null);
      if (Math.abs(v.screenX - x) + Math.abs(v.screenY - y) > 4) {
        document.onpointermove = null;
        rpc("move");
      }
    };
  };
  document.addEventListener("pointerup", () => (document.onpointermove = null));
  window.windowState = (max) => {
    const b = $("#max");
    b.setAttribute(
      "aria-label",
      (b.title = max ? "Восстановить" : "Развернуть"),
    );
    b.querySelector("path").setAttribute(
      "d",
      max ? "M1.5 3.5h7v7h-7Z M3.5 3.5v-2h7v7h-2" : "M1.5 1.5h9v9h-9Z",
    );
  };
  rpc("arch").then((v) => ($("#arch").textContent = "2.0.1  ·  " + v));
}
const autoScheme = matchMedia("(prefers-color-scheme: light)");
autoScheme.onchange = () => theme();
function theme() {
  const light =
    S.appearance === "light" || (S.appearance === "auto" && autoScheme.matches);
  app.classList.toggle("light", light);
  const wall = S.wall === "custom" ? S.photo : assets[S.wall];
  app.classList.toggle("plain", !wall);
  app.classList.toggle("custom", S.wall === "custom");
  document.body.style.setProperty("--wall", wall ? `url("${wall}")` : "none");
  app.style.setProperty("--accent", S.accent);
  app.style.setProperty("--opacity", 1 - Number(S.shade) / 100);
  $("main").classList.toggle("compact", !!S.compact);
}
const protocol = (x) =>
  x.auto
    ? "Freedom"
    : [
        {
          ss: "Shadowsocks",
          vless: "VLESS",
          vmess: "VMess",
          trojan: "Trojan",
          hysteria2: "Hysteria2",
        }[x.type] || x.type,
        { ws: "WebSocket", grpc: "gRPC", xhttp: "XHTTP" }[x.net] ||
          String(x.net).toUpperCase(),
        x.sec === "none"
          ? null
          : x.sec === "reality"
            ? "Reality"
            : String(x.sec).toUpperCase(),
      ]
        .filter(Boolean)
        .join("/");
const flag = (c) =>
  `<span class="flag">${/^[A-Z]{2}$/.test(c) && assets[c] ? `<img src="${assets[c]}" alt="${c}">` : c ? esc(c) : ic("globe")}</span>`;
const pingText = (x) =>
  measuring.has(x.id)
    ? "…"
    : x.ping == null
      ? "—"
      : x.ping < 0
        ? "Нет связи"
        : Math.round(+x.ping) + " мс";
function metadata(s) {
  const traffic = s.used != null || s.total != null,
    percent = Math.max(
      0,
      Math.min(100, s.total ? (s.used / s.total) * 100 : 0),
    );
  const quota = traffic
    ? `<div class="bar"><i style="width:${percent}%"></i><span>${num(s.used || 0)} ГБ / ${s.total ? num(s.total) + " ГБ" : "∞"}</span></div>`
    : "";
  return `${traffic || s.expire ? `<div class="quota">${quota}${s.expire ? `<span>Истекает: ${esc(s.expire)}</span>` : ""}</div>` : ""}${s.note ? `<div class="note" title="${esc(s.note)}"><i>⚡</i> ${esc(s.note)}</div>` : ""}`;
}
// Reuse elements in place. No list animations on refresh or latency changes.
function sync(parent, items, cls, make, patch) {
  const old = new Map([...parent.children].map((el) => [el.dataset.id, el]));
  items.forEach((item, i) => {
    let el = old.get(item.id);
    if (!el) {
      el = document.createElement("div");
      el.dataset.id = item.id;
      el.className = cls;
      el.innerHTML = make();
    }
    old.delete(item.id);
    if (parent.children[i] !== el)
      parent.insertBefore(el, parent.children[i] || null);
    patch(el, item);
  });
  for (const el of old.values()) el.remove();
}
function render() {
  if (!S.subs.length) {
    list.innerHTML = `<div class="empty"><h2>Добавьте подписку</h2><p>Вставьте ссылку от провайдера, выберите файл или QR-код.</p><button class="action" data-a="add">${ic("plus")} Добавить</button></div>`;
    return;
  }
  const selected = S.sel || cur()?.id;
  sync(
    list,
    [...S.subs].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned)),
    "sub",
    () =>
      `<div class="hd"><button data-a="fold" class="fold">${ic("chevron-down")}<span></span></button>${ib("ref", "Обновить подписку", "refresh")}${ib("pings", "Пинг", "ping")}${ib("menu", "Меню подписки", "more")}</div><div class="body"><div><div class="meta"></div><div class="rows"></div></div></div>`,
    (el, s) => {
      const find = (q) => el.querySelector(q);
      el.classList.toggle("closed", !!s.closed);
      find(".fold").setAttribute("aria-expanded", !s.closed);
      find(".body").inert = !!s.closed;
      find("[data-a=ref]").classList.toggle("busy", busy.has(s.id));
      const h = interval(s),
        desc =
          s.url || s.sample
            ? h
              ? `Автообновление — ${h} ч`
              : "Вручную"
            : "Локальная группа";
      put(
        find(".fold>span"),
        `<b>${s.pinned ? ic("pin") : ""}<span class="cut">${s.sample ? "💀 " : ""}${esc(s.name)}</span></b><small>${stamp(s.updated)} · ${desc}</small>`,
      );
      const meta = metadata(s);
      find(".meta").hidden = !meta;
      put(find(".meta"), meta);
      sync(
        find(".rows"),
        s.servers,
        "row",
        () =>
          `<button class="pick" data-a="pick"><span class="nm"></span><span class="ping"></span></button>${ib("info", "О сервере", "chevron-right", "info")}`,
        (row, x) => {
          row.classList.toggle("selected", x.id === selected);
          const pick = row.firstChild;
          pick.setAttribute("aria-pressed", x.id === selected);
          if (pick._cc !== x.cc || !pick.querySelector(".flag")) {
            pick.querySelector(".flag")?.remove();
            pick.insertAdjacentHTML("afterbegin", flag(x.cc));
            pick._cc = x.cc;
          }
          put(
            pick.querySelector(".nm"),
            `<span>${esc(x.name.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, "").trim() || x.name)}</span>${S.details ? `<span>${esc(protocol(x))}${x.raw ? "" : " | JSON"}</span>` : ""}`,
          );
          put(pick.lastChild, S.showPing ? pingText(x) : "");
          pingNodes.set(x, pick.lastChild);
        },
      );
    },
  );
}
const pingNodes = new WeakMap();
async function pings(items) {
  const c = core();
  if (!c) return toast("Ядро не подключено");
  const pool = items.filter((x) => !measuring.has(x.id));
  if (!pool.length) return;
  const draw = (x) => {
    const el = pingNodes.get(x);
    if (el) put(el, S.showPing ? pingText(x) : "");
  };
  for (const x of pool) {
    measuring.add(x.id);
    draw(x);
  }
  async function worker() {
    while (pool.length) {
      const x = pool.shift();
      let timeout;
      try {
        const ms = await Promise.race([
          c.ping(x, S.ptype),
          new Promise(
            (_, bad) => (timeout = setTimeout(bad, S.timeout * 1000 + 500)),
          ),
        ]);
        x.ping = ms >= 0 ? ms : -1;
      } catch {
        x.ping = -1;
      } finally {
        clearTimeout(timeout);
        measuring.delete(x.id);
        draw(x);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, pool.length) }, worker));
  save();
}
function paint() {
  const on = state === "on",
    wait = state === "wait";
  app.classList.toggle("on", on);
  app.classList.toggle("wait", wait);
  $("h1").textContent = on ? "Подключено" : wait ? "Соединение…" : "Отключено";
  $("#label").textContent = on
    ? "Отключить"
    : wait
      ? "Подождите…"
      : "Подключить";
  $("#toggle").setAttribute("aria-label", $("#label").textContent);
  put($("#knob"), ic(wait ? "spinner" : "swipe-right"));
  if (!on) $("#tm").textContent = "";
}
async function tick() {
  const sec = ((Date.now() - t0) / 1000) | 0;
  $("#tm").textContent = [(sec / 3600) | 0, ((sec / 60) | 0) % 60, sec % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  try {
    const v = await core().stats?.();
    if (v?.running === false && state === "on") {
      clearInterval(timer);
      state = "off";
      paint();
      toast("Соединение завершено");
      return;
    }
    for (const k of ["up", "down"])
      $("#" + k).textContent =
        v?.[k] != null
          ? Number(v[k]).toFixed(1).replace(".", ",") + " Мбит/с"
          : "—";
  } catch {}
}
async function toggle(explicit = false) {
  if (state === "wait") return;
  const c = core();
  if (!c) return toast("Ядро не подключено");
  const stop = state === "on";
  if (!stop && !cur()) return show("add");
  state = "wait";
  paint();
  try {
    if (stop) {
      clearInterval(timer);
      await c.stop();
      state = "off";
      activeId = "";
    } else {
      let x = cur();
      if (!explicit && (S.best || x.auto)) {
        const candidates = (x.auto ? owner(x).servers : all()).filter(
          (v) => !v.auto,
        );
        await pings(candidates);
        x =
          candidates
            .filter((v) => v.ping >= 0 && v.ping != null)
            .sort((a, b) => a.ping - b.ping)[0] || x;
      }
      if (x.type === "hysteria2")
        throw Error("Этот профиль Hysteria2 не поддерживается");
      if (!native && !DEMO && S.geoTime && c.installGeo)
        await c.installGeo(...(await geoStore()));
      await c.start(config(x));
      S.sel = x.id;
      activeId = x.id;
      state = "on";
      t0 = Date.now();
      timer = setInterval(tick, 1000);
      tick();
      render();
      save();
    }
    log(state === "on" ? "Подключено" : "Отключено");
  } catch (e) {
    state = "off";
    toast(e.message || "Не удалось подключиться");
  }
  paint();
}
const toggleButton = $("#toggle"),
  knob = $("#knob");
let drag,
  skipClick = false;
toggleButton.onpointerdown = (e) => {
  skipClick = false;
  if (state === "wait" || e.button !== 0) return;
  drag = {
    x: e.clientX,
    span: toggleButton.clientWidth - knob.offsetWidth,
    dx: 0,
  };
  toggleButton.setPointerCapture(e.pointerId);
  knob.style.transition = "none";
};
toggleButton.onpointermove = (e) => {
  if (!drag) return;
  drag.dx = e.clientX - drag.x;
  knob.style.left =
    Math.max(
      0,
      Math.min(drag.span, (state === "on" ? drag.span : 0) + drag.dx),
    ) + "px";
};
toggleButton.onpointerup = toggleButton.onpointercancel = (e) => {
  if (!drag) return;
  const { dx, span } = drag;
  drag = null;
  knob.style.transition = "";
  knob.style.left = "";
  skipClick = Math.abs(dx) > 5;
  if (e.type === "pointerup" && (state === "on" ? -dx : dx) > span * 0.48)
    toggle();
};
toggleButton.onclick = (e) => {
  if (!skipClick || !e.detail) toggle();
  skipClick = false;
};
