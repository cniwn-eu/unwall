const sheet = $("#sheet"),
  stack = [];
let previous;
const btn = (a, t, end = "", cls = "") =>
  `<button class="opt ${cls}" data-a="${a}">${t}${end ? `<span class="end">${esc(end)}</span>` : ""}${ic("chevron-right")}</button>`;
const action = (a, t, cls = "") =>
  `<button class="action ${cls}" data-a="${a}">${t}</button>`;
const choice = (a, t, n, cls = "") =>
  `<button class="choice ${cls}" data-a="${a}">${ic(n)}${t}</button>`;
const group = (title, html) =>
  `<section class="group"><h3>${title}</h3>${html}</section>`;
const hint = (t) => `<p class="hint">${esc(t)}</p>`;
const toggleOpt = (k, t) =>
  `<label class="opt">${t}<input type="checkbox" data-k="${k}" ${S[k] ? "checked" : ""}></label>`;
const select = (k, t, options, v = S[k]) =>
  `<label class="opt">${t}<select data-k="${k}">${Object.entries(options)
    .map(
      ([key, name]) =>
        `<option value="${key}" ${key === String(v) ? "selected" : ""}>${name}</option>`,
    )
    .join("")}</select></label>`;
const field = (k, t, type = "text") =>
  `<label class="opt">${t}<input data-k="${k}" type="${type}" value="${esc(S[k])}"></label>`;
const form = (id, t, v = "") =>
  `<label class="form">${t}<input id="${id}" value="${esc(v)}"></label>`;
const modes = {
    global: "Всё через VPN",
    regional: "По региону",
    manual: "Свои правила",
  },
  intervals = {
    0: "Вручную",
    1: "Каждый час",
    2: "Каждые 2 ч",
    6: "Каждые 6 ч",
    12: "Каждые 12 ч",
    24: "Раз в сутки",
  };
const bgNames = {
  peaks: "Горы",
  night: "Ночь",
  ocean: "Океан",
  plain: "Графит",
};
const panels = {
  settings: () => [
    "Настройки",
    group(
      "Настройки интерфейса",
      select("appearance", "Тема меню", {
        dark: "Тёмная",
        light: "Светлая",
        auto: "Как в системе",
      }) + btn("look", "Интерфейс и фон", bgNames[S.wall] || "Своё фото"),
    ) +
      group(
        "Настройки туннеля",
        btn("route", "Маршрутизация", modes[S.mode]) +
          (android ? btn("apps", "Прокси для приложений") : "") +
          toggleOpt("frag", "Фрагментация TLS") +
          toggleOpt("mux", "Mux для VLESS и VMess") +
          select("ip", "Предпочтительный тип IP", {
            Auto: "Авто",
            IPv4: "IPv4",
            IPv6: "IPv6",
          }) +
          btn("inbounds", "Входящие подключения") +
          (!android ? toggleOpt("tun", "Включить Xray TUN") : "") +
          (windows
            ? hint(
                S.tun
                  ? "Полный туннель. Запустите Unwall от имени администратора."
                  : "Системный прокси для приложений, которые учитывают настройки Windows.",
              )
            : ""),
      ) +
      group(
        "Расширенные настройки",
        btn("vpn", "Настройки VPN") +
          btn("subscriptions", "Подписки") +
          btn("ping", "Пинг", S.ptype === "get" ? "Proxy GET" : "TCP") +
          toggleOpt("allowLAN", "Разрешить подключения из LAN"),
      ) +
      group(
        "Другие настройки",
        (!android ? btn("backup", "Сохранить резервную копию") : "") +
          btn("file", "Импорт из файла") +
          btn("logs", "Журнал") +
          btn("about", "О приложении", "2.0.1") +
          btn("author", "Автор", "@cniwn ↗") +
          btn("reset", "Сбросить настройки и данные", "", "danger"),
      ),
  ],
  look: () => [
    "Интерфейс и фон",
    group(
      "Фоновое изображение",
      `<div class="photos">${Object.entries(bgNames)
        .map(
          ([k, v]) =>
            `<button data-a="wall" data-v="${k}" class="swatch" aria-pressed="${S.wall === k}" ${assets[k] ? `style="background-image:url(${assets[k]})"` : ""}>${v}</button>`,
        )
        .join("")}</div>` +
        btn("photo", "Выбрать своё фото") +
        select("shade", "Затемнение", {
          0: "Нет",
          20: "20 %",
          45: "45 %",
          70: "70 %",
        }),
    ) +
      group(
        "Цвет подключения",
        `<div class="colors">${["#43f662", "#4ae2c2", "#68baff", "#b991ff", "#ffab55", "#fb7d98"].map((c) => `<button class="swatch" aria-label="${c}" aria-pressed="${c === S.accent}" data-a="color" data-v="${c}" style="background:${c}"></button>`).join("")}</div>`,
      ) +
      group(
        "Список серверов",
        toggleOpt("compact", "Компактные строки") +
          toggleOpt("details", "Протокол и транспорт") +
          toggleOpt("showPing", "Показывать пинг"),
      ),
  ],
  route: () => [
    "Маршрутизация",
    group(
      "Правила трафика",
      select("mode", "Режим", modes) +
        (S.mode === "regional"
          ? select("region", "Напрямую", {
              ru: "Россия",
              kz: "Казахстан",
              ua: "Украина",
              de: "Германия",
              tr: "Турция",
              by: "Беларусь",
            }) +
            hint(
              "Адреса выбранного региона открываются без VPN. Для России учитываются и домены GeoSite.",
            )
          : "") +
        toggleOpt("lan", "Локальная сеть напрямую") +
        toggleOpt("ads", "Блокировать рекламу") +
        (S.mode !== "global" ? btn("rules", "Исключения для сайтов") : ""),
    ) +
      group(
        "Базы GeoIP и GeoSite",
        toggleOpt("geoAuto", "Обновлять раз в неделю") +
          btn("geo", "Обновить базы") +
          '<p class="hint" id="geoStatus"></p>',
      ),
  ],
  rules: () => [
    "Исключения",
    group(
      "Домены и IP-адреса",
      hint(
        "По одному адресу в строке. Например, example.org или 192.168.1.0/24.",
      ) +
        ["block", "proxy", "direct"]
          .map(
            (k, i) =>
              `<label class="form">${["Блокировать", "Через VPN", "Напрямую"][i]}<textarea data-k="${k}">${esc(S[k])}</textarea></label>`,
          )
          .join(""),
    ),
  ],
  vpn: () => [
    "Настройки VPN",
    group(
      "Подключение",
      toggleOpt("auto", "Подключаться при запуске") +
        toggleOpt("best", "Выбирать по лучшему пингу") +
        toggleOpt("sniff", "Определять домены (Sniffing)") +
        select("dns", "DNS", {
          "https://1.1.1.1/dns-query": "Cloudflare DoH",
          "https://dns.google/dns-query": "Google DoH",
          "9.9.9.9": "Quad9",
          localhost: "Системный",
        }) +
        select("logging", "Логи Xray", {
          warning: "Предупреждения",
          error: "Ошибки",
          none: "Нет",
        }) +
        hint("Изменения применятся при следующем подключении."),
    ),
  ],
  inbounds: () => [
    "Входящие подключения",
    group(
      "Локальный прокси",
      field("socks", "Порт SOCKS5", "number") +
        toggleOpt("udp", "UDP через SOCKS5") +
        (!windows ? toggleOpt("httpOn", "HTTP-прокси") : "") +
        field("http", "Порт HTTP", "number") +
        hint("По умолчанию прокси доступен только на этом устройстве."),
    ),
  ],
  ping: () => [
    "Пинг",
    group(
      "Проверка доступности",
      select("ptype", "Тип пинга", { get: "Proxy GET", tcp: "TCP" }) +
        field("target", "Адрес для GET", "url") +
        select("timeout", "Тайм-аут", {
          3: "3 с",
          5: "5 с",
          10: "10 с",
          15: "15 с",
        }) +
        btn("pingAll", "Проверить все серверы"),
    ),
  ],
  subscriptions: () => [
    "Подписки",
    group(
      "Обновление",
      select("interval", "Интервал", intervals) +
        toggleOpt("startup", "Обновлять при запуске") +
        btn("refreshAll", "Обновить все подписки") +
        hint("Автообновление работает, пока приложение открыто."),
    ) +
      group(
        "Список",
        btn("collapse", "Свернуть все") +
          btn("expand", "Развернуть все") +
          btn("add", "Добавить подписку"),
      ),
  ],
  apps: () => [
    "Приложения",
    group(
      "Фильтр приложений",
      select("appMode", "Прокси", {
        off: "Для всех",
        include: "Только выбранные",
        exclude: "Кроме выбранных",
      }) + '<div id="appList" class="hint">Загрузка…</div>',
    ),
  ],
  menu: () => [
    "",
    choice("subSettings", "Настройки", "settings") +
      choice("subRoute", "Маршрутизация", "route") +
      choice("ref", "Обновить подписку", "refresh") +
      choice("pings", "Пинг", "ping") +
      choice("edit", "Редактировать", "edit") +
      choice("pin", sub().pinned ? "Открепить" : "Закрепить", "pin") +
      choice("del", "Удалить", "trash", "danger"),
  ],
  subSettings: () => [
    "Настройки подписки",
    group(
      esc(sub().name),
      select(
        "subInterval",
        "Обновление",
        { "": "Как в настройках", ...intervals },
        sub().interval ?? "",
      ) +
        btn("sort", "По возрастанию пинга") +
        btn("link", "Копировать ссылку") +
        hint(sub().note || "Обновлено: " + stamp(sub().updated)),
    ),
  ],
  subRoute: () => [
    "Маршрутизация подписки",
    group(
      esc(sub().name),
      select("subMode", "Режим", { "": "Общий", ...modes }, sub().mode || "") +
        btn("route", "Общие правила и базы"),
    ),
  ],
  add: () => [
    "Добавить подписку",
    `<textarea id="input" placeholder="Ссылка подписки, VLESS, VMess, Trojan, Shadowsocks или JSON Xray" aria-label="Ссылка или конфигурация"></textarea>` +
      action("import", "Импортировать") +
      btn("paste", "Вставить из буфера") +
      btn("file", "Выбрать файл") +
      btn("qr", "Прочитать QR-код из файла"),
  ],
  edit: () => [
    "Редактировать",
    form("name", "Название", sub().name) +
      form("url", "Ссылка подписки", sub().url) +
      form("note", "Описание", sub().note) +
      action("saveEdit", "Сохранить"),
  ],
  del: () => [
    "Удалить подписку?",
    hint(sub().name) +
      action("deleteGroup", "Удалить", "delete") +
      action("back", "Отмена"),
  ],
  info: () => [
    "Сервер",
    hint(
      one().name +
        "\n" +
        one().host +
        ":" +
        one().port +
        " · " +
        protocol(one()),
    ) +
      btn("pingOne", "Проверить пинг") +
      btn("cfg", "Копировать конфигурацию Xray") +
      btn("delServer", "Удалить сервер", "", "danger"),
  ],
  delServer: () => [
    "Удалить сервер?",
    hint(one().name) +
      action("deleteServer", "Удалить", "delete") +
      action("back", "Отмена"),
  ],
  backup: () => [
    "Сохранить копию?",
    hint(
      "Файл содержит ссылки подписок и ключи доступа. Храните его в надёжном месте.",
    ) + action("export", "Сохранить JSON"),
  ],
  reset: () => [
    "Стереть все данные?",
    hint("Будут удалены подписки и настройки Unwall.") +
      action("wipe", "Стереть", "delete") +
      action("back", "Отмена"),
  ],
  about: () => [
    "Об Unwall",
    `<div style="text-align:center">${LOGO}<h2>Unwall 2.0.1</h2>${hint(DEMO ? "Демоверсия · без VPN" : android ? "Android · " + (window.unwallAbi || "ARM") + " · Xray TUN" : windows ? "Windows · " + $("#arch").textContent.split("·").at(-1).trim() + " · Xray" : "Интерфейс VPNCore")}</div>` +
      btn("author", "Автор в Telegram", "@cniwn ↗") +
      hint(
        "Шрифты: Geologica и Days One. Фотографии: Unsplash. Геоданные: Loyalsoldier. Интерфейс по макету Unwall.",
      ),
  ],
  logs: () => ["Журнал", hint(logs.join("\n") || "Пока нет событий")],
};
const smallPanels = new Set([
  "menu",
  "add",
  "edit",
  "del",
  "info",
  "delServer",
  "backup",
  "reset",
  "about",
]);
function show(key, replace = false) {
  if (!stack.length) previous = document.activeElement;
  if (!replace) {
    if (stack.length) stack.at(-1).pos = $(".content").scrollTop;
    stack.push({ key, pos: 0 });
  }
  const [title, content] = panels[key](),
    full = !smallPanels.has(key);
  sheet.classList.toggle("full", full);
  sheet.hidden = $("#veil").hidden = false;
  $("main").inert = true;
  sheet.setAttribute("aria-label", title || "Меню подписки");
  sheet.innerHTML =
    (full
      ? `<div class="nav">${ib("back", "Назад", "arrow-left")}<h2>${title}</h2></div>`
      : "") +
    `<div class="content">${!full && title ? `<h2>${title}</h2>` : ""}${content}</div>`;
  $(".content").scrollTop = stack.at(-1).pos;
  sheet.querySelector("button")?.focus({ preventScroll: true });
  geoLabel();
  if (key === "apps")
    rpc("apps")
      .then((data) => {
        const target = $("#appList");
        if (target)
          target.innerHTML = data
            .map(
              (x) =>
                `<label class="opt">${esc(x.name)}<input type="checkbox" data-package="${esc(x.id)}" ${S.apps.includes(x.id) ? "checked" : ""}></label>`,
            )
            .join("");
      })
      .catch(() => toast("Нет доступа к списку приложений"));
}
function closePanel() {
  stack.length = 0;
  sheet.hidden = $("#veil").hidden = true;
  $("main").inert = false;
  sheet.innerHTML = "";
  previous?.focus({ preventScroll: true });
}
function back() {
  stack.pop();
  if (stack.length) show(stack.at(-1).key, true);
  else closePanel();
}
window.goBack = () => {
  if (!stack.length) return false;
  back();
  return true;
};
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") window.goBack();
});
