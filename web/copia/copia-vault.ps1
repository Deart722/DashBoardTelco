# Copia local del vault (robocopy, sin IA, sin red).
#  - Copia diaria rotatoria (14) en <Copias>\AAAA-MM-DD\: todo el vault SIN raw\.
#  - raw\ (solo lectura) se refleja en <Copias>\raw-espejo\ con robocopy /E (sin /PURGE ni /MIR):
#    anade lo nuevo y nunca borra.
#  - Registra en copia.log y deja <Copias>\estado.json ({fecha, resultado, mensaje}).
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -File copia-vault.ps1
# Parametros opcionales (solo para pruebas; por defecto copia C:\Vault real):
#   -Origen <ruta>  -Copias <ruta>  -Conservar <n>  -HolguraGB <n>
# Las copias van a C:\Proyectos\DashBoardTelco\web\.copias (junto al codigo, fuera del vault); el vault es solo el origen.
param(
    [string]$Origen = 'C:\Vault',
    [string]$Copias = 'C:\Proyectos\DashBoardTelco\web\.copias',
    [int]$Conservar = 14,
    [double]$HolguraGB = 10
)
$ErrorActionPreference = 'Stop'
$Origen = $Origen.TrimEnd('\')
$Copias   = $Copias.TrimEnd('\')
$Log      = Join-Path $Copias 'copia.log'
$Estado   = Join-Path $Copias 'estado.json'
$Hoy      = Get-Date -Format 'yyyy-MM-dd'
$Destino  = Join-Path $Copias $Hoy
$RawOrg   = Join-Path $Origen 'raw'
$RawEsp   = Join-Path $Copias 'raw-espejo'

New-Item -ItemType Directory -Force -Path $Copias | Out-Null
function Log($m) { Add-Content -Path $Log -Value ("{0}  {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) -Encoding UTF8 }
function Fin($resultado, $mensaje, $codigo) {
    Log "$resultado $mensaje"
    $json = [ordered]@{ fecha = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'); resultado = $resultado; mensaje = $mensaje } | ConvertTo-Json -Compress
    [IO.File]::WriteAllText($Estado, $json, (New-Object Text.UTF8Encoding($false)))
    if ($codigo -ne 0) { Write-Error "$resultado $mensaje" -ErrorAction Continue }
    exit $codigo
}

try {
    # Tamano sin raw\ (excluye tambien .copias, node_modules, .git, graphify-out\cache) y tamano de raw\.
    $rx = [regex]::Escape($Origen)
    $excl = "^$rx\\raw(\\|$)|\\\.copias(\\|$)|\\node_modules(\\|$)|\\\.git(\\|$)|\\graphify-out\\cache(\\|$)"
    $bytes = (Get-ChildItem $Origen -Recurse -File -Force -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -notmatch $excl } | Measure-Object Length -Sum).Sum
    $bytesRaw = 0
    if (Test-Path $RawOrg) {
        $bytesRaw = (Get-ChildItem $RawOrg -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
    }
    $bytes = [double]$bytes; $bytesRaw = [double]$bytesRaw

    # Guarda de espacio: (Conservar+1) copias sin raw + raw (una vez) + holgura.
    $unidad = New-Object IO.DriveInfo ([IO.Path]::GetPathRoot((Resolve-Path $Copias).Path))
    $libre = [double]$unidad.AvailableFreeSpace
    $necesario = ($Conservar + 1) * $bytes + $bytesRaw + $HolguraGB * 1GB
    if ($libre -lt $necesario) {
        Fin 'ABORTADO' ("vault sin raw {0:N0} MB + raw {1:N0} MB; {2} copias + raw + {3} GB de holgura necesitan {4:N1} GB, libres {5:N1} GB." -f ($bytes/1MB), ($bytesRaw/1MB), ($Conservar+1), $HolguraGB, ($necesario/1GB), ($libre/1GB)) 2
    }

    # Copia diaria sin raw\. /E incluye vacias; /XD excluye carpetas (ruta completa o nombre).
    $xd = @($RawOrg, $Copias, (Join-Path $Origen '.git'), (Join-Path $Origen 'graphify-out\cache'), 'node_modules', '.git')
    robocopy $Origen $Destino /E /R:2 /W:2 /NFL /NDL /NJH /NJS /NP /XD @xd | Out-Null
    $rc = $LASTEXITCODE
    if ($rc -gt 7) { Fin 'ERROR' "robocopy (copia diaria) codigo $rc -> $Hoy" $rc }

    # Espejo de raw\: solo anade/actualiza; sin /PURGE ni /MIR.
    $rcRaw = 0
    if (Test-Path $RawOrg) {
        robocopy $RawOrg $RawEsp /E /R:2 /W:2 /NFL /NDL /NJH /NJS /NP | Out-Null
        $rcRaw = $LASTEXITCODE
        if ($rcRaw -gt 7) { Fin 'ERROR' "robocopy (raw-espejo) codigo $rcRaw" $rcRaw }
    }

    # Retencion: solo carpetas AAAA-MM-DD; se conservan las mas recientes.
    $viejas = Get-ChildItem $Copias -Directory -Force |
        Where-Object { $_.Name -match '^\d{4}-\d{2}-\d{2}$' } |
        Sort-Object Name -Descending | Select-Object -Skip $Conservar
    foreach ($d in $viejas) {
        Remove-Item -LiteralPath $d.FullName -Recurse -Force
        Log "Borrada copia antigua $($d.Name)"
    }

    Fin 'OK' ("copia {0} ({1:N1} MB sin raw; robocopy {2}) + raw-espejo ({3:N1} MB; robocopy {4})" -f $Hoy, ($bytes/1MB), $rc, ($bytesRaw/1MB), $rcRaw) 0
} catch {
    Fin 'ERROR' $_.Exception.Message 1
}
