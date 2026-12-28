$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    python native/deps.py
    if ($LASTEXITCODE) {throw 'Dependency check failed'}
    python src/build.py
    if ($LASTEXITCODE) {throw 'UI build failed'}
    & ./native/android/build.ps1
    python native/windows/build.py --test
    if ($LASTEXITCODE) {throw 'Windows build or test failed'}
    Get-ChildItem dist/Unwall-*.apk,dist/Unwall-*.exe | Sort-Object Name | ForEach-Object {
        (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower() + '  ' + $_.Name
    } | Set-Content dist/SHA256SUMS.txt -Encoding Ascii
} finally { Pop-Location }
