# Imprime a PDF la presentación general y la de cada municipio con Chrome (sin encabezados).
$d = $PSScriptRoot
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$trabajos = @(@{ html = "$d\muestra-municipios.html"; pdf = "$d\RECUAPP-convocatoria-municipios-antioquia.pdf" })
Get-ChildItem "$d\municipios\*.html" | ForEach-Object {
  $trabajos += @{ html = $_.FullName; pdf = "$d\municipios\RECUAPP-propuesta-$($_.BaseName).pdf" }
}
foreach ($t in $trabajos) {
  $url = 'file:///' + $t.html.Replace('\', '/')
  & $chrome --headless=new --disable-gpu --no-pdf-header-footer --virtual-time-budget=20000 "--print-to-pdf=$($t.pdf)" $url | Out-Null
  '{0}  {1:N1} MB' -f (Split-Path $t.pdf -Leaf), ((Get-Item $t.pdf).Length / 1MB)
}
