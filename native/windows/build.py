from pathlib import Path
import hashlib, os, zipfile, subprocess as sp, sys

root = Path(__file__).resolve().parents[2]
os.chdir(root)
src = Path("native/windows")
wv = Path(".work/wv")
lib = wv / "lib/net462"
csc = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
shared = [lib / ("Microsoft.Web.WebView2." + p + ".dll") for p in ("WinForms", "Core")]
for arch, bits in [("x64", "64"), ("x86", "32")]:
    work = Path(".work") / arch
    work.mkdir(exist_ok=True)
    xr = Path(".work/Xray-windows-" + bits)

    def build(out, files, refs, other=()):
        sp.run(
            [
                csc,
                "/nologo",
                "/target:winexe",
                "/codepage:65001",
                "/optimize+",
                "/win32icon:native/windows/icon.ico",
                "/platform:" + arch,
                "/out:" + str(out),
                *[
                    "/r:" + str(r)
                    for r in ["System.Windows.Forms.dll", "System.Drawing.dll", *refs]
                ],
                *other,
                *files,
            ],
            check=True,
        )

    build(
        work / "Unwall.exe",
        [src / n for n in ("Client.cs", "Engine.cs", "SystemProxy.cs")],
        [*shared, "System.Web.Extensions.dll"],
    )
    bundle = work / "bundle.zip"
    with zipfile.ZipFile(
        bundle, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=3
    ) as z:
        for f in [
            work / "Unwall.exe",
            *shared,
            wv / "build/native" / arch / "WebView2Loader.dll",
            xr / "xray.exe",
            xr / "wintun.dll",
            *[Path(".work/libv2ray/assets") / n for n in ["geoip.dat", "geosite.dat"]],
        ]:
            z.write(f, f.name)
        for f in Path("src/assets").glob("*.txt"):
            z.write(f, "licenses/" + f.name)
        for n in ["LICENSE", "THIRD_PARTY.md"]:
            if Path(n).exists():
                z.write(n, "licenses/" + n)
        for n in ["LICENSE", "NOTICE"]:
            z.write(wv / (n + ".txt"), "licenses/WebView2-" + n + ".txt")
        for n in ["LICENSE", "LICENSE-Wintun"]:
            z.write(xr / n, "licenses/Xray-" + n + ".txt")
        z.write("unwall-core.html", "ui/index.html")
    digest = hashlib.sha256(bundle.read_bytes()).hexdigest()[:14]
    launcher = work / "Launcher.cs"
    launcher.write_text(
        (src / "Launcher.cs").read_text("utf8").replace("BUNDLE_ID", digest),
        encoding="utf8",
    )
    out = Path("dist") / ("Unwall-" + arch + ".exe")
    build(
        out,
        [launcher],
        ["System.IO.Compression.dll"],
        ["/resource:" + str(bundle) + ",bundle.zip"],
    )
    print(out, out.stat().st_size, flush=True)
    if "--test" in sys.argv:
        status = sp.run([out, "--smoke-test"], timeout=60).returncode
        data = Path(os.environ["LOCALAPPDATA"]) / "Unwall" / ("Check-" + arch)
        print("TEST", arch, status, flush=True)
        for f in (["error.txt"] if status else ["check.json", "probe.txt"]):
            if (data / f).exists():
                print((data / f).read_text("utf8"), flush=True)
        if status:
            sys.exit(1)
