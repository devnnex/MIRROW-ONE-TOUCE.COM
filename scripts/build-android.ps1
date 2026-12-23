$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $root
try {
    if (Test-Path -LiteralPath ".runtime\node.exe") { $env:Path = "$root\.runtime;$env:Path" }
    if (Test-Path -LiteralPath ".runtime\java21") {
        $env:JAVA_HOME = "$root\.runtime\java21"
        $env:Path = "$env:JAVA_HOME\bin;$env:Path"
    }
    if (Test-Path -LiteralPath ".runtime\android") { $env:ANDROID_HOME = "$root\.runtime\android" }
    if (Test-Path -LiteralPath ".runtime\gradle-8.11.1") {
        $env:Path = "$root\.runtime\gradle-8.11.1\bin;$env:Path"
        $env:GRADLE_USER_HOME = "$root\.runtime\gradle-data"
    }
    $site = (Get-Content -LiteralPath android/release.json -Raw | ConvertFrom-Json).site
    node scripts/android-config.js $site
    if ($LASTEXITCODE -ne 0) { throw "No se pudo preparar la clave publica del APK." }
    gradle.bat -p android :app:testDebugUnitTest :app:assembleDebug --no-daemon
    if ($LASTEXITCODE -ne 0) { throw "Error al compilar el APK." }
    node scripts/package-android.js
    if ($LASTEXITCODE -ne 0) { throw "Error al copiar el APK." }
    & "$env:ANDROID_HOME\build-tools\35.0.0\apksigner.bat" verify --verbose Mirrow-Android.apk
    if ($LASTEXITCODE -ne 0) { throw "No se pudo verificar la firma del APK." }
} finally { Pop-Location }
