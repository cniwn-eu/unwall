"""Pin and verify the binary dependencies. All build caches remain outside source control."""

from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen
import hashlib, zipfile, os

root = Path(__file__).resolve().parents[1]
os.chdir(root)
Path("dist").mkdir(exist_ok=True)
Path(".work").mkdir(exist_ok=True)
version = "v26.12.22"
xray = "https://github.com/XTLS/Xray-core/releases/download/" + version + "/"
files = {
    "Xray-windows-32.zip": (
        xray + "Xray-windows-32.zip",
        "032816b84bd5405bbab7035c40ad21f2e8668b83faf0d1a7adc35e5482c22adc",
    ),
    "Xray-windows-64.zip": (
        xray + "Xray-windows-64.zip",
        "911102b2e68f91e38c44a54081657c25c586a1f4119a809b68e24c2e382a369d",
    ),
    "libv2ray.aar": (
        "https://github.com/2dust/AndroidLibXrayLite/releases/download/"
        + version
        + "/libv2ray.aar",
        "6dd2e2a0d7a07713790b96109020667594db920153c5a0e924a7dbfa166330e0",
    ),
    "wv.zip": (
        "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg",
        "ef128016dd1e51c59178c827ed5b8aa3322c57afa8675d930f8109505542ad74",
    ),
    "r8.jar": (
        "https://storage.googleapis.com/r8-releases/raw/8.7.18/r8.jar",
        "badba8e0fd96dc9f41f53a0686f20fc08f1172a9816461fec13b6635b7c883fa",
    ),
}


def get(name):
    url, digest = files[name]
    target = Path(".work") / name
    if target.exists():
        data = target.read_bytes()
    else:
        with urlopen(url, timeout=180) as r:
            data = r.read()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("SHA256: " + name)
    if not target.exists():
        target.write_bytes(data)
    if target.suffix in [".aar", ".zip"]:
        with zipfile.ZipFile(target) as z:
            z.extractall(target.with_suffix(""))
    print("Verified:", name)


if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=4) as t:
        list(t.map(get, files))
