# Elige el puerto de DashBoardTelco para DashBoardTelco.cmd y escribe una linea "<puerto> <estado>":
#   abierto  DashBoardTelco ya responde en ese puerto: solo hay que abrir la pagina
#   libre    nadie escucha en ese puerto: se puede arrancar el servidor ahi
#   ocupado  otros programas tienen todos los puertos (puerto 0)
# Por defecto prueba 3000 y, si otro programa lo tiene (por ejemplo Localcast), 3050.
# -Puertos fija la lista (separada por comas); el .cmd pasa solo PORT cuando esta definido.
param([string]$Puertos = '3000,3050')
$lista = @($Puertos -split ',' | ForEach-Object { [int]$_.Trim() })
# Los puertos donde nadie escucha no se consultan: en Windows una conexion rechazada tarda un segundo.
$escuchando = @([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | ForEach-Object { $_.Port })
foreach ($p in $lista) {
    if ($escuchando -notcontains $p) { continue }
    try {
        $pagina = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 "http://127.0.0.1:$p/"
        if ($pagina.Content -match '<title>DashBoardTelco</title>') { "$p abierto"; exit 0 }
    } catch {}
}
foreach ($p in $lista) {
    if ($escuchando -notcontains $p) { "$p libre"; exit 0 }
}
'0 ocupado'
