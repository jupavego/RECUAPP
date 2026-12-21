# Abre el tablero de la campaña por http://localhost:4250 (el 3D de Google no funciona desde file:///).
# Si el servidor del tablero no está corriendo, lo arranca oculto y espera a que responda.
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$url = 'http://localhost:4250/tablero.html'
function Escucha { try { $c = New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1', 4250); $c.Close(); $true } catch { $false } }
if (-not (Escucha)) {
    Start-Process -FilePath 'python' -ArgumentList '-m', 'http.server', '4250', '--bind', '127.0.0.1', '--directory', "`"$aqui`"" -WindowStyle Hidden
    for ($i = 0; $i -lt 30 -and -not (Escucha); $i++) { Start-Sleep -Milliseconds 200 }
}
Start-Process $url
