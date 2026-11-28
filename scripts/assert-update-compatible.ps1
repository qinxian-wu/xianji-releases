param([Parameter(Mandatory=$true)][string]$PreviousApk,[Parameter(Mandatory=$true)][string]$CandidateApk)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
$policy=Get-Content -LiteralPath (Join-Path $projectRoot 'android/update-identity.json') -Raw | ConvertFrom-Json
$sdk=Join-Path $projectRoot '.tools/android-sdk'
if (!$env:JAVA_HOME) { $env:JAVA_HOME=(Get-ChildItem -LiteralPath (Join-Path $projectRoot '.tools/java') -Directory | Select-Object -First 1).FullName }
function Read-Identity([string]$Path) {
    $resolved=(Resolve-Path -LiteralPath $Path).Path
    $cert=& (Join-Path $sdk 'build-tools/36.0.0/apksigner.bat') verify --print-certs $resolved | Out-String
    if($LASTEXITCODE -ne 0 -or $cert -notmatch 'Signer #1 certificate SHA-256 digest: ([a-fA-F0-9]+)'){throw 'Invalid signing certificate'}
    $digest=$Matches[1].ToLower()
    $badging=& (Join-Path $sdk 'build-tools/36.0.0/aapt.exe') dump badging $resolved | Out-String
    if($LASTEXITCODE -ne 0 -or $badging -notmatch "package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'"){throw 'Invalid APK identity'}
    return [pscustomobject]@{path=$resolved;package=$Matches[1];code=[long]$Matches[2];version=$Matches[3];certificate=$digest;sha256=(Get-FileHash -LiteralPath $resolved -Algorithm SHA256).Hash}
}
$previous=Read-Identity $PreviousApk
$candidate=Read-Identity $CandidateApk
foreach($identity in @($previous,$candidate)) {
    if($identity.package -ne $policy.applicationId -or $identity.certificate -ne $policy.signingCertificateSha256){throw 'APK package or certificate differs from the existing update identity'}
}
if($candidate.code -lt $previous.code -or ($candidate.code -eq $previous.code -and $candidate.sha256 -ne $previous.sha256)){throw 'New APK content requires a strictly higher versionCode'}
if($candidate.code -lt $policy.releasedVersionCode){throw 'Candidate predates the last delivered version'}
[pscustomobject]@{compatible=$true;previousVersion=$previous.version;candidateVersion=$candidate.version;package=$candidate.package;certificate=$candidate.certificate;note='Identity check only; does not replace data-upgrade testing'}
