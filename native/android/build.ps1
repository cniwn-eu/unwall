$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force -Path "$HOME\.android" | Out-Null
$secret="$HOME\.android\unwall-signing.dpapi"
if(!(Test-Path $secret)){
 $bytes=New-Object byte[] 32
 [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
 ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $secret
}
$secured=Get-Content $secret | ConvertTo-SecureString
try{
 $env:UNWALL_SIGN=[Net.NetworkCredential]::new('',$secured).Password
 python "$PSScriptRoot\build.py"
 if($LASTEXITCODE -ne 0){throw 'Build failed'}
}finally{Remove-Item Env:\UNWALL_SIGN -ErrorAction SilentlyContinue}
