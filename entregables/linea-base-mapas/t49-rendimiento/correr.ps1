# T49 · Una orden: compila (producción), mide por la cola de TRADINGBOT y da el informe. Código de salida 1 si algo empeoró.
#   npm run test:rendimiento                       (perfil completo, 3 corridas)
#   npm run test:rendimiento -- -Perfil rapido     (solo modo por defecto, escritorio y teléfono)
#   npm run test:rendimiento -- -SinCompilar       (reutiliza dist/t49)
#   npm run test:rendimiento -- -GuardarBase -Motivo "T50: teselas más finas, +0,3 MB y -20 % de CPU"
param([ValidateSet('completo', 'rapido')][string]$Perfil = 'completo', [int]$Corridas = 3, [switch]$SinCompilar,
      [switch]$GuardarBase, [string]$Motivo = '', [string]$Solo = '')
$ErrorActionPreference = 'Stop'
$raiz = (Resolve-Path "$PSScriptRoot/../../..").Path
$cola = 'C:/Users/jo/Desktop/JP/TRADINGBOT/v2/.venv/Scripts/python.exe'
$datos = 'C:/Users/jo/Desktop/JP/TRADINGBOT/v2/data'
# Python con playwright y psutil (el venv de T25 se crea con scripts/linea_base/README.md; se busca en este árbol y en los hermanos)
$py = @("$raiz/scripts/linea_base/.venv/Scripts/python.exe") + (Get-ChildItem "$raiz/../*/scripts/linea_base/.venv/Scripts/python.exe", "$raiz/.claude/worktrees/*/scripts/linea_base/.venv/Scripts/python.exe" -ErrorAction SilentlyContinue | ForEach-Object FullName) |
      Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $py) { throw 'No hay venv con playwright: python -m venv scripts/linea_base/.venv && scripts/linea_base/.venv/Scripts/python.exe -m pip install playwright==1.49.1 psutil' }
if ($GuardarBase -and -not $Motivo) { throw '-GuardarBase pide -Motivo "por qué la mejora es legítima"' }

if (-not $SinCompilar) {
    # node_modules: en un árbol de trabajo nuevo se enlaza al del repositorio principal
    if (-not (Test-Path "$raiz/node_modules")) {
        $principal = (git -C $raiz worktree list --porcelain | Select-Object -First 1).Substring(9)
        New-Item -ItemType Junction -Path "$raiz/node_modules" -Target "$principal/node_modules" | Out-Null
    }
    New-Item -ItemType Directory -Force "$raiz/dist" | Out-Null
    & $cola -m eim.operation.jobs --data-dir $datos submit --name recuapp-t49-compilar --cwd $raiz --min-ram-mb 2000 -- cmd /c "npm run build -- --output-path dist/t49 > dist/t49-build.log 2>&1"
    if ($LASTEXITCODE -ne 0) { throw "La compilación falló (ver dist/t49-build.log)" }
}
$orden = @('-I', 'entregables/linea-base-mapas/t49-rendimiento/medir_rendimiento.py', '--dist', 'dist/t49/browser', '--perfil', $Perfil, '--corridas', $Corridas)
if ($Solo) { $orden += @('--solo', $Solo) }
if ($GuardarBase) { $orden += @('--guardar-base', '--motivo', $Motivo) }
& $cola -m eim.operation.jobs --data-dir $datos submit --name recuapp-t49-rendimiento --cwd $raiz --min-ram-mb 2500 -- $py @orden
exit $LASTEXITCODE
