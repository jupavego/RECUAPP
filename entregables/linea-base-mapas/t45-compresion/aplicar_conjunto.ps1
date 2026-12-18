# T45 · Copia el conjunto limpio (conjunto-limpio.txt) de esta rama a otro árbol de trabajo (por ejemplo uno recién salido de main
# con T46 ya unida). No hace commit. Uso:  powershell -File aplicar_conjunto.ps1 -Destino C:\ruta\al\otro\arbol [-Simular]
# Rechaza cualquier ruta de teselas (GLB, tileset, edificios, anios, horneado, hlod), de versiones de datos o de _headers.
param([Parameter(Mandatory)][string]$Destino, [switch]$Simular)
$ErrorActionPreference = 'Stop'
$origen = (Resolve-Path "$PSScriptRoot/../../..").Path
$vetado = 'teselas/|\.glb$|tileset\.json|edificios\.json|anios\.json|horneado\.json|hlod\.json|versiones-datos|_headers|linea-base\.json'
foreach ($l in Get-Content "$PSScriptRoot/conjunto-limpio.txt" | Where-Object { $_ -match '^[AD] ' }) {
    $op, $ruta = $l.Substring(0, 1), $l.Substring(2).Trim()
    if ($ruta -match $vetado) { throw "Ruta vetada en el conjunto: $ruta" }
    $dst = Join-Path $Destino $ruta
    if ($op -eq 'D') { if (Test-Path $dst) { Write-Host "borrar $ruta"; if (-not $Simular) { Remove-Item $dst -Force } } ; continue }
    $src = Join-Path $origen $ruta
    if (-not (Test-Path $src)) { throw "No existe en el origen: $ruta" }
    if ((Get-Item $src).PSIsContainer) { continue }
    Write-Host "copiar $ruta"
    if (-not $Simular) { New-Item -ItemType Directory -Force (Split-Path $dst) | Out-Null; Copy-Item $src $dst -Force }
}
Write-Host 'Listo. Falta: node scripts/generar_versiones_datos.mjs (las huellas de datos) y revisar git status.'
