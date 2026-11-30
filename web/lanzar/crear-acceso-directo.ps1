# Crea «DashBoardTelco» en el escritorio (y en el menú Inicio) apuntando a DashBoardTelco.cmd.
# Uso: clic derecho > «Ejecutar con PowerShell», o:
#   powershell -NoProfile -ExecutionPolicy Bypass -File crear-acceso-directo.ps1
# No pide permisos de administrador ni cambia nada fuera de esos dos accesos directos.
# Si el acceso directo ya existe, lo actualiza (apunta siempre a este lanzador).

$ErrorActionPreference = 'Stop'
$lanzador = Join-Path $PSScriptRoot 'DashBoardTelco.cmd'
if (-not (Test-Path $lanzador)) { throw "No se encuentra $lanzador" }

$shell = New-Object -ComObject WScript.Shell
$destinos = @(
  [Environment]::GetFolderPath('Desktop'),
  [Environment]::GetFolderPath('Programs')
)
foreach ($carpeta in $destinos) {
  $lnk = $shell.CreateShortcut((Join-Path $carpeta 'DashBoardTelco.lnk'))
  $lnk.TargetPath = $lanzador
  $lnk.WorkingDirectory = $PSScriptRoot
  $lnk.WindowStyle = 7   # ventana minimizada: el servidor queda en la barra de tareas
  $lnk.IconLocation = "$env:SystemRoot\System32\shell32.dll,13"
  $lnk.Description = 'Arranca DashBoardTelco y abre la pagina'
  $lnk.Save()
  Write-Host "Creado: $($lnk.FullName)"
}
