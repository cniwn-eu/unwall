const b64 = (s) =>
  new TextDecoder().decode(
    Uint8Array.from(atob(s.trim().replace(/-/g, "+").replace(/_/g, "/")), (c) =>
      c.charCodeAt(),
    ),
  );
const cc = (n) => {
  const f = [...n.matchAll(/[\u{1F1E6}-\u{1F1FF}]/gu)]
    .map((m) => String.fromCharCode(m[0].codePointAt() - 127397))
    .join("")
    .slice(0, 2);
  return f || "";
};
function link(l) {
  try {
    l = l.trim();
    const type = l.split("://")[0].toLowerCase().replace("hy2", "hysteria2");
    if (type === "vmess") {
      const j = JSON.parse(b64(l.slice(8)));
      return srv(j.ps || j.add, cc(j.ps || ""), type, {
        host: j.add,
        port: +j.port,
        user: j.id,
        net: j.net || "tcp",
        sec: j.tls || "none",
        q: {
          path: j.path,
          host: j.host,
          sni: j.sni,
          cipher: j.scy,
          fp: j.fp,
          serviceName: j.path,
        },
        raw: l,
      });
    }
    if (!["vless", "trojan", "ss", "hysteria2"].includes(type)) return;
    let body = l;
    if (type === "ss") {
      const [a, h] = l.slice(5).split("#");
      if (!a.includes("@")) body = "ss://" + b64(a) + (h ? "#" + h : "");
    }
    const u = new URL(body.replace(/^[^:]+/, "http")),
      q = Object.fromEntries(u.searchParams);
    let user =
      decodeURIComponent(u.username) +
      (u.password ? ":" + decodeURIComponent(u.password) : "");
    if (type === "ss" && !user.includes(":")) user = b64(user);
    const name = decodeURIComponent(u.hash.slice(1)) || u.hostname;
    return srv(name, cc(name), type, {
      host: u.hostname,
      port: +u.port || +(body.match(/:(\d+)(?=[/?#]|$)/) || [])[1] || 443,
      user,
      q,
      net: q.type || "tcp",
      sec: q.security || (type === "trojan" ? "tls" : "none"),
      raw: l,
    });
  } catch (e) {}
}
function parse(text) {
  text = text.trim();
  if (!text.includes("://")) {
    try {
      text = b64(text);
    } catch (e) {}
  }
  if (/^[[{]/.test(text)) {
    try {
      return [].concat(JSON.parse(text)).flatMap((c) =>
        (c.outbounds || []).slice(0, 1).map((o) => {
          const v =
              o.settings.vnext?.[0] || o.settings.servers?.[0] || o.settings,
            t = o.protocol === "shadowsocks" ? "ss" : o.protocol,
            st = o.streamSettings || {},
            n = c.remarks || v.address;
          return srv(n, cc(n), t, {
            host: v.address,
            port: v.port,
            user:
              t === "ss"
                ? v.method + ":" + v.password
                : v.users?.[0]?.id || v.id || v.password,
            net: st.network || "tcp",
            sec: st.security || "none",
            q: {
              sni: (st.tlsSettings || st.realitySettings)?.serverName,
              pbk:
                st.realitySettings?.password || st.realitySettings?.publicKey,
              sid: st.realitySettings?.shortId,
              path: st.wsSettings?.path || st.xhttpSettings?.path,
              flow: v.users?.[0]?.flow || v.flow,
              fp: (st.tlsSettings || st.realitySettings)?.fingerprint,
              host:
                st.wsSettings?.host ||
                st.wsSettings?.headers?.Host ||
                st.xhttpSettings?.host,
              serviceName: st.grpcSettings?.serviceName,
              encryption: v.users?.[0]?.encryption || v.encryption,
              cipher: v.security,
            },
          });
        }),
      );
    } catch (e) {
      return [];
    }
  }
  return text
    .split(/\s*\n\s*/)
    .map(link)
    .filter(Boolean);
}
