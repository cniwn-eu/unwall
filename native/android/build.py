from pathlib import Path
import os, sys, subprocess as sp, shutil, zipfile

root = Path(__file__).resolve().parents[2]
os.chdir(root)
b = Path(".work/android")
b.mkdir(exist_ok=True)
src = Path("native/android")
lib = Path(".work/libv2ray")
sdk = Path(os.getenv("ANDROID_HOME", "C:/android-sdk"))
bt = sdk / "build-tools/34.0.0"
sdkjar = sdk / "platforms/android-34/android.jar"
jdk = Path(os.getenv("JAVA_HOME", "C:/Program Files/Java/jdk-21.0.12")) / "bin"


def run(*cmd):
    sp.run([str(x) for x in cmd], check=True)


for d in ["assets", "dex", "classes"]:
    (b / d).mkdir(exist_ok=True)
shutil.copy("unwall-core.html", b / "assets/index.html")
for name in ["geoip.dat", "geosite.dat"]:
    shutil.copy(lib / "assets" / name, b / "assets" / name)
run(
    jdk / "javac.exe",
    "--release",
    "8",
    "-encoding",
    "UTF-8",
    "-cp",
    str(sdkjar) + ";" + str(lib / "classes.jar"),
    "-d",
    b / "classes",
    *src.glob("*.java")
)
run(
    jdk / "java.exe",
    "-cp",
    ".work/r8.jar",
    "com.android.tools.r8.D8",
    "--release",
    "--min-api",
    "26",
    "--lib",
    sdkjar,
    "--output",
    b / "dex",
    lib / "classes.jar",
    *(b / "classes").rglob("*.class")
)
run(
    bt / "aapt.exe",
    "package",
    "-f",
    "-M",
    src / "AndroidManifest.xml",
    "-I",
    sdkjar,
    "-S",
    src / "res",
    "-A",
    b / "assets",
    "-F",
    b / "base.apk",
)
key = Path.home() / ".android/unwall-release.p12"
key.parent.mkdir(exist_ok=True)
if not key.exists():
    run(
        jdk / "keytool.exe",
        "-genkeypair",
        "-keystore",
        key,
        "-alias",
        "unwall",
        "-keyalg",
        "RSA",
        "-keysize",
        "3072",
        "-validity",
        "10000",
        "-storepass:env",
        "UNWALL_SIGN",
        "-dname",
        "CN=Unwall, O=Unwall",
    )
for abi in ["armeabi-v7a", "arm64-v8a"]:
    shutil.copy(b / "base.apk", b / "raw.apk")
    out = Path("dist") / ("Unwall-" + abi + ".apk")
    with zipfile.ZipFile(b / "raw.apk", "a", compression=zipfile.ZIP_DEFLATED) as z:
        z.write(b / "dex/classes.dex", "classes.dex")
        z.write(lib / "jni" / abi / "libgojni.so", "lib/" + abi + "/libgojni.so")
        for f in Path("src/assets").glob("*.txt"):
            z.write(f, "assets/licenses/" + f.name)
        for name in ["GPL-3.0.txt", "LGPL-3.0.txt"]:
            z.write(src / name, "assets/licenses/" + name)
        for name in ["LICENSE", "THIRD_PARTY.md"]:
            z.write(name, "assets/licenses/" + name)
    run(bt / "zipalign.exe", "-f", "4", b / "raw.apk", b / "aligned.apk")
    sign = [jdk / "java.exe", "-jar", bt / "lib/apksigner.jar"]
    run(
        *sign,
        "sign",
        "--ks",
        key,
        "--ks-pass",
        "env:UNWALL_SIGN",
        "--v4-signing-enabled",
        "false",
        "--out",
        out,
        b / "aligned.apk"
    )
    run(*sign, "verify", "--verbose", out)
    result = sp.check_output([bt / "aapt.exe", "dump", "badging", out])
    print(
        [
            s
            for s in result.decode("utf8", "replace").splitlines()
            if s.startswith(
                ("native-code", "package:", "launchable-activity", "sdkVersion")
            )
        ]
    )
