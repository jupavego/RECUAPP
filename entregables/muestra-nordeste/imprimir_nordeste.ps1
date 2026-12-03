# Imprime a PDF la propuesta de cada municipio del Nordeste con Chrome (sin encabezados).
$d = $PSScriptRoot
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
Get-ChildItem "$d\municipios\*.html" | ForEach-Object {
  $pdf = "$d\municipios\RECUAPP-propuesta-$($_.BaseName).pdf"
  $url = 'file:///' + $_.FullName.Replace('\', '/')
  & $chrome --headless=new --disable-gpu --no-pdf-header-footer --virtual-time-budget=20000 "--print-to-pdf=$pdf" $url | Out-Null
  '{0}  {1:N1} MB' -f (Split-Path $pdf -Leaf), ((Get-Item $pdf).Length / 1MB)
}
