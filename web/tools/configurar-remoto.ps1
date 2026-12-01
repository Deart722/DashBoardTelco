# Configurador de DashBoardTelco fuera de casa (sin IA; solo git, gh y Windows).
# Se puede repetir: cada paso comprueba lo que ya esta hecho. Pide S/N antes de crear algo en GitHub, de subir y de crear la tarea.
#  1. Comprueba git, gh (con sesion), Node y el vault.
#  2. Crea el repositorio privado de notas (gh repo create --private).
#  3. Inicializa el vault: git init, lista blanca (.gitignore), .gitattributes y .github\workflows\panel.yml.
#  4. Muestra carpetas y tamano, y sube (git push, nunca --force).
#  5. Activa GitHub Pages del repositorio publico con despliegue por Actions.
#  6. Lanza el flujo panel.
#  7. Crea (o actualiza) la tarea programada SincronizarNotas.
#  8. Explica como crear el token; el configurador nunca lo pide ni lo guarda.
# Nunca borra nada del vault ni modifica raw\. Con -Simular solo imprime las acciones (no usa la red, no crea nada, no pregunta).
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -File configurar-remoto.ps1 [-Vault C:\Vault] [-RepoNotas Deart722/dashboardtelco-notas] [-Simular]
# Este archivo es solo ASCII: los textos con tildes usan \uXXXX y los convierte T (Windows PowerShell 5.1 lee mal UTF-8 sin BOM).
param(
    [string]$Vault = 'C:\Vault',
    [string]$RepoNotas = 'Deart722/dashboardtelco-notas',
    [string]$RepoHerramienta = 'Deart722/DashBoardTelco',
    [switch]$Simular,
    # Solo para pruebas: respuestas S/N (separadas por comas) en lugar de preguntar; si se acaban, se responde N.
    [string[]]$Respuestas,
    # Solo para pruebas: no usar gh ni abrir el navegador. No salta ninguna comprobacion de seguridad.
    [switch]$SinGh,
    [switch]$SinNavegador
)
$ErrorActionPreference = 'Stop'
$Vault = $Vault.TrimEnd('\')
$Web = Split-Path -Parent $PSScriptRoot
$RepoLocal = Split-Path -Parent $Web
$Remoto = Join-Path $Web 'remoto'
$Registro = Join-Path $Web '.sync'
$ScriptSync = Join-Path $PSScriptRoot 'sincronizar-notas.ps1'
$UrlPages = 'https://deart722.github.io/DashBoardTelco/'
$UrlToken = 'https://github.com/settings/personal-access-tokens/new'
$NombreRepoNotas = ($RepoNotas -split '/')[-1]
$Total = 8

function T($s) { [regex]::Replace($s, '\\u([0-9a-fA-F]{4})|\{U\+([0-9a-fA-F]{4})\}', { param($m) $h = $m.Groups[1].Value; if (-not $h) { $h = $m.Groups[2].Value }; [string][char][Convert]::ToInt32($h, 16) }) }
function Say($s) { Write-Host (T $s) }
function Paso($n, $titulo) {
    Write-Host ''
    $pre = ''
    if ($Simular) { $pre = (T '[SIMULACI\u00d3N] ') }
    Write-Host ("{0}Paso {1}/{2}: {3}" -f $pre, $n, $Total, (T $titulo)) -ForegroundColor Cyan
}
function Parar($mensaje) { Write-Host ''; Say ("ERROR: " + $mensaje); exit 1 }
$UsarRespuestas = $PSBoundParameters.ContainsKey('Respuestas')
$ColaRespuestas = New-Object System.Collections.Generic.Queue[string]
if ($UsarRespuestas) { foreach ($x in $Respuestas) { foreach ($y in ($x -split ',')) { $ColaRespuestas.Enqueue($y.Trim()) } } }
function Pregunta($texto) {
    if ($UsarRespuestas) {
        $r = 'N'
        if ($ColaRespuestas.Count -gt 0) { $r = $ColaRespuestas.Dequeue() }
        Write-Host ((T $texto) + " [S/N] $r")
    } else { $r = Read-Host ((T $texto) + ' [S/N]') }
    return ($r -match '^\s*[sS]([iI]|\u00ed|\u00cd)?\s*$')
}
# Ejecuta un programa externo y devuelve su codigo de salida (la salida se muestra salvo que se pida lo contrario).
function Ejecutar([string]$exe, [string[]]$argumentos, [switch]$Silencio) {
    $previo = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        if ($Silencio) { & $exe @argumentos 2>&1 | Out-Null } else { & $exe @argumentos 2>&1 | ForEach-Object { Write-Host $_ } }
        return $LASTEXITCODE
    } finally { $ErrorActionPreference = $previo }
}
function Salida([string]$exe, [string[]]$argumentos) {
    $previo = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { return @(& $exe @argumentos 2>$null) } finally { $ErrorActionPreference = $previo }
}
# Sin bloque param: $args recibe tal cual los argumentos (un parametro con nombre como $a capturaria "-A" de "git add -A").
function GitV { return (Ejecutar 'git' (@('-c', 'core.quotepath=off', '-C', $Vault) + $args)) }
function GitVSilencio { return (Ejecutar 'git' (@('-c', 'core.quotepath=off', '-C', $Vault) + $args) -Silencio) }
function TieneHerramienta($nombre) { return [bool](Get-Command $nombre -ErrorAction SilentlyContinue) }

$comandoTarea = "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$ScriptSync`" -Vault `"$Vault`" -Registro `"$Registro`""
$argumentosTarea = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$ScriptSync`" -Vault `"$Vault`" -Registro `"$Registro`""

# ---------------------------------------------------------------- Simulacion
if ($Simular) {
    Say '[SIMULACI\u00d3N] No se usa la red, no se crea nada y no se pregunta. Estas son las acciones, en orden:'
    $hayGit = TieneHerramienta 'git'; $hayGh = TieneHerramienta 'gh'; $hayNode = TieneHerramienta 'node'
    Paso 1 'Comprobar herramientas'
    Say ("  git: {0}; gh: {1}; node: {2}. Con gh se comprueba la sesi\u00f3n (gh auth status)." -f $(if ($hayGit) { 'encontrado' } else { 'falta' }), $(if ($hayGh) { 'encontrado' } else { 'falta' }), $(if ($hayNode) { 'encontrado' } else { 'falta' }))
    Say ("  Vault: $Vault ({0}); debe no ser repositorio todav\u00eda o ser el de notas." -f $(if (Test-Path -LiteralPath (Join-Path $Vault '.git')) { 'ya tiene .git' } else { 'sin .git' }))
    Paso 2 'Crear el repositorio privado de notas'
    Say "  Pregunta S/N y ejecuta: gh repo create $RepoNotas --private"
    Say (T '  Si falta gh o la sesi\u00f3n, muestra los pasos a mano y https://github.com/new')
    Paso 3 'Inicializar el vault con la lista blanca'
    Say '  git init -b main (solo si no hay .git); git config core.autocrlf false (local)'
    Say ("  Copia {0} como .gitignore, {1} como .gitattributes y {2} como .github\workflows\panel.yml (pregunta S/N antes de sustituir uno distinto)" -f (Join-Path $Remoto 'gitignore-notas.txt'), (Join-Path $Remoto 'gitattributes-notas.txt'), (Join-Path $Remoto 'panel.yml'))
    Say "  git remote add origin https://github.com/$RepoNotas.git (solo si falta)"
    Paso 4 'Subir las notas'
    Say '  Muestra las carpetas que se subir\u00e1n y su tama\u00f1o, pregunta S/N, git add -A, commit y git push -u origin main (nunca --force)'
    Paso 5 'Activar GitHub Pages'
    Say "  gh api repos/$RepoHerramienta/pages con build_type=workflow; si no hay gh: Settings > Pages > Source: GitHub Actions"
    Say "  Direcci\u00f3n de la web: $UrlPages"
    Paso 6 'Lanzar el flujo panel'
    Say "  gh workflow run panel.yml -R $RepoNotas (si no hay gh: pesta\u00f1a Actions del repositorio de notas > panel > Run workflow)"
    Say '  Despu\u00e9s espera a que termine (gh run watch --exit-status) e indica si ha ido bien o mal y d\u00f3nde mirar.'
    Paso 7 'Crear la tarea programada SincronizarNotas'
    Say '  Pregunta S/N; cada 10 minutos y al iniciar sesi\u00f3n, oculta, una sola instancia (IgnoreNew); se crea o se actualiza:'
    Say "  $comandoTarea"
    Paso 8 'Instrucciones del token'
    Say "  Abre $UrlToken y explica: Solo el repositorio $NombreRepoNotas; Contents: Read and write; Metadata: Read."
    Say '  Despu\u00e9s se pega el token en la pantalla Conectar de la web, en cada dispositivo. El configurador no lo pide ni lo guarda.'
    Write-Host ''
    Say '[SIMULACI\u00d3N] Fin. No se ha cambiado nada.'
    exit 0
}

# ---------------------------------------------------------------- Real
# Paso 1
Paso 1 'Comprobar herramientas'
if (-not (TieneHerramienta 'git')) { Parar 'No se encuentra git. Instala Git para Windows y vuelve a ejecutar el configurador.' }
if (-not (TieneHerramienta 'node')) { Parar 'No se encuentra Node. Instala Node.js y vuelve a ejecutar el configurador.' }
$gh = $false
if ($SinGh) { Say '  gh no se usa (-SinGh): te dar{U+00e9} los pasos a mano.' }
elseif (TieneHerramienta 'gh') {
    if ((Ejecutar 'gh' @('auth', 'status') -Silencio) -eq 0) { $gh = $true; Say '  gh: con sesi\u00f3n iniciada.' }
    else { Say '  gh est\u00e1 instalado pero sin sesi\u00f3n. Ejecuta "gh auth login" para que el configurador haga los pasos solo; si no, te dar\u00e9 los pasos a mano.' }
} else { Say '  gh no est\u00e1 instalado: te dar\u00e9 los pasos a mano.' }
if (-not (Test-Path -LiteralPath $Vault)) { Parar "No existe la carpeta del vault ($Vault). Indica la ruta correcta con -Vault." }
if (Test-Path -LiteralPath (Join-Path $Vault '.git')) {
    $origen = (Salida 'git' @('-C', $Vault, 'config', '--get', 'remote.origin.url') | Select-Object -First 1)
    if ($origen -and ($origen -notmatch [regex]::Escape($RepoNotas))) { Parar "El vault ya es un repositorio con otro remoto ($origen). No se toca; revisa el vault a mano." }
    Say '  El vault ya es un repositorio: se reutiliza.'
}

# Paso 2
Paso 2 'Crear el repositorio privado de notas'
$existe = $false
if ($gh) { $existe = ((Ejecutar 'gh' @('repo', 'view', $RepoNotas) -Silencio) -eq 0) }
if ($existe) { Say "  $RepoNotas ya existe." }
elseif ($gh) {
    if (Pregunta "  \u00bfCrear el repositorio privado $RepoNotas en GitHub?") {
        if ((Ejecutar 'gh' @('repo', 'create', $RepoNotas, '--private')) -ne 0) { Parar "No se pudo crear el repositorio. Cr\u00e9alo a mano en https://github.com/new (privado, sin README) y vuelve a ejecutar." }
    } else { Parar 'Sin el repositorio no se puede seguir. Vuelve a ejecutar cuando quieras crearlo.' }
} else {
    Say "  Crea el repositorio a mano: abre https://github.com/new, nombre $NombreRepoNotas, Privado, sin README ni .gitignore. Luego vuelve a ejecutar el configurador."
    if (-not (Pregunta '  \u00bfYa lo has creado?')) { Parar 'Crea el repositorio y vuelve a ejecutar el configurador.' }
}

# Paso 3
Paso 3 'Inicializar el vault con la lista blanca'
if (-not (Test-Path -LiteralPath (Join-Path $Vault '.git'))) {
    if ((GitV init -b main) -ne 0) { Parar 'git init ha fallado. Inicializa el vault a mano (git init -b main) y vuelve a ejecutar.' }
}
GitVSilencio config core.autocrlf false | Out-Null
function CopiarPlantilla($origen, $destino) {
    $dir = Split-Path -Parent $destino
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
    if (-not (Test-Path -LiteralPath $destino)) { Copy-Item -LiteralPath $origen -Destination $destino; Say "  Creado: $destino"; return }
    $a = [IO.File]::ReadAllBytes($origen); $b = [IO.File]::ReadAllBytes($destino)
    if ([Convert]::ToBase64String($a) -eq [Convert]::ToBase64String($b)) { Say "  Ya estaba al d\u00eda: $destino"; return }
    if (Pregunta "  $destino es distinto de la plantilla. \u00bfSustituirlo?") { Copy-Item -LiteralPath $origen -Destination $destino -Force; Say "  Actualizado: $destino" }
    else { Say "  Se deja como estaba: $destino" }
}
CopiarPlantilla (Join-Path $Remoto 'gitignore-notas.txt') (Join-Path $Vault '.gitignore')
CopiarPlantilla (Join-Path $Remoto 'gitattributes-notas.txt') (Join-Path $Vault '.gitattributes')
CopiarPlantilla (Join-Path $Remoto 'panel.yml') (Join-Path $Vault '.github\workflows\panel.yml')
if ((GitVSilencio remote get-url origin) -ne 0) {
    if ((GitV remote add origin "https://github.com/$RepoNotas.git") -ne 0) { Parar 'No se pudo configurar el remoto origin del vault.' }
    Say "  Remoto origin: https://github.com/$RepoNotas.git"
} else { Say '  El remoto origin ya estaba configurado.' }

# Paso 4
Paso 4 'Subir las notas'
$previstos = @(Salida 'git' @('-c', 'core.quotepath=off', '-C', $Vault, 'add', '-A', '--dry-run') | ForEach-Object { ($_ -replace "^(add|remove) '", '') -replace "'$", '' })
$yaRastreados = @(Salida 'git' @('-c', 'core.quotepath=off', '-C', $Vault, 'ls-files'))
$archivos = @($previstos + $yaRastreados | Where-Object { $_ } | Sort-Object -Unique)
# Guarda: raw\, .obsidian\ y graphify-out\ nunca se suben, ya esten rastreados o por anadir.
$prohibidos = @($archivos | Where-Object { $_ -match '^(raw|\.obsidian|graphify-out)/' })
if ($prohibidos.Count -gt 0) {
    $carpetas = (($prohibidos | ForEach-Object { ($_ -split '/')[0] } | Sort-Object -Unique) -join '/, ') + '/'
    Parar ((T "Se iban a subir {0} archivos de {1} (no deben subirse). No se ha subido nada. Qu{U+00ed}talos del repositorio con: git -C `"{2}`" rm -r --cached --ignore-unmatch raw .obsidian graphify-out; y vuelve a ejecutar aceptando la lista blanca (.gitignore) de la plantilla cuando se pregunte.") -f $prohibidos.Count, $carpetas, $Vault)
}
$porCarpeta = @{}
$bytesTotal = 0
foreach ($rel in $archivos) {
    $ruta = Join-Path $Vault ($rel -replace '/', '\')
    if (-not (Test-Path -LiteralPath $ruta -PathType Leaf)) { continue }
    $len = (Get-Item -LiteralPath $ruta -Force).Length
    $top = if ($rel.Contains('/')) { $rel.Substring(0, $rel.IndexOf('/')) + '/' } else { '(ra\u00edz)' }
    if (-not $porCarpeta.ContainsKey($top)) { $porCarpeta[$top] = @(0, 0) }
    $porCarpeta[$top][0] += 1; $porCarpeta[$top][1] += $len; $bytesTotal += $len
}
Say '  Se subir\u00e1n estas carpetas:'
foreach ($k in ($porCarpeta.Keys | Sort-Object)) { Say ("    {0}  {1} archivos, {2:N1} MB" -f $k, $porCarpeta[$k][0], ($porCarpeta[$k][1] / 1MB)) }
Say ((T "  Total: {0} archivos, {1:N1} MB. Comprobado: raw/, .obsidian/ y graphify-out/ no est{U+00e1}n entre ellos.") -f $archivos.Count, ($bytesTotal / 1MB))
if (Pregunta '  \u00bfSubir ahora al repositorio privado?') {
    if ((GitV add -A) -ne 0) { Parar 'git add ha fallado; no se ha subido nada.' }
    if ((GitVSilencio diff --cached --quiet) -ne 0) {
        if ((GitV commit -m (T 'Primer env\u00edo de las notas desde el configurador')) -ne 0) { Parar 'No se pudo crear el commit (revisa user.name y user.email de git); no se ha subido nada.' }
    }
    $rama = (Salida 'git' @('-C', $Vault, 'branch', '--show-current') | Select-Object -First 1)
    if ($rama -ne 'main') { Parar ((T "El vault est{U+00e1} en la rama '{0}', no en main; el flujo panel y Pages usan main. No se ha subido nada. Ejecuta: git -C `"{1}`" branch -M main y vuelve a ejecutar.") -f $rama, $Vault) }
    if ((GitV push -u origin main) -ne 0) { Parar 'No se pudo subir (sin conexi\u00f3n, sin permisos o el repositorio remoto tiene contenido distinto). No se ha forzado nada; revisa el mensaje de git y vuelve a ejecutar.' }
    Say '  Notas subidas.'
} else { Say '  No se sube nada por ahora. Vuelve a ejecutar cuando quieras.' }

# Paso 5
Paso 5 'Activar GitHub Pages'
$pagesUrl = "repos/$RepoHerramienta/pages"
if ($gh) {
    $tipo = (Salida 'gh' @('api', $pagesUrl, '--jq', '.build_type') | Select-Object -First 1)
    if ($tipo -eq 'workflow') { Say '  Pages ya usa GitHub Actions.' }
    elseif (Pregunta "  \u00bfActivar GitHub Pages en $RepoHerramienta con despliegue por Actions?") {
        $metodo = if ($tipo) { 'PUT' } else { 'POST' }
        if ((Ejecutar 'gh' @('api', '-X', $metodo, $pagesUrl, '-f', 'build_type=workflow') -Silencio) -eq 0) { Say '  Pages activado.' }
        else { Say "  No se pudo activar. Hazlo a mano: https://github.com/$RepoHerramienta/settings/pages > Source: GitHub Actions." }
    }
} else { Say "  Hazlo a mano: https://github.com/$RepoHerramienta/settings/pages > Source: GitHub Actions." }
Say "  Direcci\u00f3n de la web: $UrlPages"

# Paso 6
Paso 6 'Lanzar el flujo panel'
if ($gh) {
    if ((Ejecutar 'gh' @('workflow', 'run', 'panel.yml', '-R', $RepoNotas)) -eq 0) {
        Say '  Flujo lanzado. Espero a que termine (uno o dos minutos)...'
        Start-Sleep -Seconds 8
        $idRun = (Salida 'gh' @('run', 'list', '-R', $RepoNotas, '--workflow', 'panel.yml', '--limit', '1', '--json', 'databaseId', '--jq', '.[0].databaseId') | Select-Object -First 1)
        if (-not $idRun) { Say "  No encuentro la ejecuci{U+00f3}n. Mira su estado en https://github.com/$RepoNotas/actions" }
        elseif ((Ejecutar 'gh' @('run', 'watch', "$idRun", '-R', $RepoNotas, '--exit-status') -Silencio) -eq 0) { Say '  El flujo panel ha terminado bien.' }
        else { Say "  El flujo panel ha fallado o se ha interrumpido. Revisa el registro en https://github.com/$RepoNotas/actions/runs/$idRun" }
    }
    else { Say "  No se pudo lanzar. Hazlo a mano: pesta\u00f1a Actions de https://github.com/$RepoNotas > panel > Run workflow." }
} else { Say "  Hazlo a mano: pesta\u00f1a Actions de https://github.com/$RepoNotas > panel > Run workflow." }

# Paso 7
Paso 7 'Crear la tarea programada SincronizarNotas'
if (Pregunta '  \u00bfCrear (o actualizar) la tarea SincronizarNotas, cada 10 minutos y al iniciar sesi\u00f3n?') {
    try {
        $accion = New-ScheduledTaskAction -Execute 'powershell' -Argument $argumentosTarea
        $t1 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 10) -RepetitionDuration (New-TimeSpan -Days 3650)
        $t2 = New-ScheduledTaskTrigger -AtLogOn
        $ajustes = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -Hidden -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
        Register-ScheduledTask -TaskName 'SincronizarNotas' -Action $accion -Trigger @($t1, $t2) -Settings $ajustes -Description 'Sincroniza las notas del vault con GitHub (sin Obsidian).' -Force | Out-Null
        Say '  Tarea SincronizarNotas creada o actualizada.'
    } catch { Say ("  No se pudo crear la tarea ({0}). Comando que debe ejecutar: {1}" -f $_.Exception.Message, $comandoTarea) }
} else { Say '  No se crea la tarea. Sin ella, las notas no se sincronizan solas con GitHub.' }

# Paso 8
Paso 8 'Instrucciones del token'
Say "  Se abre $UrlToken. Rell\u00e9nalo as\u00ed:"
Say "    - Repository access: Solo el repositorio $NombreRepoNotas"
Say '    - Contents: Read and write'
Say '    - Metadata: Read'
Say '  Crea el token, c\u00f3pialo y p\u00e9galo en la pantalla Conectar de la web, en cada dispositivo. Queda guardado solo en ese navegador.'
Say '  El configurador no pide ni guarda el token.'
if (-not $SinNavegador) { try { Start-Process $UrlToken } catch { Say "  Abre la direcci\u00f3n a mano: $UrlToken" } }
Write-Host ''
Say "Listo. Web: $UrlPages"
exit 0
