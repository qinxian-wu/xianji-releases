param([string]$Version = '', [ValidateSet('debug','release')][string]$BuildType = 'release')
$ErrorActionPreference = 'Stop'
$workspace = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
if (!$Version) { $Version = (Get-Content -LiteralPath (Join-Path $workspace 'package.json') -Raw | ConvertFrom-Json).version }
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid version' }
$source = Join-Path $workspace "releases/xianji-$Version-$BuildType.apk"
if (!(Test-Path -LiteralPath $source -PathType Leaf)) { throw 'Verified APK is missing' }
$expected = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash
$verification = Get-Content -LiteralPath (Join-Path $workspace "artifacts/apk-verification-$Version.json") -Raw | ConvertFrom-Json
if ($verification.sha256 -ne $expected -or !$verification.signatureV2 -or $verification.buildType -ne $BuildType) { throw 'Verify the final APK before desktop delivery' }
$desktop = [IO.Path]::GetFullPath([Environment]::GetFolderPath('Desktop'))
$archive = [IO.Path]::GetFullPath((Join-Path $workspace 'releases/archive/desktop'))
if (!$archive.StartsWith($workspace + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Archive must stay inside this workspace' }
New-Item -ItemType Directory -Force -Path $archive | Out-Null
$target = Join-Path $desktop "弦记-$Version.apk"
$moved = [Collections.Generic.List[object]]::new()
function Move-ToArchive([IO.FileInfo]$File) {
    $absolute = [IO.Path]::GetFullPath($File.FullName)
    if ([IO.Path]::GetDirectoryName($absolute) -ne $desktop) { throw 'Unexpected desktop source' }
    $hash = (Get-FileHash -LiteralPath $absolute -Algorithm SHA256).Hash
    $destination = Join-Path $archive $File.Name
    $suffix = 1
    while (Test-Path -LiteralPath $destination) { $destination = Join-Path $archive ($File.BaseName + '-archive-' + $suffix + $File.Extension); $suffix++ }
    $resolved = [IO.Path]::GetFullPath($destination)
    if (!$resolved.StartsWith($archive + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Archive destination escaped workspace' }
    Move-Item -LiteralPath $absolute -Destination $resolved
    if ((Get-FileHash -LiteralPath $resolved -Algorithm SHA256).Hash -ne $hash) { throw 'Archive verification failed' }
    $moved.Add([pscustomobject]@{ original=$absolute; archived=$resolved; sha256=$hash.ToLower() })
}
if ((Test-Path -LiteralPath $target) -and (Get-FileHash -LiteralPath $target).Hash -ne $expected) { Move-ToArchive (Get-Item -LiteralPath $target) }
Copy-Item -LiteralPath $source -Destination $target -Force
if ((Get-FileHash -LiteralPath $target).Hash -ne $expected) { throw 'Desktop copy verification failed' }
foreach ($file in Get-ChildItem -LiteralPath $desktop -File -Filter '*.apk') {
    if ($file.FullName -ne $target -and $file.Name -match '^(弦记|日常|xianji|daylist)-\d+\.\d+\.\d+(-debug)?\.apk$') { Move-ToArchive $file }
}
$report = [ordered]@{ version=$Version; desktop=$target; sha256=$expected.ToLower(); bytes=(Get-Item -LiteralPath $target).Length; archive=$archive; moved=@($moved.ToArray()) }
$report | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $workspace "artifacts/desktop-delivery-$Version.json") -Encoding utf8
$report | ConvertTo-Json -Depth 5
