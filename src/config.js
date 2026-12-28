function config(x, probe = false) {
  const q = x.q || {},
    [m, pw] = String(x.user).split(/:(.*)/s);
  if (!["ss", "trojan", "vmess", "vless"].includes(x.type))
    throw Error("Протокол не поддерживается");
  const settings = { address: x.host, port: Number(x.port) };
  if (x.type === "vless" || x.type === "vmess") {
    settings.id = x.user;
    if (x.type === "vless") {
      settings.encryption = q.encryption || "none";
      settings.flow = q.flow || "";
    } else settings.security = q.cipher || "auto";
    if (S.mux) settings.multiplex = { maxInnerConns: 8, xudpMaxInnerConns: 8 };
  } else if (x.type === "ss") {
    settings.method = m;
    settings.password = pw;
  } else settings.password = x.user;
  const ss = { network: x.net, security: x.sec };
  if (x.sec === "tls")
    ss.tlsSettings = {
      serverName: q.sni || x.host,
      fingerprint: q.fp || "chrome",
    };
  if (x.sec === "reality")
    ss.realitySettings = {
      serverName: q.sni,
      password: q.pbk,
      shortId: q.sid || "",
      fingerprint: q.fp || "chrome",
    };
  if (x.net === "ws")
    ss.wsSettings = { path: q.path || "/", host: q.host || x.host };
  if (x.net === "grpc") ss.grpcSettings = { serviceName: q.serviceName || "" };
  if (x.net === "xhttp")
    ss.xhttpSettings = {
      path: q.path || "/",
      host: q.host || "",
      mode: q.mode || "auto",
    };
  if (S.frag) ss.sockopt = { dialerProxy: "fragment" };
  const lines = (t) => t.split(/[\s,]+/).filter(Boolean),
    rules = [];
  const add = (txt, tag) => {
    const l = lines(txt),
      ip = l.filter(
        (v) => v.startsWith("geoip:") || /^[\d.:]+(\/\d+)?$/.test(v),
      ),
      d = l.filter((v) => !ip.includes(v));
    if (ip.length) rules.push({ type: "field", ip, outboundTag: tag });
    if (d.length) rules.push({ type: "field", domain: d, outboundTag: tag });
  };
  const mode = owner(x)?.mode || S.mode;
  if (!probe) {
    if (S.ads) add("geosite:category-ads-all", "block");
    if (S.lan) add("geoip:private", "direct");
    if (mode !== "global") {
      add(S.block, "block");
      add(S.proxy, "proxy");
      add(S.direct, "direct");
      if (mode === "regional")
        add(
          "geoip:" +
            S.region +
            (S.region === "ru" ? " geosite:category-ru" : ""),
          "direct",
        );
    }
  }
  const sniffing = {
    enabled: S.sniff,
    destOverride: ["http", "tls", "quic"],
    routeOnly: true,
  };
  const listen = S.allowLAN ? "0.0.0.0" : "127.0.0.1";
  const inbounds = [
    {
      tag: "socks",
      listen,
      port: +S.socks,
      protocol: "socks",
      settings: { udp: S.udp },
      sniffing,
    },
  ];
  if (S.httpOn || windows)
    inbounds.push({
      tag: "http",
      listen,
      port: +S.http,
      protocol: "http",
      settings: {},
      sniffing,
    });
  if (!probe && (android || S.tun))
    inbounds.push({
      tag: "tun",
      protocol: "tun",
      settings: {
        name: "Unwall",
        mtu: 1500,
        ...(windows
          ? {
              gateway: ["10.110.0.1/30", "fdfe:10:110::1/126"],
              dns: ["1.1.1.1", "1.0.0.1"],
              autoSystemRoutingTable: [
                "0.0.0.0/1",
                "128.0.0.0/1",
                "::/1",
                "8000::/1",
              ],
              autoOutboundsInterface: "auto",
            }
          : {}),
      },
      sniffing,
    });
  return {
    log: { loglevel: S.logging },
    dns: {
      servers: [S.dns],
      queryStrategy: S.ip === "Auto" ? "UseIP" : "Use" + S.ip,
    },
    stats: {},
    policy: {
      system: { statsOutboundUplink: true, statsOutboundDownlink: true },
    },
    inbounds: probe ? [] : inbounds,
    outbounds: [
      {
        tag: "proxy",
        protocol: x.type === "ss" ? "shadowsocks" : x.type,
        settings,
        streamSettings: ss,
      },
      { tag: "direct", protocol: "freedom" },
      { tag: "block", protocol: "blackhole" },
      ...(S.frag
        ? [
            {
              tag: "fragment",
              protocol: "freedom",
              settings: {
                fragment: {
                  packets: "tlshello",
                  length: "100-200",
                  interval: "10-20",
                },
              },
            },
          ]
        : []),
    ],
    routing: { domainStrategy: "IPIfNonMatch", rules },
  };
}
