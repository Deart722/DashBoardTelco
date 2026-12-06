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

# conhost --headless: la tarea se ejecuta sin abrir (ni hacer parpadear) una ventana de consola.
$comandoTarea = "conhost.exe --headless powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$ScriptSync`" -Vault `"$Vault`" -Registro `"$Registro`""
$argumentosTarea = "--headless powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$ScriptSync`" -Vault `"$Vault`" -Registro `"$Registro`""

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
    Say '  Muestra las carpetas que se subir\u00e1n y su tama\u00f1o; si raw, .obsidian o graphify-out aparecen en el historial (git log --all -- raw .obsidian graphify-out), se detiene con ERROR antes de subir'
    Say '  Pregunta S/N; comprueba la rama (git branch --show-current: debe ser main; HEAD suelto da un mensaje claro), git add -A, commit y git push -u origin main (nunca --force)'
    Paso 5 'Activar GitHub Pages'
    Say "  gh api repos/$RepoHerramienta/pages con build_type=workflow; si no hay gh: Settings > Pages > Source: GitHub Actions"
    Say "  Direcci\u00f3n de la web: $UrlPages"
    Paso 6 'Lanzar el flujo panel'
    Say "  gh workflow run panel.yml -R $RepoNotas (si no hay gh: pesta\u00f1a Actions del repositorio de notas > panel > Run workflow)"
    Say '  Antes anota el id de la ejecuci\u00f3n m\u00e1s reciente; despu\u00e9s espera hasta 60 s a una ejecuci\u00f3n nueva y la sigue (gh run watch --exit-status), e indica si ha ido bien o mal y d\u00f3nde mirar.'
    Say "  Recomendado: fijar la versi\u00f3n de la herramienta que ejecuta el flujo: gh variable set DBT_HERRAMIENTA_REF -R $RepoNotas --body <sha> (sin ella usa main)."
    Say '  Se imprime el sha del HEAD actual si hay gh; si no, los pasos a mano (Settings > Secrets and variables > Actions > Variables).'
    Paso 7 'Crear la tarea programada SincronizarNotas'
    Say '  Pregunta S/N; cada 10 minutos y al iniciar sesi\u00f3n, oculta, una sola instancia (IgnoreNew); se crea o se actualiza y se comprueba que MultipleInstances sea IgnoreNew (si no, se corrige):'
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
# Guarda: si raw\, .obsidian\ o graphify-out\ existen en commits anteriores, subir main los publicaria con el historial.
if (Test-Path -LiteralPath (Join-Path $Vault '.git')) {
    $enHistorial = @(Salida 'git' @('-C', $Vault, 'log', '--all', '--oneline', '--', 'raw', '.obsidian', 'graphify-out') | Where-Object { $_ })
    if ($enHistorial.Count -gt 0) {
        Parar ((T "Las carpetas raw, .obsidian o graphify-out aparecen en el historial de git del vault ({0} commits anteriores). Subir main las publicar{U+00ed}a en GitHub aunque ya no est{U+00e9}n en el {U+00e1}rbol actual. No se ha subido nada. No las subas: crea un historial limpio (por ejemplo, un repositorio nuevo solo con las carpetas permitidas) o reescribe el historial a mano, y vuelve a ejecutar.") -f $enHistorial.Count)
    }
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
    # La rama se comprueba antes de crear ningun commit. Sin commits todavia, --show-current da la rama inicial.
    $rama = (Salida 'git' @('-C', $Vault, 'branch', '--show-current') | Select-Object -First 1)
    if (-not $rama) { Parar ((T "El vault est{U+00e1} en HEAD suelto (sin rama). No se ha creado ning{U+00fa}n commit ni se ha subido nada. Ejecuta: git -C `"{0}`" switch -c main (o git -C `"{0}`" switch main) y vuelve a ejecutar.") -f $Vault) }
    if ($rama -ne 'main') { Parar ((T "El vault est{U+00e1} en la rama '{0}', no en main; el flujo panel y Pages usan main. No se ha creado ning{U+00fa}n commit ni se ha subido nada. Ejecuta: git -C `"{1}`" branch -M main y vuelve a ejecutar.") -f $rama, $Vault) }
    if ((GitV add -A) -ne 0) { Parar 'git add ha fallado; no se ha subido nada.' }
    if ((GitVSilencio diff --cached --quiet) -ne 0) {
        if ((GitV commit -m (T 'Primer env\u00edo de las notas desde el configurador')) -ne 0) { Parar 'No se pudo crear el commit (revisa user.name y user.email de git); no se ha subido nada.' }
    }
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
# Id de la ejecucion mas reciente del flujo panel; vacio o "null" significa que no hay ninguna.
function IdUltimoPanel {
    $v = (Salida 'gh' @('run', 'list', '-R', $RepoNotas, '--workflow', 'panel.yml', '--limit', '1', '--json', 'databaseId', '--jq', '.[0].databaseId // empty') | Select-Object -First 1)
    if ($null -eq $v) { return '' }
    $v = "$v".Trim()
    if ($v -eq '' -or $v -eq 'null') { return '' }
    return $v
}
function EsMasNuevo([string]$nuevo, [string]$previo) {
    if ($nuevo -eq '') { return $false }
    if ($previo -eq '') { return $true }
    $a = [long]0; $b = [long]0
    if ([long]::TryParse($nuevo, [ref]$a) -and [long]::TryParse($previo, [ref]$b)) { return ($a -gt $b) }
    return ($nuevo -ne $previo)
}
if ($gh) {
    $idPrevio = IdUltimoPanel
    if ((Ejecutar 'gh' @('workflow', 'run', 'panel.yml', '-R', $RepoNotas)) -eq 0) {
        Say '  Flujo lanzado. Espero a que aparezca la ejecuci\u00f3n y a que termine (uno o dos minutos)...'
        $idRun = ''
        for ($i = 0; $i -lt 12; $i++) {
            Start-Sleep -Seconds 5
            $c = IdUltimoPanel
            if (EsMasNuevo $c $idPrevio) { $idRun = $c; break }
        }
        if (-not $idRun) { Say "  No encuentro la ejecuci{U+00f3}n. Mira su estado en https://github.com/$RepoNotas/actions" }
        elseif ((Ejecutar 'gh' @('run', 'watch', "$idRun", '-R', $RepoNotas, '--exit-status') -Silencio) -eq 0) { Say '  El flujo panel ha terminado bien.' }
        else { Say "  El flujo panel ha fallado o se ha interrumpido. Revisa el registro en https://github.com/$RepoNotas/actions/runs/$idRun" }
    }
    else { Say "  No se pudo lanzar. Hazlo a mano: pesta\u00f1a Actions de https://github.com/$RepoNotas > panel > Run workflow." }
} else { Say "  Hazlo a mano: pesta\u00f1a Actions de https://github.com/$RepoNotas > panel > Run workflow." }
# Recomendacion: fijar la version de la herramienta (el flujo tiene permiso de escritura sobre las notas).
Say '  Recomendado: fijar la versi\u00f3n de DashBoardTelco que ejecuta el flujo (sin fijar usa main, y todo lo que llegue a main se ejecutar\u00eda con permiso de escritura sobre tus notas).'
$shaHead = ''
if ($gh) { $shaHead = (Salida 'git' @('-C', $RepoLocal, 'rev-parse', 'HEAD') | Select-Object -First 1) }
if ($gh -and $shaHead) {
    Say "  El commit actual de la herramienta es $shaHead. Rev\u00edsalo y, si est\u00e1 en GitHub, f\u00edjalo con:"
    Say "    gh variable set DBT_HERRAMIENTA_REF -R $RepoNotas --body $shaHead"
} elseif ($gh) {
    Say "    gh variable set DBT_HERRAMIENTA_REF -R $RepoNotas --body <sha>"
} else {
    Say "  A mano: https://github.com/$RepoNotas/settings/variables/actions > New repository variable, nombre DBT_HERRAMIENTA_REF, valor = sha del commit revisado de $RepoHerramienta (git rev-parse HEAD)."
}
Say '  Si lo fijas, actualiza la variable cuando cambie construir-panel.js. Sin ella el flujo usa main.'

# Paso 7
Paso 7 'Crear la tarea programada SincronizarNotas'
if (Pregunta '  \u00bfCrear (o actualizar) la tarea SincronizarNotas, cada 10 minutos y al iniciar sesi\u00f3n?') {
    try {
        $accion = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument $argumentosTarea
        $t1 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 10) -RepetitionDuration (New-TimeSpan -Days 3650)
        $t2 = New-ScheduledTaskTrigger -AtLogOn
        $ajustes = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -Hidden -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
        Register-ScheduledTask -TaskName 'SincronizarNotas' -Action $accion -Trigger @($t1, $t2) -Settings $ajustes -Description 'Sincroniza las notas del vault con GitHub (sin Obsidian).' -Force | Out-Null
        Say '  Tarea SincronizarNotas creada o actualizada.'
        # Comprobar que no se lanzan instancias en paralelo; si no es IgnoreNew, se corrige.
        $tarea = Get-ScheduledTask -TaskName 'SincronizarNotas'
        if ("$($tarea.Settings.MultipleInstances)" -ne 'IgnoreNew') {
            $tarea.Settings.MultipleInstances = 'IgnoreNew'
            Set-ScheduledTask -InputObject $tarea | Out-Null
            $tarea = Get-ScheduledTask -TaskName 'SincronizarNotas'
        }
        if ("$($tarea.Settings.MultipleInstances)" -eq 'IgnoreNew') { Say '  Comprobado: una sola instancia a la vez (IgnoreNew).' }
        else { Say '  Aviso: no he podido confirmar IgnoreNew. Rev{U+00ed}salo en el Programador de tareas (Configuraci{U+00f3}n > Si la tarea ya se est{U+00e1} ejecutando: No iniciar una instancia nueva).' }
    } catch {
        # Sin permisos de administrador Register-ScheduledTask puede dar "Acceso denegado" (por el disparador al iniciar sesion).
        # Plan B: schtasks crea la tarea del usuario cada 10 minutos (sin el disparador al iniciar sesion; por defecto no lanza instancias en paralelo).
        $motivo = $_.Exception.Message
        if (Get-ScheduledTask -TaskName 'SincronizarNotas' -ErrorAction SilentlyContinue) {
            Say ("  La tarea existe, pero no se pudo ajustar del todo ({0})." -f $motivo)
        } else {
            Say ("  Register-ScheduledTask fall{U+00f3} ({0}). Pruebo con schtasks, cada 10 minutos..." -f $motivo)
            # Windows PowerShell 5.1 no escapa las comillas de un argumento al pasarlo a un programa; PowerShell 7 si.
            $tr = $comandoTarea
            if ($PSVersionTable.PSVersion.Major -lt 7) { $tr = $comandoTarea -replace '"', '\"' }
            $codigo = Ejecutar 'schtasks' @('/create', '/tn', 'SincronizarNotas', '/sc', 'minute', '/mo', '10', '/f', '/tr', $tr)
            if ($codigo -eq 0) { Say '  Tarea creada con schtasks: cada 10 minutos (no se ejecuta al iniciar sesi{U+00f3}n; para eso, repite el configurador como administrador).' }
            else { Say ("  No se pudo crear la tarea. Comando que debe ejecutar: {0}" -f $comandoTarea) }
        }
    }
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
