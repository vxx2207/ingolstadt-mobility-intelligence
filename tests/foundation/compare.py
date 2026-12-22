"""Offline acceptance checks. Usage: python compare.py BEFORE AFTER NEW_OUTPUT."""
import csv
import json
import statistics
import sys
from pathlib import Path

from PIL import Image, ImageChops

if not __debug__:
 raise RuntimeError("Run without -O")
before,after,out=map(Path,sys.argv[1:4])
out.mkdir(parents=True,exist_ok=False)
def data(root,key):
 return json.loads((root/'messwerte'/(key+'.json')).read_bytes())
def write(name,obj):
 (out/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def table(name,rows):
 with (out/name).open('w',encoding='utf-8-sig',newline='') as f:
  csv.writer(f,delimiter=';').writerows(rows)
checks=[]
def check(key,actual,expected):
 checks.append(dict(check=key,actual=actual,expected=expected,ok=actual==expected))
def matrix(root):return {(x['w'],x['id']):x for x in data(root,'ansichten')}
old,new=matrix(before),matrix(after)
ctx=data(after,'rahmen')
check('six dimensions',ctx['dims'],data(before,'rahmen')['dims'])
check('reference commit',data(before,'rahmen')['sha'],json.loads(Path(__file__).with_name('reference.json').read_bytes())['commit'])
check('cold samples',len(data(after,'kaltstart')),24)
check('cold errors',[r['id'] for r in data(after,'kaltstart') if r['errors']],[])
check('same Chromium',ctx['version'],data(before,'rahmen')['version'])
check('20 modules',len(ctx['modules']),20)
check('same routes',set(new)==set(old) and len(new)==126,True)
check('complete run',data(after,'hinweise'),[])
check('memory',data(after,'memory')['aborted'],False)
check('active navigation',[k[1] for k,r in new.items() if k[1]!='start' and r['active']!=k[1]],[])
check('headings',[k[1] for k,r in new.items() if not r['h1']],[])
for desc,bad in [('viewport',lambda r:r['layout']>r['w']),('page errors',lambda r:r['errors'] or r['alerts']),('aria references or duplicate ID',lambda r:r['refs'] or r['dupes']),('unnamed tables',lambda r:r['tableNames']!=r['tables']),('unnamed tab lists',lambda r:r['ax'] and any(not x['name'] for x in r['ax']['tabs'])),('tooltip references',lambda r:r['tips']!=r['tipRefs'])]:
 check(desc,[str(key) for key,r in new.items() if bad(r)],[])
def exports(p):return json.loads((after/'exporte'/p).read_bytes())
def rows(p):
 with (after/'exporte'/p).open(encoding='utf-8-sig',newline='') as f:
  lines=list(csv.reader(f,delimiter=';'))
 header=lines.pop(0)
 check('unique headers '+p,len(set(x.casefold() for x in header)),len(header))
 check('column counts '+p,all(len(x)==len(header)for x in lines),True)
 return [dict(zip(header,line,strict=False))for line in lines]
# Historical audits remain the default. Opt in explicitly for the public release.
version = sys.argv[4] if len(sys.argv) > 4 else "4.0.0-rc.2"
hits = json.loads(Path(__file__).with_name("msv-versions.json").read_bytes())[version]["duplicate"] if len(sys.argv)>4 else 3
for stem,n,jfile in [('suche',hits,'suche'),('leer',0,'kein-treffer'),('regel',hits,'regel'),('search-en',hits,'search-en'),('empty-en',0,'empty-en')]:
 c=rows(stem+'.csv')
 j=exports(jfile+'.json')
 check(stem+' counts',[len(c),len(j['rows'])],[n,n])
 check(stem+' rule order',[r['rule_id']for r in c],[r['rule']for r in j['rows']])
 check(stem+' represented',j['findings_represented'],n)
 if n:
  check(stem+' object order',[r['object']for r in c],[str(r.get('left_id') or r.get('left_route') or r.get('route') or r.get('left_trip') or r.get('detail') or '') for r in j['rows']])
  check(stem+' selected rule',list({r['rule_id'] for r in c}),['DUPLICATE_SERVICE_SUSPECTED'])
check('district export',len(rows('management-tabelle.csv')),4)
check('report JSON readable',bool(exports('management.json')),True)
z=data(after,'bedienung')
def eq(name,actual,expected):check(name,actual,expected)
eq('retry 503 then OK',[r.get('status',200)for r in z['retry']['requests']],[503,200])
eq('recover on revisit',[r.get('status',200) for r in z['teilfehler']['accReq']],[503,200])
eq('error vs empty',len(set(z['retry'][k] for k in ('empty','invalid','alert'))),3)
eq('explicit error','Noch kein validierter' in z['teilfehler']['initial'],False)
eq('boot retry route',z['retry']['boot'].split(' · ')[0],'Berichte')
eq('boot controls',z['fehler']['controls'],2)
eq('loading status','status:' in z['laden']['ax'],True)
eq('skip link',z['navigation']['skipAfter']['id'],'content')
eq('collapsed state',z['navigation']['collapsed'][:2],['Navigation ausklappen','false'])
eq('open drawer isolation',z['focusCycle']['inert'],True)
eq('drawer keeps focus',any(x['id']=='tbMenu' or x['label']=='Werktag'for x in z['menue']['steps']),False)
eq('drawer return',z['focusCycle']['restore']['id'],'tbMenu')
eq('drawer cycle',z['focusCycle']['reverse']['label'],'GitHub')
eq('English switch back',z['msvEn']['lang'].startswith('Quellenabgleich'),True)
eq('dialog',z['focusCycle']['modal'],True)
eq('dialog first',z['focusCycle']['first']['label'],'Schließen')
eq('dialog return',z['focusCycle']['return']['id'],'tbInfo')
eq('tooltip fits X',sum(bool(x and x['x']>=0 and x['x']+x['width']<=320.01)for x in z['tipp']['all']),4)
eq('tooltip escape',z['tipp']['esc'][1],'none')
eq('day district before',z['filter']['before'][1:3],['Landkreis Eichstätt','Sonntag'])
eq('district retained after day reset',z['filter']['after'][1:3],['Landkreis Eichstätt','Werktag'])
eq('forward retains scope',z['filter']['forward'][:3],z['filter']['after'][:3])
eq('tab end',z['erreichbarkeit']['end']['id'],'accTabs-quality')
eq('tab home',z['erreichbarkeit']['home']['id'],'accTabs-overview')
eq('speed focus',z['erreichbarkeit']['after']['label'],'3,6 km/h')
eq('speed state','sp=60' in z['erreichbarkeit']['after']['hash'],True)
eq('detail focus',z['detailReturn']['into']['id'],'gmDetail')
eq('detail below header',z['detailReturn']['detailTop']>=new[390,'gemeinden']['topbar'],True)
eq('detail return',z['detailReturn']['return']['id'],'TR')
eq('row home/end',[z['detailReturn'][k]for k in ('home','end')],[True,True])
eq('forward search',z['gemeinden']['search'],'Neuburg')
eq('protocol query',z['protokoll']['afterSearch'],z['protokoll']['q'])
eq('protocol detail',z['protokoll']['after']['id'],'msvDet')
eq('protocol return',z['msvEn']['row']['id'],'TR')
eq('protocol reload',z['msvEn']['persist'],'DUPLICATE_SERVICE_SUSPECTED')
eq('language titles',[t[1] for t in z['language']['pages']if t[0]!='en' or not t[1].startswith(t[2]) or t[3]!='en' or t[4]],[])
eq('English screens',len(z['language']['pages']),20)
eq('language errors',z['language']['errors'],[])
eq('correct callouts',['realtime' in z['language'][k].lower()for k in ['tt','acc']],[False,False])
eq('no stale view',[z['async']['msv'],z['async']['report']],[0,True])
eq('purged',z['async']['purged'],[[True,True],[True,True]])
eq('chart alternative',sum(1 for txt,n in z['async']['values'] if n is not None and abs(float(txt.split('%')[0].replace(',','.'))-n)<=.050001),15)
eq('async errors',z['async']['errors'],[])
eq('map zoom',z['karte']['after'][0]>z['karte']['before'][0],True)
eq('architecture no Plotly',z['netz']['vendor'],[])
eq('simulator deduplication',len(z['netz']['sim']),1)
eq('simulator errors',z['scenario']['errors'],[])
for k,text in z['scenario']['cases']:
 expected=['15.275','14','35,4'] if k=='nd_sonntag' else ['2.247','4','61,2']
 check(k+' results',[s for s in expected if s not in text],[])
write('pruefungen.json',checks)
print('Checks',len(checks),'findings:',[r for r in checks if not r['ok']])
# Never compare whole-document vitals as if they were route timings.
def aggregate(root):
 result={}
 for x in data(root,'kaltstart'):
  result.setdefault((x['w'],x['id']),[]).append(x)
 return result
t0,t1=aggregate(before),aggregate(after)
metrics=[['width','id','metric','baseline_n','current_n','baseline','current','delta','review']]
for key,a in t0.items():
 b=t1[key]
 for what,fn in [('FCP_ms',lambda r:r['fcp']),('LCP_ms',lambda r:r['lcp'][0]),('CLS',lambda r:r['cls']),('Canvas_ms',lambda r:r['canvas']),('Body_bytes',lambda r:sum(d['bytes']for d in r['requests'])),('Heap_MiB',lambda r:r['heap']),('LongestTask_ms',lambda r:max([d[1]for d in r['long']]+[0]))]:
  if fn(a[0]) is None:
   continue
  op=max if what in ('CLS','LongestTask_ms') else statistics.median
  x,y=(op(fn(r)for r in group)for group in [a,b])
  flag=(what in ('LCP_ms','Canvas_ms')and y>x*1.20 and y-x>100)or (what=='Body_bytes'and y>x*1.1)
  metrics.append([*key,what,len(a),len(b),x,y,round(y-x,6),flag])
table('performance.csv',metrics)
diff=[['width','id','changed_pixels_pct','old_doc_height','new_doc_height','old_width','new_width']]
pairs=[]
for w,key in sorted(old):
 rel=f'bilder/{w}/{key}.png'
 with Image.open(before/rel)as x,Image.open(after/rel)as y:
  assert x.size==y.size
  delta=ImageChops.difference(x.convert('RGB'),y.convert('RGB'))
  total=x.width*x.height
  red,green,blue=delta.split()
  pct=100*(total-ImageChops.lighter(red,ImageChops.lighter(green,blue)).histogram()[0])/total
 r,s=old[w,key],new[w,key]
 diff.append([w,key,round(pct,4),r['height'],s['height'],r['layout'],s['layout']])
 pairs.append(f'<section><h2>{key} · {w} px · {pct:.2f} % veränderte Pixel</h2><div>'+''.join(f'<figure><figcaption>{txt}</figcaption><a href="../{folder}/{rel}"><img loading="lazy" src="../{folder}/{rel}" alt="{txt} {key} {w}"></a></figure>'for folder,txt in [('Vorher','Referenz'),('Nachher','Kandidat')])+'</div></section>')
table('bilder.csv',diff)
(out/'VERGLEICH.html').write_text('<!doctype html><html lang="de"><meta charset="utf-8"><title>Ingobility · Bildschirmvergleich</title><style>body{font:16px/1.5 system-ui;margin:2vw}div{display:flex;gap:1vw}figure{width:48%;margin:0}img{width:100%;height:auto}section{border-top:1px solid #aaa;margin:2em 0}</style><h1>Ingobility · 126 Bildpaare</h1><p>Unveränderte Originalbilder. Anklicken für volle Größe. Die Pixelquote ist ein Suchhinweis. Animation, Kacheln und Zeitangaben können abweichen.</p>'+''.join(pairs)+'</html>',encoding='utf-8')
if not all(x['ok']for x in checks):
 sys.exit(1)
