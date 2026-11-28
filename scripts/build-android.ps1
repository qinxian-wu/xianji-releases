param([switch]$SkipWebBuild, [ValidateSet('debug','release')][string]$BuildType = 'release')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location $projectRoot
try {
    $portableJava = Join-Path $projectRoot '.tools\java'
    if (Test-Path -LiteralPath $portableJava) {
        $jdkDirectory = Get-ChildItem -LiteralPath $portableJava -Directory | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'bin\java.exe') } | Select-Object -First 1
        if ($jdkDirectory) { $env:JAVA_HOME = $jdkDirectory.FullName }
    }
    $portableSdk = Join-Path $projectRoot '.tools\android-sdk'
    if (Test-Path -LiteralPath $portableSdk) { $env:ANDROID_HOME = $portableSdk }
    if (!$env:JAVA_HOME -or !$env:ANDROID_HOME) { throw 'Java / Android SDK not found. Set JAVA_HOME and ANDROID_HOME first.' }
    $env:GRADLE_USER_HOME = Join-Path $projectRoot '.tools\gradle-cache'
    if (!$SkipWebBuild) {
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw 'Web build failed' }
    }
    & npx.cmd cap sync android
    if ($LASTEXITCODE -ne 0) { throw 'Capacitor sync failed' }
    Push-Location (Join-Path $projectRoot 'android')
    try {
        $assembleTask = if ($BuildType -eq 'release') { 'assembleRelease' } else { 'assembleDebug' }
        & .\gradlew.bat $assembleTask --no-daemon --console=plain
        if ($LASTEXITCODE -ne 0) { throw 'Android build failed' }
    } finally { Pop-Location }
    $releaseDirectory = Join-Path $projectRoot 'releases'
    New-Item -ItemType Directory -Force -Path $releaseDirectory | Out-Null
    $appVersion = (Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json).version
    if ($appVersion -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid package version' }
    $apk = Join-Path $releaseDirectory "xianji-$appVersion-$BuildType.apk"
    $policy=Get-Content -LiteralPath (Join-Path $projectRoot 'android/update-identity.json') -Raw | ConvertFrom-Json
    $previousType = if ($policy.releasedBuildType) { $policy.releasedBuildType } else { 'debug' }
    $previous=Join-Path $releaseDirectory "xianji-$($policy.releasedVersionName)-$previousType.apk"
    if (!(Test-Path -LiteralPath $previous)) { throw 'Restore the last delivered APK before building a compatible update' }
    & (Join-Path $PSScriptRoot 'assert-update-compatible.ps1') -PreviousApk $previous -CandidateApk (Join-Path $projectRoot "android/app/build/outputs/apk/$BuildType/app-$BuildType.apk")
    Copy-Item -LiteralPath (Join-Path $projectRoot "android/app/build/outputs/apk/$BuildType/app-$BuildType.apk") -Destination $apk
    Get-FileHash -LiteralPath $apk -Algorithm SHA256 | Format-List
    Write-Output "APK: $apk"
} finally { Pop-Location }
