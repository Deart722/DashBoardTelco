# Sincroniza el vault con GitHub sin Obsidian (sin IA, solo git).
#  1. Guarda: si hay conflicto sin resolver o un rebase/merge en curso, escribe ERROR y sale sin tocar nada.
#  2. Escribe DashBoardTelco\raw-indice.json (lista ordenada de los archivos de raw\; solo se reescribe si cambia).
#  3. git add -A (el .gitignore de lista blanca del vault decide que se sube) y commit si hay cambios.
#  4. git pull --rebase (sin autostash). Si falla, git rebase --abort (solo el que empezo esta ejecucion), ERROR y no sube nada.
#  5. git push (un commit local sin subir se sube en la siguiente ejecucion).
# Nunca usa push --force ni modifica el contenido de raw\.
# Deja <Registro>\sync.log (lineas OK/ERROR) y <Registro>\estado.json ({fecha, resultado, mensaje}); nunca nombres ni contenido de notas.
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -File sincronizar-notas.ps1
# Parametros opcionales (solo para pruebas; por defecto sincroniza C:\Vault real):
#   -Vault <ruta>  -Registro <ruta>
# Este archivo es solo ASCII: los textos con tildes usan \uXXXX y los convierte T (Windows PowerShell 5.1 lee mal UTF-8 sin BOM).
param(
    [string]$Vault = 'C:\Vault',
    [string]$Registro = 'C:\Proyectos\DashBoardTelco\web\.sync'
)
$ErrorActionPreference = 'Stop'
$Vault = $Vault.TrimEnd('\')
$Registro = $Registro.TrimEnd('\')
$Log = Join-Path $Registro 'sync.log'
$Estado = Join-Path $Registro 'estado.json'
$Utf8 = New-Object Text.UTF8Encoding($false)

New-Item -ItemType Directory -Force -Path $Registro | Out-Null
function T($s) { [regex]::Replace($s, '\\u([0-9a-fA-F]{4})|\{U\+([0-9a-fA-F]{4})\}', { param($m) $h = $m.Groups[1].Value; if (-not $h) { $h = $m.Groups[2].Value }; [string][char][Convert]::ToInt32($h, 16) }) }
function Log($m) { Add-Content -Path $Log -Value ("{0}  {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) -Encoding UTF8 }
function Fin($resultado, $mensaje, $codigo) {
    $mensaje = T $mensaje
    Log "$resultado $mensaje"
    $json = [ordered]@{ fecha = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'); resultado = $resultado; mensaje = $mensaje } | ConvertTo-Json -Compress
    [IO.File]::WriteAllText($Estado, $json, $Utf8)
    exit $codigo
}
# Ejecuta git en el vault; devuelve solo el codigo de salida (la salida de git puede nombrar notas y no se guarda).
function G {
    $previo = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { & git -C $Vault @args 2>&1 | Out-Null; return $LASTEXITCODE } finally { $ErrorActionPreference = $previo }
}
function GSalida {
    $previo = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { return (& git -C $Vault @args 2>$null) } finally { $ErrorActionPreference = $previo }
}

try {
    if (-not (Test-Path -LiteralPath (Join-Path $Vault '.git'))) {
        Fin 'ERROR' 'El vault no es un repositorio git; ejecuta el configurador.' 1
    }

    # 1. Guarda: si hay un conflicto o un rebase/merge a medias (de una ejecucion anterior o hecho a mano), no se toca nada
    $gitDir = Join-Path $Vault '.git'
    if ((Test-Path -LiteralPath (Join-Path $gitDir 'rebase-merge')) -or (Test-Path -LiteralPath (Join-Path $gitDir 'rebase-apply')) -or
        (Test-Path -LiteralPath (Join-Path $gitDir 'MERGE_HEAD')) -or (@(GSalida diff --name-only --diff-filter=U).Count -gt 0)) {
        Fin 'ERROR' 'Hay un conflicto sin resolver en el vault; resu\u00e9lvelo en Obsidian o con git y la sincronizaci\u00f3n seguir\u00e1 sola.' 1
    }

    # 1b. Autorreparacion: un apagado o una suspension a mitad de git puede dejar vacias (o con ceros) referencias que git
    # vuelve a crear solo: ORIG_HEAD, FETCH_HEAD y las copias locales de ramas de GitHub (refs\remotes\). Con ellas rotas,
    # cada pull falla. Se borran solo esas; nunca las ramas propias (refs\heads\) ni HEAD.
    $reparadas = 0
    $candidatas = @()
    foreach ($n in @('ORIG_HEAD', 'FETCH_HEAD')) { $p = Join-Path $gitDir $n; if (Test-Path -LiteralPath $p) { $candidatas += (Get-Item -LiteralPath $p -Force) } }
    $remotas = Join-Path $gitDir 'refs\remotes'
    if (Test-Path -LiteralPath $remotas) { $candidatas += @(Get-ChildItem -LiteralPath $remotas -Recurse -File -Force) }
    foreach ($c in $candidatas) {
        $texto = ([IO.File]::ReadAllText($c.FullName)).Trim([char]0, ' ', "`t", "`r", "`n")
        $primera = ($texto -split "`n")[0]
        $valida = ($primera -match '^[0-9a-f]{40}([0-9a-f]{24})?(\s|$)' -and $primera -notmatch '^0{40}') -or ($primera -match '^ref: refs/')
        if (-not $valida) { Remove-Item -LiteralPath $c.FullName -Force; $reparadas++ }
    }
    if ($reparadas -gt 0) { Log ("AVISO Reparadas {0} referencias de git da{1}adas (se vuelven a bajar de GitHub)." -f $reparadas, (T 'ñ')) }

    # 2. Indice de raw\ para la web remota (sin raw\assets\ ni LEEME)
    $rawDir = Join-Path $Vault 'raw'
    $rutas = New-Object System.Collections.Generic.List[string]
    if (Test-Path -LiteralPath $rawDir) {
        $base = $Vault.Length + 1
        foreach ($f in (Get-ChildItem -LiteralPath $rawDir -Recurse -File -Force)) {
            $rel = $f.FullName.Substring($base).Replace('\', '/')
            if ($rel.StartsWith('raw/assets/', [StringComparison]::OrdinalIgnoreCase)) { continue }
            if ($f.Name -match '^LEEME') { continue }
            $rutas.Add($rel)
        }
    }
    $lista = $rutas.ToArray()
    [Array]::Sort($lista, [StringComparer]::Ordinal)
    if ($lista.Count -eq 0) { $nuevo = "[]`n" }
    else {
        $items = $lista | ForEach-Object { '  "' + $_.Replace('\', '\\').Replace('"', '\"') + '"' }
        $nuevo = "[`n" + ($items -join ",`n") + "`n]`n"
    }
    $destinoIndice = Join-Path $Vault 'DashBoardTelco\raw-indice.json'
    $actual = $null
    if (Test-Path -LiteralPath $destinoIndice) { $actual = [IO.File]::ReadAllText($destinoIndice, $Utf8) }
    if ($actual -ne $nuevo) {
        New-Item -ItemType Directory -Force -Path (Split-Path $destinoIndice) | Out-Null
        [IO.File]::WriteAllText($destinoIndice, $nuevo, $Utf8)
    }

    # 3. Subir lo local
    if ((G add -A) -ne 0) { Fin 'ERROR' 'No se pudo preparar los cambios con git add; no se ha subido nada.' 1 }
    $cambios = @(GSalida status --porcelain)
    if ($cambios.Count -gt 0) {
        $msg = (T 'pc: sincronizaci\u00f3n ') + (Get-Date -Format 'yyyy-MM-dd HH:mm')
        if ((G commit -m $msg) -ne 0) { Fin 'ERROR' 'No se pudo crear el commit (revisa la identidad de git); no se ha subido nada.' 1 }
    }

    # 4. Bajar lo de GitHub (sin autostash: lo local ya esta confirmado). Si falla, se aborta el rebase que ha empezado esta ejecucion y no se sube nada.
    if ((G pull --rebase) -ne 0) {
        $enRebase = (Test-Path -LiteralPath (Join-Path $gitDir 'rebase-merge')) -or (Test-Path -LiteralPath (Join-Path $gitDir 'rebase-apply'))
        if ($enRebase) {
            G rebase --abort | Out-Null
            Fin 'ERROR' 'Conflicto al sincronizar con GitHub; no se ha subido nada. Abre el vault en Obsidian o git y resu{U+00e9}lvelo.' 1
        }
        Fin 'ERROR' 'No se pudo bajar de GitHub (sin conexi{U+00f3}n, sin permisos o repositorio sin configurar); no se ha subido nada. Se reintentar{U+00e1} en la pr{U+00f3}xima ejecuci{U+00f3}n.' 1
    }

    # 5. Subir
    if ((G push) -ne 0) {
        Fin 'ERROR' 'No se pudo subir a GitHub (sin conexi\u00f3n o sin permisos). Se reintentar\u00e1 en la pr\u00f3xima ejecuci\u00f3n.' 1
    }
    Fin 'OK' 'Notas sincronizadas con GitHub.' 0
} catch {
    Fin 'ERROR' 'Fallo inesperado al sincronizar; no se ha subido nada.' 1
}
