param([string]$Version = '', [ValidateSet('debug','release')][string]$BuildType = 'release')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
if (!$Version) { $Version=(Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json).version }
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid version' }
$prefix = if ([version]$Version -ge [version]"0.3.0") { "xianji" } else { "daylist" }
$apk = Join-Path $projectRoot "releases/$prefix-$Version-$BuildType.apk"
$sdk = Join-Path $projectRoot '.tools/android-sdk'
$env:JAVA_HOME = (Get-ChildItem -LiteralPath (Join-Path $projectRoot '.tools/java') -Directory | Select-Object -First 1).FullName
$signature = & (Join-Path $sdk 'build-tools/36.0.0/apksigner.bat') verify --verbose --print-certs $apk | Out-String
if ($LASTEXITCODE -ne 0 -or $signature -notmatch 'Verified using v2 scheme.*true') { throw 'APK signature verification failed' }
$policy=Get-Content -LiteralPath (Join-Path $projectRoot 'android/update-identity.json') -Raw | ConvertFrom-Json
if ($signature -notmatch "Signer #1 certificate SHA-256 digest: $($policy.signingCertificateSha256)") { throw 'Signing identity changed; this APK cannot update existing installations' }
$identity = & (Join-Path $sdk 'build-tools/36.0.0/aapt.exe') dump badging $apk | Out-String
if ($LASTEXITCODE -ne 0 -or $identity -notmatch "package: name='app.daylist.personal'" -or $identity -notmatch "versionName='$([regex]::Escape($Version))'") { throw 'Wrong package or version' }
if ($BuildType -eq 'release' -and $identity -match 'application-debuggable') { throw 'Public release must not be debuggable' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($apk)
$sha = [Security.Cryptography.SHA256]::Create()
$verified = 0
try {
    foreach ($entry in $zip.Entries) {
        if ($entry.FullName -match '(?i)(\.map$|\.keystore$|\.jks$|(^|/)(live-api-key|CapacitorStorage\.xml|maintenance.*\.json)$)') { throw "Private artifact in APK: $($entry.FullName)" }
    }
    $dist = Join-Path $projectRoot 'dist'
    foreach ($file in Get-ChildItem -LiteralPath $dist -Recurse -File) {
        $relative = $file.FullName.Substring($dist.Length + 1).Replace('\','/')
        $entry = $zip.GetEntry("assets/public/$relative")
        if (!$entry) { throw "Missing web asset: $relative" }
        $stream = $entry.Open()
        try { $embedded = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','') } finally { $stream.Dispose() }
        if ($embedded -ne (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash) { throw "Web asset mismatch: $relative" }
        $content = [IO.File]::ReadAllText($file.FullName)
        if ($content -match 'sk-[a-f0-9]{32}|[a-f0-9]{32}\.[a-zA-Z0-9]{16}|test-instrumentation-no-real-key|window\.testModelResponse|127\.0\.0\.1:5173') { throw "Credential, test double or development URL found in $relative" }
        $verified++
    }
    $entry = $zip.GetEntry('assets/capacitor.config.json')
    $reader = [IO.StreamReader]::new($entry.Open())
    try { $config = $reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
    if ($config.loggingBehavior -ne 'none') { throw 'Native HTTP request logging must be disabled' }
} finally { $sha.Dispose(); $zip.Dispose() }
$report = [ordered]@{ apk=$apk; bytes=(Get-Item -LiteralPath $apk).Length; sha256=(Get-FileHash -LiteralPath $apk).Hash.ToLower(); package='app.daylist.personal'; version=$Version; buildType=$BuildType; debuggable=($identity -match 'application-debuggable'); signatureV2=$true; matchingWebAssets=$verified; credentialPatternAndTestDoubleScan='passed'; nativeRequestLogging='disabled' }
$report | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $projectRoot "artifacts/apk-verification-$Version.json") -Encoding UTF8
$signature | Set-Content -LiteralPath (Join-Path $projectRoot "artifacts/apk-signature-$Version.txt") -Encoding UTF8
$report | ConvertTo-Json
