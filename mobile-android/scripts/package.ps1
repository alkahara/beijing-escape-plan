param([string]$SdkPath = (Join-Path $env:USERPROFILE 'AppData\Local\Android\Sdk'))
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$env:ANDROID_HOME = $SdkPath
if (!(Test-Path -LiteralPath "$env:JAVA_HOME\bin\java.exe")) { throw 'Set JAVA_HOME to JDK 21 first' }
& .\gradlew.bat --console=plain :app:assembleRelease
if ($LASTEXITCODE -ne 0) { throw 'Release build failed' }
New-Item -ItemType Directory -Force -Path secrets,dist | Out-Null
$keystore = Join-Path (Get-Location) 'secrets\zhuye-internal-v1.jks'
$passfile = Join-Path (Get-Location) 'secrets\signing-password.txt'
if (!(Test-Path -LiteralPath $keystore)) {
    if (Test-Path -LiteralPath $passfile) { throw 'Password exists without keystore. Check secrets before continuing.' }
    $bytes = [byte[]]::new(32)
    [Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
    [IO.File]::WriteAllText($passfile,[Convert]::ToBase64String($bytes))
    & "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -keystore $keystore -storepass:file $passfile -keypass:file $passfile -alias zhuye-internal -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Zhuye Internal, O=Zhuye' -storetype PKCS12
    if ($LASTEXITCODE -ne 0) { throw 'Key generation failed. Inspect secrets.' }
}
$tools = Join-Path $SdkPath 'build-tools\36.0.0'
$apk = Join-Path (Get-Location) 'dist\Zhuye-0.7.13.apk'
& "$tools\zipalign.exe" -f -p 4 app\build\outputs\apk\release\app-release-unsigned.apk dist\aligned.apk
if ($LASTEXITCODE -ne 0) { throw 'Alignment failed' }
& "$tools\apksigner.bat" sign --ks $keystore --ks-key-alias zhuye-internal --ks-pass "file:$passfile" --out $apk dist\aligned.apk
if ($LASTEXITCODE -ne 0) { throw 'Signing failed' }
& "$tools\apksigner.bat" verify --verbose --print-certs $apk
if ($LASTEXITCODE -ne 0) { throw 'Signature verification failed' }
Get-FileHash -LiteralPath $apk -Algorithm SHA256 | Format-List
Write-Output 'Keep secrets locally for compatible updates. Never commit keys or password files.'
