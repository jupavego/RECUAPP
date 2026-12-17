# Propone copias (CC) por municipio con correos oficiales de SECOP II (datos.gov.co): b6m4-qgqv (PAA) y 4ex9-j3n8 (contactos)
import json, re, csv, unicodedata, collections
R='insumos/santander/'
load=lambda p:json.load(open(R+p,encoding='utf-8'))
sub=json.load(open('entregables/muestra-santander/subregion.json',encoding='utf-8'))['municipios']
U=load('universo_alcaldias_68.json'); paa=load('secop/paa.json'); con=load('secop/contactos.json')
plano=lambda s:unicodedata.normalize('NFD',s or '').encode('ascii','ignore').decode().lower()
nit=lambda s:''.join(c for c in str(s) if c.isdigit())[:9]
codigo_nit={c['codigo_entidad']:nit(c.get('nit_entidad')) for c in con}
fuentes=collections.defaultdict(dict)   # correo -> {fuente: año}
for p in paa:
    e=(p.get('correo_contacto') or '').strip().lower()
    if e: fuentes[e]['PAA']=max(fuentes[e].get('PAA',''),p['anno'])
for c in con:
    for k in ('correo_electronico','correo_representante_legal'):
        e=(c.get(k) or '').strip().lower()
        if '@' in e: fuentes[e].setdefault('registro','')
extra=load('secop/web.json') if __import__('os').path.exists(R+'secop/web.json') else {}
NO=re.compile(r'concejo|personer|hospital|^ese|judicial|inspecc|comisar|contratac|compras|almacen|tesorer|hacienda|presupuesto|archivo|pqr|siau|nomina|control|juridic|sisben|vivienda|deporte|cultura|transito|umata|agro|ambient|victima|salud|biblioteca|enlace|prensa|comunica|sistemas|calidad|talento|recaudo|impuesto')
CLASES=[('Despacho',r'^(alcaldia|alcalde|alcaldesa|despacho|alcaldiamunicipal|secretariaprivada)'),
 ('Planeación',r'planeacion'),('Gobierno / Administrativa',r'gobierno|general|administrativa'),
 ('Educación / Social',r'educacion|social|secretariadesarrollo$'),('Atención',r'^(contactenos|contactanos|ventanillaunica)')]
def clase(local):
    for i,(n,rx) in enumerate(CLASES):
        if re.search(rx,local): return i,n
salida=[]
for m in sub:
    to=[x.lower() for x in m['para']]
    if m.get('excluir') or not to or m['municipio']=='Bucaramanga': continue
    dom={e.split('@')[1] for e in to if e.endswith('.gov.co')}
    u=[x for x in U if plano(x['ccb_nit_inst']) and (x['email'] or '').lower() in to]
    mio={nit(x['ccb_nit_inst']) for x in u}
    propios=set(fuentes)|set(extra.get(m['municipio'],{}))
    cands=[]
    for e in propios:
        if e in to or 'palneacion' in e or 'apoyo' in e or 'auxiliar' in e or '@' not in e or e.split('@')[1] not in dom: continue
        loc=e.split('@')[0]
        c=clase(loc)
        if not c or NO.search(loc): continue
        if not re.fullmatch(r'[\w.\-]+',loc): continue
        f=dict(fuentes.get(e,{})); 
        if e in extra.get(m['municipio'],{}): f['web']=extra[m['municipio']][e]
        reciente=f.get('PAA','')
        cands.append((c[0],-int(reciente or 0),len(loc),e,c[1],f))
    cands.sort()
    cc=[];vistas=collections.Counter()
    for c in cands:
        if vistas[c[0]]<1: cc.append(c);vistas[c[0]]+=1
    if any(c[0]<4 for c in cc): cc=[c for c in cc if c[0]<4]
    salida.append({'municipio':m['municipio'],'para':to[0],'cc':[c[3] for c in cc],'detalle':[(c[3],c[4],c[5]) for c in cc]})
json.dump(salida,open(R+'secop/cc.json','w',encoding='utf-8'),ensure_ascii=False,indent=1)
n=collections.Counter(len(s['cc']) for s in salida)
print(len(salida),'municipios · copias por municipio:',sorted(n.items()))
for s in salida: print(s['municipio'],'|',s['para'].split('@')[0],'|',','.join(c.split('@')[0] for c in s['cc']),'|',s['para'].split('@')[1].replace('-santander.gov.co','~'))
