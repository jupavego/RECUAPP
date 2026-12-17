import json,sys
f=json.load(open(sys.argv[1],encoding='utf-8'))
c=f['carga'];t0=c['inicio']
et=[(e['desde']-t0, e['desde']-t0+e['ms'], e['nombre']) for e in c['etapas'] if not e['nombre'].startswith('primer')]
print({k:round((c[k]-t0)/1000,1) for k in ('datos','primerCuadro','listo','completo')})
for e in sorted(c['etapas'],key=lambda e:-e['ms'])[:10]: print(round(e['ms']),e['nombre'])
for s,d in sorted(f['tareas_largas'],key=lambda x:x[0]):
    if d<150: continue
    rel=s-t0
    print(round(rel),round(d),[n for a,b,n in et if a-50<=rel<=b+50])
