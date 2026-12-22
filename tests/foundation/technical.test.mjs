// Run with Node >=22, no web server or browser.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DataTable} from '../../dashboard/assets/js/core/table.js';
import {loadAcc, loadSim, loadTt, loadDq, loadRt, failureFor, fetchJson} from '../../dashboard/assets/js/core/data.js';
import {createSimClient} from '../../dashboard/assets/js/sim/client.js';
import {protocolRows, filterRows, exportJson} from '../../dashboard/assets/js/msv/model.js';
import {empty, errorBox, trapTab, failedPackage, hintLeft} from '../../dashboard/assets/js/core/ui.js';
import {setLang} from '../../dashboard/assets/js/core/i18n.js';
import {disposePlot,onRemove} from '../../dashboard/assets/js/core/plot.js';
const get=p=>readFileSync(new URL(p,import.meta.url));
const file=p=>get('../../dashboard/'+p);
const json=p=>JSON.parse(file(p));
const ref=JSON.parse(get('reference.json'));
const digest=b=>createHash('sha256').update(b).digest('hex');
const versions=JSON.parse(get('msv-versions.json'));
const expected=versions[json('assets/modules.json').version];
const M=json('msv/msv.json');
test('MSV contract is pinned to the application release',()=>{
 assert.equal(versions['4.0.0-rc.2'].msv,ref.msv);
 assert.equal(M.sources.length,expected.sources);
 assert.equal(M.meta.comparisons,expected.comparisons);
 assert.equal(M.meta.findings_total,expected.findings);
 assert.equal(M.meta.licence.dataset,expected.license);
 assert.equal(M.meta.findings_per_rule.UNRESOLVED_MATCH,expected.unresolved);
 assert.equal(M.meta.findings_per_rule.CALENDAR_CUTOFF,expected.calendar);
});
for(const [p,hash] of Object.entries({...ref.packages,'msv/msv.json':expected.msv})){
 test('SHA256 '+p,()=>assert.equal(digest(file(p)),hash));
}
test('version-specific matches, no matches and sorting use exactly the DataTable subset',()=>{
 const rows=filterRows(protocolRows(M),{});
 for(const [q,n]of [['DUPLICATE_SERVICE_SUSPECTED',expected.duplicate],['zzzz0000',0],['',expected.count]]){
  const table=Object.assign(Object.create(DataTable.prototype),{q,rows,cols:[{key:'rule'},{key:'count'}],sort:{key:'count',dir:-1},o:{}});
  table.view=table.filtered();
  const result=exportJson(M,table.view,{q});
  assert.equal(result.rows.length,n);assert.deepEqual(result.rows,table.view.map(x=>x.raw));
 }
});
test('DE/EN key and parameter parity, distinct entity/raw field',()=>{
 const de=json('assets/i18n/de.json'),en=json('assets/i18n/en.json');
 assert.deepEqual(Object.keys(de).sort(),Object.keys(en).sort());
 for(const key in de)assert.deepEqual((de[key].match(/\{\w+\}/g)||[]).sort(),(en[key].match(/\{\w+\}/g)||[]).sort(),key);
 for(const l of [de,en]){
  assert.notEqual(l['msv.csv.entity'].toLowerCase(),'object');
  for(const scope of ['acc','tt'])assert.doesNotMatch(l[scope+'.q.note'],/echtzeit|realtime/i);
 }
});
test('AI disclosure, source attribution and static bilingual landing',()=>{
 for(const [f,re] of [['index',/KI-Werkzeuge/],['en',/AI tools/]]){
  const s=file('start/'+f+'.html').toString();assert.match(s,re);assert.doesNotMatch(s,/aus einer Hand|from one hand/i);
  // 4.0 Ein Tag im Netz: exactly one own script file, no inline script, no inline handlers, nothing from foreign servers
  const sc=[...s.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];assert.equal(sc.length,(s.match(/<script\b/gi)||[]).length);
  assert.equal(sc.length,1,'exactly one script element');assert.equal(sc[0][1].trim(),'src="netz.js"');assert.equal(sc[0][2],'','no inline script');
  assert.doesNotMatch(s,/\son[a-z]+\s*=/i,'no inline event handlers');assert.doesNotMatch(s,/javascript:/i);
  for(const [,u] of s.matchAll(/\ssrc(?:set)?="([^"]+)"/g))assert.doesNotMatch(u,/(^|\s|,)(https?:)?\/\//,'resource from a foreign server: '+u);
  for(const [,u] of s.matchAll(/<link\b[^>]*\shref="([^"]+)"/g))assert.doesNotMatch(u,/^(https?:)?\/\//,'linked resource from a foreign server: '+u);
  for(const link of ['https://www.bkg.bund.de/','https://www.govdata.de/dl-de/by-2-0','https://www.destatis.de/static/DE/zensus/gitterdaten/Shapefile_Zensus2022.zip'])assert.ok(s.includes('href="'+link+'"'));
 }
 for(const f of ['acc/ATTRIBUTION.txt','tt/LIZENZ.txt'])assert.match(file(f).toString(),/BKG \(2026\)/);
 const js=file('start/netz.js').toString();assert.doesNotMatch(js,/https?:\/\/|\bimport\s*\(|importScripts|new Worker|\beval\s*\(|new Function/,'netz.js loads nothing from foreign servers and no further code');
 assert.match(js,/fetch\('netz\.json'\)/);
});
test('retry, shape validation, missing file, unavailable and empty data',async()=>{
 global.document={documentElement:{}};
 global.fetch=async p=>Response.json(json(p));await setLang('de');
 for(const [path,load,value]of [['acc/acc.json',loadAcc,{meta:{},areas:[]}],['dq/dq.json',loadDq,{meta:{},catalog:[],results:[],findings:[]}],['rt/rt.json',loadRt,{sources:[]}],['tt/tt.json',loadTt,{runs:[]}]]){
  for(const [mock,reason] of [[()=>new Response(null,{status:404}),'ui.missing'],[()=>new Response(null,{status:503}),'ui.unavailable'],[()=>new Response('x'),'ui.invalid'],[()=>Response.json({}),'ui.invalid']]){
   global.fetch=mock;assert.equal(await load(),null);assert.equal(failureFor(path),reason);
   const html=failedPackage(path,'test','technical');assert.match(html,/role="alert"/);assert.match(html,/data-retry/);assert.equal(html.includes('technical'),reason==='ui.missing');
  }
  let n=0;global.fetch=async()=>{n++;return Response.json(value)};
  const first=load();assert.equal(load(),first);assert.deepEqual(await first,value);assert.deepEqual(await load(),value);assert.equal(n,1);assert.equal(failureFor(path),undefined);
 }
 assert.match(empty('no rows'),/role="status"/);assert.match(errorBox('bad','network'),/role="alert"/);
});
test('timeout clears the pending cache entry',async()=>{
 global.fetch=(_,opts)=>new Promise((yes,no)=>opts.signal.addEventListener('abort',()=>no(Error('timeout'))));
 assert.equal(await fetchJson('delayed',5),null);global.fetch=async()=>Response.json([1]);assert.deepEqual(await fetchJson('delayed'),[1]);
});
test('one cached simulation payload, cancellable worker, no second fetch',async()=>{
 let count=0,sent;global.fetch=async()=>{count++;return Response.json({meta:{},patterns:[]})};
 const pkg=await loadSim('sim');assert.equal(await loadSim('sim'),pkg);
 global.Worker=class{postMessage(m){sent=m} terminate(){}};
 const client=createSimClient(pkg),pending=client.init();assert.equal(sent.payload.pkg,pkg);
 client.terminate();assert.equal(await pending,null);assert.equal(await client.request('evaluate',{}),null);assert.equal(count,1);
});
test('keyboard wrap respects hidden/disabled controls',()=>{
 const button=()=>({tabIndex:0,getClientRects:()=>[1],closest:()=>false,focus(){document.activeElement=this}});
 const a=button(),b=button(),root={querySelectorAll:()=>[a,{...button(),disabled:true},b]};
 let n=0;b.focus();for(const shiftKey of [false,true]){trapTab({shiftKey,preventDefault:()=>n++},root);assert.equal(document.activeElement,shiftKey?b:a)}assert.equal(n,2);
});
test('plot lifecycle purges removed plots and leaves connected plots alone',()=>{
 let n=0;global.window={Plotly:{purge(){n++}}};const el={_fullLayout:{},isConnected:true};
 onRemove(el,()=>n++);disposePlot(el);assert.equal(n,0);el.isConnected=false;disposePlot(el);assert.equal(n,2);
});

test('320px mobile hint edges from the frozen audit and left edge',()=>{
  for (const x of [148.125,148.078125,88.71875,101.109375]) {
    assert.equal(hintLeft(x,256,320),56);
  }
  assert.equal(hintLeft(-10,256,320),8);
  assert.equal(hintLeft(95,256,390),95);
});
test('screen reader table has a clipping block independent of table intrinsic width',()=>{
  const text=file('assets/js/views/abdeckung.js').toString();
  assert.match(text,/<div class="sr-only"><table id="abDayValues">[\s\S]*?<\/table><\/div>/);
  assert.match(file('assets/css/app.css').toString(),/\.sr-only *\{[^}]*width: 1px;[^}]*overflow: hidden/);
});
