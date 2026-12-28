async function copy(t) {
  if (!t) return toast("Ссылки нет");
  try {
    if (android) await rpc("copy", { text: t });
    else await navigator.clipboard.writeText(t);
    toast("Скопировано");
  } catch {
    toast("Буфер обмена недоступен");
  }
}
function commit() {
  save();
  render();
  closePanel();
}
function pinnedSort(s) {
  s.servers.sort(
    (a, b) =>
      (a.ping >= 0 && a.ping != null ? a.ping : 1e9) -
      (b.ping >= 0 && b.ping != null ? b.ping : 1e9),
  );
  commit();
}
function setFold(v) {
  for (const s of S.subs) s.closed = v;
  commit();
}
function chooseFile(qr = false) {
  const file = $("#file");
  file.accept = qr ? "image/*" : "";
  file.dataset.qr = qr ? "1" : "";
  file.click();
}
const actions = {
  author: () =>
    native
      ? rpc("author")
      : window.open("https://t.me/cniwn", "_blank", "noopener,noreferrer"),
  close: closePanel,
  back,
  fold: () => {
    sub().closed = !sub().closed;
    render();
    save();
  },
  ref: () => {
    if (stack.length) closePanel();
    return refresh(sub());
  },
  pings: () => {
    if (stack.length) closePanel();
    return pings(sub().servers);
  },
  pingOne: () => {
    closePanel();
    return pings([one()]);
  },
  pingAll: () => {
    closePanel();
    return pings(all());
  },
  refreshAll: async () => {
    closePanel();
    for (const s of S.subs) if (s.url || s.sample) await refresh(s);
  },
  collapse: () => setFold(true),
  expand: () => setFold(false),
  pin: () => {
    sub().pinned = !sub().pinned;
    commit();
    list.scrollTop = 0;
  },
  pick: async () => {
    if (state === "wait") return;
    const reconnect = state === "on";
    if (reconnect && activeId === xid) return;
    if (reconnect) await toggle();
    S.sel = xid;
    save();
    render();
    if (reconnect) await toggle(true);
  },
  file: () => chooseFile(),
  qr: () => chooseFile(true),
  photo: () => $("#photo").click(),
  import: () => importText($("#input").value),
  paste: async () => {
    try {
      $("#input").value = android
        ? await rpc("paste")
        : await navigator.clipboard.readText();
    } catch {
      toast("Вставьте текст вручную");
    }
  },
  sort: () => pinnedSort(sub()),
  link: () =>
    copy(
      sub().url ||
        sub()
          .servers.map((x) => x.raw)
          .filter(Boolean)
          .join("\n"),
    ),
  cfg: () => copy(JSON.stringify(config(one()), null, 2)),
  saveEdit: async () => {
    const s = sub(),
      url = $("#url").value.trim(),
      name = $("#name").value.trim(),
      note = $("#note").value.trim();
    if (!name) return toast("Введите название");
    if (url !== s.url && url) {
      if (!validUrl(url) || (native && !/^https:\/\//i.test(url)))
        return toast("Нужна ссылка HTTPS");
      try {
        const { result } = await subscription(url);
        reconcile(s, result);
        s.updated = Date.now();
        s.sample = false;
      } catch {
        return toast("Не удалось загрузить новую подписку");
      }
    }
    Object.assign(s, { name, note, url });
    commit();
  },
  deleteGroup: async () => {
    if (state === "wait") return;
    if (sub().servers.some((x) => x.id === activeId)) await toggle();
    S.subs = S.subs.filter((s) => s.id !== sid);
    if (!all().some((x) => x.id === S.sel)) S.sel = "";
    commit();
  },
  deleteServer: async () => {
    if (state === "wait") return;
    if (xid === activeId) await toggle();
    sub().servers = sub().servers.filter((x) => x.id !== xid);
    if (xid === S.sel) S.sel = "";
    if (!sub().servers.length && !sub().url)
      S.subs = S.subs.filter((s) => s.id !== sid);
    commit();
  },
  geo: () => updateGeo(),
  wall: (t) => {
    S.wall = t.dataset.v;
    theme();
    save();
    show("look", true);
  },
  color: (t) => {
    S.accent = t.dataset.v;
    theme();
    save();
    show("look", true);
  },
  export: () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(S)], { type: "application/json" }),
    );
    a.download = "Unwall.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    closePanel();
  },
  wipe: async () => {
    if (state === "wait") return;
    if (state === "on") await toggle();
    localStorage.removeItem(KEY);
    S = restore({ subs: DEMO ? [demoGroup()] : [], firstRun: Date.now() });
    logs = [];
    theme();
    commit();
    paint();
  },
};
app.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-a]");
  if (!t || t.disabled) return;
  const a = t.dataset.a;
  sid = t.closest(".sub")?.dataset.id || sid;
  xid = t.closest(".row")?.dataset.id || xid;
  try {
    if (panels[a]) show(a);
    else {
      if (["import", "saveEdit"].includes(a)) t.disabled = true;
      await actions[a](t);
    }
  } catch {
    toast("Действие не выполнено");
  } finally {
    t.disabled = false;
  }
});
app.addEventListener("change", (e) => {
  const el = e.target,
    k = el.dataset.k,
    pkg = el.dataset.package;
  if (pkg) {
    S.apps = S.apps.filter((v) => v !== pkg);
    if (el.checked) S.apps.push(pkg);
    save();
    return;
  }
  if (!k) return;
  let v = el.type === "checkbox" ? el.checked : el.value;
  if (
    k === "allowLAN" &&
    v &&
    !confirm(
      "Прокси станет доступен без пароля другим устройствам в локальной сети. Продолжить?",
    )
  ) {
    el.checked = false;
    return;
  }
  if (["socks", "http"].includes(k)) {
    v = +v;
    if (
      !Number.isInteger(v) ||
      v < 1024 ||
      v > 65535 ||
      v === +S[k === "socks" ? "http" : "socks"]
    ) {
      el.value = S[k];
      return toast("Укажите разные порты от 1024 до 65535");
    }
  }
  if (k === "target" && !validUrl(v)) {
    el.value = S[k];
    return toast("Нужна ссылка HTTP или HTTPS");
  }
  if (k === "subInterval") sub().interval = v || undefined;
  else if (k === "subMode") sub().mode = v;
  else S[k] = v;
  if (["mode", "ads", "lan", "subMode"].includes(k) && v && v !== "global")
    ensureGeo();
  theme();
  render();
  save();
  if (["mode", "tun"].includes(k)) show(stack.at(-1).key, true);
});
async function canvasFor(file, limit) {
  const image = await createImageBitmap(file),
    ratio = Math.min(1, limit / Math.max(image.width, image.height)),
    c = document.createElement("canvas");
  c.width = image.width * ratio;
  c.height = image.height * ratio;
  c.getContext("2d").drawImage(image, 0, 0, c.width, c.height);
  image.close();
  return c;
}
$("#photo").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    S.photo = (await canvasFor(file, 1440)).toDataURL("image/jpeg", 0.82);
    S.wall = "custom";
    save();
    theme();
    closePanel();
  } catch {
    toast("Не удалось прочитать фото");
  }
};
$("#file").onchange = async (e) => {
  const f = e.target.files[0],
    qr = e.target.dataset.qr;
  e.target.value = "";
  if (!f) return;
  try {
    if (qr) {
      const c = await canvasFor(f, 1800),
        r = jsQR(
          c.getContext("2d").getImageData(0, 0, c.width, c.height).data,
          c.width,
          c.height,
        );
      if (!r) return toast("QR-код не найден");
      return await importText(r.data);
    }
    const text = await f.text();
    let j;
    try {
      j = JSON.parse(text);
    } catch {}
    if (j?.subs) {
      if (
        !confirm(
          "Заменить данные из резервной копии? Используйте только собственные копии.",
        )
      )
        return;
      j.auto = false;
      j.allowLAN = false;
      j.startup = false;
      if (state === "on") await toggle();
      S = restore(j);
      theme();
      commit();
      return toast("Копия восстановлена");
    }
    await importText(text);
  } catch {
    toast("Не удалось прочитать файл");
  }
};
async function init() {
  S.firstRun ||= Date.now();
  if (!S.sel && cur()) S.sel = cur().id;
  save();
  theme();
  render();
  paint();
  refreshDue(true);
  setInterval(refreshDue, 60000);
  if (native || S.mode !== "global" || S.ads || S.lan) ensureGeo();
  if (android) {
    try {
      const v = await rpc("status");
      if (v.running) {
        state = "on";
        activeId = S.sel;
        t0 = v.since;
        paint();
        tick();
        timer = setInterval(tick, 1000);
        return;
      }
    } catch {}
  }
  if (S.auto && core() && cur()) toggle();
}
init();
