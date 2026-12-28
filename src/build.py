from pathlib import Path
from base64 import b64encode
import json

src = Path(__file__).resolve().parent
read = lambda file: (src / file).read_text("utf-8")
assets = {}
for p in sorted((src / "assets").iterdir()):
    if p.suffix == ".txt":
        continue
    mime = (
        "image/svg+xml"
        if p.suffix == ".svg"
        else "font/woff2" if p.suffix == ".woff2" else "image/" + p.suffix[1:]
    )
    assets[p.stem] = "data:" + mime + ";base64," + b64encode(p.read_bytes()).decode()
css = read("style.css")
for k in list(assets):
    if "@" + k + "@" in css:
        css = css.replace("@" + k + "@", assets.pop(k))
script = (
    read("jsQR.js")
    + ";const assets="
    + json.dumps(assets)
    + ", icons="
    + read("icons.json")
    + ", LOGO="
    + json.dumps(read("logo.svg"))
    + ";\n"
)
script += "\n".join(
    read(f + ".js")
    for f in ["model", "parser", "geo", "config", "home", "panels", "actions"]
)
page = read("index.html").replace("/*STYLE*/", css).replace("/*SCRIPT*/", script)
for kind in ["demo", "core"]:
    (src.parent / f"unwall-{kind}.html").write_text(
        page.replace("/*DEMO*/", str(kind == "demo").lower()), encoding="utf8"
    )
