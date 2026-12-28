param([Parameter(Mandatory=$true)][string]$Serial,[string]$SdkPath=(Join-Path $env:USERPROFILE 'AppData\Local\Android\Sdk'))
$ErrorActionPreference='Stop'
$apk=Join-Path (Split-Path -Parent $PSScriptRoot) 'dist\Zhuye-0.1.0.apk'
if(!(Test-Path -LiteralPath $apk)){throw 'Run package.ps1 first'}
$adb=Join-Path $SdkPath 'platform-tools\adb.exe'
& $adb -s $Serial get-state
if($LASTEXITCODE -ne 0){throw 'Device unavailable. Unlock phone and authorize this computer.'}
& $adb -s $Serial install -r $apk
if($LASTEXITCODE -ne 0){throw 'Install failed. Keep existing app data and check the message.'}
& $adb -s $Serial shell am start -n cn.zhuyetrip.app/.MainActivity
if($LASTEXITCODE -ne 0){throw 'Start failed'}
