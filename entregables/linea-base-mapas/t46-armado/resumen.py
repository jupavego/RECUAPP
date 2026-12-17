import json,sys,glob,statistics as st
sys.stdout.reconfigure(encoding='utf-8')
def fila(n):
    f=json.load(open(n,encoding='utf-8'));c=f['carga'];t=f['tareas_hasta_completo'];q=f['toque']
    return dict(n=n,primer=f['tiempos_s'].get('primerCuadro'),completo=f['tiempos_s'].get('completo'),reloj=f['reloj_completo_s'],cpu=f['cpu_vista_inicial']['TaskDuration'],
      masLarga=t['mas_larga_ms'],n200=t['n_mayores_200ms'],n1s=t['n_mayores_1s'],tbt=t['TBT_s'],acuse50=q['acuse_ms']['p50'],acuse90=q['acuse_ms']['p90'],acuseMax=q['acuse_ms']['max'],pag90=q['retraso_pagina_ms']['p90'],pagMax=q['retraso_pagina_ms']['max'],heap=f['heap_tras_gc_mb'],pico=f['pico_chromium_mb'],err=len(f['consola']))
for n in sys.argv[1:]:
    print(fila(n))
