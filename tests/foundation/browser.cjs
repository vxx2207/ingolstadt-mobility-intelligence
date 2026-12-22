// Standalone read-only audit harness. Requires one explicitly approved local Chromium session.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),crypto=require('node:crypto'),zlib=require('node:zlib'),{execFileSync}=require('node:child_process');
// Sequential successor to the frozen audit. Never write into a previous result directory.
const hintsOnly=process.argv[2]==='--approved-hints';
if ((!hintsOnly && process.argv[2] !== '--approved') || !process.argv[3]) throw Error('Explicit browser approval and new output path required');
const root=path.resolve(process.argv[3]),repo=path.resolve(__dirname,'../..');
if (fs.existsSync(root)) throw Error('Choose a new directory');
const sha=execFileSync('git',['-C',repo,'rev-parse','--verify','HEAD^{commit}']).toString().trim(), sub='/ingolstadt-mobility-intelligence/';
const home=os.homedir(), pw=process.env.PLAYWRIGHT_MODULE||path.join(home,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core');
const shell=process.env.UX_CHROMIUM||path.join(home,'AppData/Local/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-win64/chrome-headless-shell.exe');
const {chromium}=require(pw),dims=[[1366,768],[320,640],[390,844],[768,1024],[1024,768],[1920,1080]];
const save=(name,obj)=>{const f=path.join(root,'messwerte',name+'.json');fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,JSON.stringify(obj,null,2)+'\n')};
const git=(args,input)=>execFileSync('git',['--no-optional-locks','--no-replace-objects','-C',repo,...args],{input,maxBuffer:40*1024*1024,windowsHide:true});
const entries=git(['ls-tree','-rz',sha,'--','dashboard/']).toString().split('\0').filter(Boolean).map(s=>s.match(/^100644 blob (\w+)\tdashboard\/(.+)$/).slice(1));
let raw=git(['cat-file','--batch'],entries.map(a=>a[0]).join('\n')+'\n'),pos=0;
const data=new Map(),assets=[];
for(const [hash,file] of entries){
 const i=raw.indexOf(10,pos),hdr=raw.toString('ascii',pos,i).split(' '),n=Number(hdr[2]),b=raw.subarray(i+1,i+1+n);pos=i+2+n;
 if(crypto.createHash('sha1').update('blob '+n+'\0').update(b).digest('hex')!==hash)throw Error(file);
 const ext=path.extname(file).slice(1),zip=/^(css|js|json|geojson|svg|html|csv|txt)$/.test(ext)?zlib.gzipSync(b,{level:6}):null;
 const type=({html:'text/html',css:'text/css',js:'text/javascript',json:'application/json',geojson:'application/geo+json',svg:'image/svg+xml',woff2:'font/woff2',png:'image/png',webp:'image/webp',jpg:'image/jpeg',csv:'text/csv'})[ext]||'application/octet-stream';
 data.set(file,{b,zip,type});assets.push({file,hash,bytes:b.length,body:(zip||b).length});
}
const modules=JSON.parse(data.get('assets/modules.json').b).groups.flatMap(g=>g.items.filter(i=>i.status==='live').map(i=>({...i,group:g.id})));
if(modules.length!==20)throw Error('unexpected navigation');
const wait=n=>new Promise(r=>setTimeout(r,n));
let fault='',requests=[];
const srv=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1');let file=decodeURIComponent(url.pathname.slice(sub.length));if(file.endsWith('/')||!file)file+='index.html';
 const a=data.get(file); if(!url.pathname.startsWith(sub)||!a||req.method!=='GET'){res.writeHead(404);res.end();return}
 if (fault==='late'&&file==='msv/msv.json')await wait(900);
 if (file==='acc/acc.json'&&['empty','bad'].includes(fault)) {
   res.writeHead(200,{'Content-Type':'application/json'});
   res.end(fault==='empty'?JSON.stringify({meta:{scope:'vgi'},areas:[]}):'{bad');return;
 }
 if(fault==='delay'&&file==='oepnv.json')await wait(1000);
 if((fault==='boot'&&/^oepnv.*\.json$/.test(file))||(fault==='acc'&&file==='acc/acc.json')){requests.push({file,status:503});res.writeHead(503);res.end();return}
 const compressed=a.zip&&/\bgzip\b/.test(req.headers['accept-encoding']||'');const b=compressed?a.zip:a.b;
 requests.push({file,bytes:b.length});res.writeHead(200,{'Content-Type':a.type,'Content-Length':b.length,'Cache-Control':'public,max-age=600',...(compressed?{'Content-Encoding':'gzip'}:{})});res.end(b);
});
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=','base64');
const out=[],cold=[],actions={},failures=[];
let minFree=os.freemem(),low=false;
const memory=()=>{
 const available=os.freemem();
 minFree=Math.min(available,minFree);
 if (available < Math.max(2*1024**3,os.totalmem()*.15)) {
   low=true;save('memory',{aborted:true,minFree});
   throw Error('Critical memory pressure. Checkpoint saved.');
 }
};
let monitor;
let browser,base,ctx,p,cdp,errors=[],ext=0;
async function open(w,h){
 memory();
 if(ctx)await ctx.close();errors=[];ext=0;requests=[];fault='';
 ctx=await browser.newContext({viewport:{width:w,height:h},locale:'de-DE',deviceScaleFactor:1,hasTouch:w<=768,isMobile:w<=768,serviceWorkers:'block',acceptDownloads:true});
 await ctx.route(u=>/^https?:/.test(u.protocol)&&u.hostname!=='127.0.0.1',r=>{ext++;return r.request().url().includes('tile.openstreetmap.org')?r.fulfill({contentType:'image/png',body:pixel,headers:{'Access-Control-Allow-Origin':'*'}}):r.abort()});
 p=await ctx.newPage();p.setDefaultTimeout(4500);p.setDefaultNavigationTimeout(12000);
 p.on('pageerror',e=>errors.push(String(e).slice(0,200)));p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname])});
 cdp=await ctx.newCDPSession(p);await cdp.send('Performance.enable');
 await p.addInitScript(()=>{
  const m=window.__audit={lcp:[],shifts:[],long:[],t0:0,ready:null,canvas:null};
  for(let [type,cb] of Object.entries({'largest-contentful-paint':e=>m.lcp.push([Math.round(e.startTime),e.element?.tagName,e.element?.className?.toString()?.slice(0,50)]),'layout-shift':e=>{if(!e.hadRecentInput)m.shifts.push([e.startTime,e.value])},longtask:e=>m.long.push([Math.round(e.startTime),Math.round(e.duration)])})){
   try{new PerformanceObserver(l=>l.getEntries().forEach(cb)).observe({type,buffered:true})}catch{}
  }
  window.addEventListener('hashchange',()=>{m.t0=performance.now();m.ready=m.canvas=null});
  new MutationObserver(list=>{
   const main=document.querySelector('#content');
   if(main&&main.querySelector('.view-host')&&!main.hasAttribute('aria-busy')&&m.ready==null){const t=m.t0;m.ready=performance.now()-t;requestAnimationFrame(()=>requestAnimationFrame(()=>{if(m.t0===t)m.paint=performance.now()-t}))}
   if(m.canvas==null&&document.querySelector('.map canvas'))m.canvas=performance.now()-m.t0;
  }).observe(document,{subtree:true,attributes:true,attributeFilter:['aria-busy'],childList:true});
 });
}
const shot=async(name)=>{const file=path.join(root,'bilder',name+'.png');fs.mkdirSync(path.dirname(file),{recursive:true});await p.screenshot({path:file,timeout:10000});};
const key=k=>p.keyboard.press(k),at=q=>p.locator(q).first();
async function go(id,hard=false){
 const u=id==='start'?'start/':'index.html#/'+id;
 if(hard||id==='start'||!p.url().includes('index.html#/'))await p.goto(base+u,{waitUntil:'domcontentloaded'});
 else await p.evaluate(id=>{location.hash='#/'+id},id);
 if(id!=='start')await p.waitForFunction(id=>document.querySelector('.sb-link[aria-current=page]')?.dataset.id===id.split('?')[0]&&document.querySelector('#content:not([aria-busy]) .view-host')?.innerText.trim().length>20,id,{timeout:14000});
 else await p.waitForSelector('main h1');
 await p.evaluate(()=>document.fonts.ready);
 if(['uebersicht','abdeckung','gemeinden','haltestellen','szenario'].includes(id.split('?')[0])){
  await p.waitForFunction(()=>!document.querySelector('.map')||!!document.querySelector('.map canvas')||!!document.querySelector('.map .empty'),null,{timeout:4200}).catch(()=>{});
  await wait(340)
 }else await wait(145);
 await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
}
const measure=require('./sicht.cjs');
async function ax(){
 const {nodes}=await cdp.send('Accessibility.getFullAXTree');
 let f=nodes.filter(n=>!n.ignored).map(n=>({role:n.role?.value,name:n.name?.value||'',desc:n.description?.value||''}));let ctrl=f.filter(n=>['button','link','tab','combobox','searchbox','textbox','checkbox','radio','slider'].includes(n.role));
 return {count:f.length,controls:ctrl.length,blank:ctrl.filter(n=>!n.name).map(n=>n.role),tabs:f.filter(n=>n.role==='tablist'),images:f.filter(n=>n.role==='image').slice(0,10),tips:ctrl.filter(n=>/^(Information|Hinweis|Info|Mehr Informationen)$/i.test(n.name)).slice(0,5),nav:f.filter(n=>n.role==='navigation')};
}
async function perf(){
 let d=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
 const metrics=await p.evaluate(()=>{
 const m=window.__audit,nav=performance.getEntriesByType('navigation')[0];let cls=0,start=-9999,last=-9999,total=0;
 for(const [t,v] of m.shifts){if(t-last>=1000||t-start>=5000){start=t;total=0}last=t;cls=Math.max(cls,total+=v)}
 return {dcl:Math.round(nav.domContentLoadedEventEnd),load:Math.round(nav.loadEventEnd),fcp:performance.getEntriesByName('first-contentful-paint')[0]?.startTime??null,lcp:m.lcp.at(-1),cls:+cls.toFixed(5),long:m.long,ready:m.ready==null?null:Math.round(m.ready),paint:m.paint?Math.round(m.paint):null,canvas:m.canvas==null?null:Math.round(m.canvas),windowMs:Math.round(performance.now()),nodes:document.getElementsByTagName('*').length,resources:performance.getEntriesByType('resource').filter(e=>e.name.startsWith(location.origin)).length}
 });
 return {...metrics,heap:+(d.JSHeapUsedSize/1048576).toFixed(1),listeners:d.JSEventListeners,detachedAndLive:d.Nodes};
}
async function protect(id,fn){memory();try{await fn()}catch(err){if(low)throw err;let o={id,error:String(err).slice(0,420)};console.log(o);failures.push(o);save('hinweise',failures)}}
async function main(){
 await new Promise((ok,no)=>srv.listen(0,'127.0.0.1',ok).once('error',no));base='http://127.0.0.1:'+srv.address().port+sub;
 memory();
 browser=await chromium.launch({executablePath:shell,headless:true,args:['--disable-background-networking','--disable-sync','--use-angle=swiftshader','--enable-unsafe-swiftshader','--renderer-process-limit=1']});
 monitor=setInterval(()=>{try{memory()}catch{clearInterval(monitor);browser.close().catch(()=>{})}},1000);
 save('rahmen',{sha,sub,version:browser.version(),pw:require(path.join(pw,'package.json')).version,platform:os.platform(),dims,modules,assets});
 if(hintsOnly){
  for(const [w,h] of dims.slice(1,3))await protect(w+'-abdeckung',async()=>{
   await open(w,h);
   await go('abdeckung');
   const layout=()=>p.evaluate(()=>[innerWidth,document.documentElement.clientWidth,document.documentElement.scrollWidth]);
   const item={w,h,before:await layout(),hints:[],errors};
   actions[w]=item;
   await shot(w+'/abdeckung');
   await key('Tab');
   for(const tip of await p.locator('#content .tip').all()){
    await tip.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await tip.focus();await wait(200);
    const pop=tip.locator('.tip-pop'),box=await pop.boundingBox();
    const row={box,widths:await layout()};
    item.hints.push(row);
    await shot(w+'/hint-'+item.hints.length);
    await key('Escape');row.dismissed=await pop.isHidden();
    save('bedienung',actions);
   }
   item.after=await layout();
   item.values=await p.locator('#abDayValues tbody td').count();
   item.ok=[item.before,item.after].every(s=>s.every(v=>v===w))&&item.values===15&&
    item.hints.length===4&&item.hints.every(({box,widths,dismissed})=>box&&box.x>=0&&box.x+box.width<=w+.01&&
      box.y>=0&&box.y+box.height<=h+.01&&widths.every(v=>v===w)&&dismissed)&&!errors.length;
   save('bedienung',actions);
   if(!item.ok)throw Error('Viewport or hint check failed at '+w);
  });
  save('memory',{aborted:low,minFree});
  return;
 }
 for(const [w,h] of dims){
  await open(w,h);
  for(const id of ['start',...modules.map(m=>m.id)])await protect(w+'-'+id,async()=>{
   let e=errors.length,r=requests.length,x=ext;await go(id);await p.evaluate(()=>window.scrollTo(0,0));await wait(60);
   const v=await p.evaluate(measure,w===1366||w===320),pm=await perf();
   const a=w===1366||w===320?await ax():null;
   await shot(w+'/'+id);out.push({w,h,id,...v,pm,ax:a,requests:requests.slice(r),ext:ext-x,errors:errors.slice(e)});save('ansichten',out)
  });
  console.log('Matrix',w,out.length);
 }
 for(const [w,h] of [dims[0],dims[2]])for(const id of ['start','uebersicht','abdeckung','architektur','methodik','berichte'])for(let k=1;k<=(['architektur','methodik','berichte'].includes(id)?1:3);k++)await protect('cold-'+w+id+k,async()=>{
  await open(w,h);await go(id,true);await wait(700);
  cold.push({w,h,id,k,...await perf(),requests,ext,errors});save('kaltstart',cold);
  if(k===1)console.log('Kalt',w,id);
 });
 await probes();
 save('memory',{aborted:low,minFree});
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{clearInterval(monitor);if(ctx)await ctx.close().catch(()=>{});if(browser)await browser.close();srv.close();srv.closeAllConnections();save('hinweise',failures);if(failures.length||low)process.exitCode=1;console.log('Ende',out.length,cold.length,Object.keys(actions).length,failures.length)});

async function probes(){
 const f=()=>p.evaluate(()=>{let e=document.activeElement,s=getComputedStyle(e),b=e.getBoundingClientRect(),t=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
 return {id:e.id||e.dataset?.id||e.tagName,label:e.getAttribute('aria-label')||e.innerText?.trim().slice(0,40),focus:e.matches(':focus-visible'),outline:s.outline,shadow:s.boxShadow,hit:t&&e.contains(t),hitNode:t?.id||t?.tagName,scroll:Math.round(scrollY),hash:location.hash}});
 const step=async(id,fn)=>protect(id,async()=>{const r=actions[id]={};console.log(id);try{await fn(r)}finally{save('bedienung',actions)}});
 const click=async(q)=>{await at(q).click();await wait(250)};
 const middle=async(q)=>{await at(q).evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await wait(300)};
 const down=async(q,file)=>{
  let [d]=await Promise.all([p.waitForEvent('download',{timeout:5000}),at(q).click()]);const dst=path.join(root,'exporte',file);fs.mkdirSync(path.dirname(dst),{recursive:true});await d.saveAs(dst);const b=fs.readFileSync(dst);return {file,name:d.suggestedFilename(),bytes:b.length,hash:crypto.createHash('sha256').update(b).digest('hex'),rows:file.endsWith('.json')?JSON.parse(b).rows?.length:undefined};
 };
 await step('navigation',async r=>{
  await open(1366,768);await go('uebersicht');await key('Tab');r.skip=await f();await key('Enter');await wait(100);r.skipAfter=await f();await shot('probe/skip');
  await at('.sb-home').focus();await key('Tab');r.first=await f();await shot('probe/aktiv');await key('Tab');r.next=await f();await shot('probe/weiter');await key('Enter');await wait(500);r.report=await f();
  await click('#tbInfo');r.dialog=await f();await key('Escape');r.return=await f();await click('#sbToggle');await wait(300);r.collapsed=await at('#sbToggle').evaluate(e=>[e.getAttribute('aria-label'),e.getAttribute('aria-expanded'),document.querySelector('.sb-link').innerText]);await shot('probe/kompakt');
 });
 await step('menue',async r=>{
  await open(390,844);await go('uebersicht');await key('Tab');await key('Tab');r.menu=await f();await key('Enter');await wait(320);r.open=await f();r.nav=await p.evaluate(()=>[...document.querySelectorAll('.sb-link')].map(e=>[e.dataset.id,Math.round(e.getBoundingClientRect().bottom),e.querySelector('.lbl').scrollWidth-e.querySelector('.lbl').clientWidth]));await shot('probe/menue');
  r.steps=[];for(let i=0;i<26;i++){await key('Tab');let a=await f();r.steps.push(a);if(!await p.evaluate(()=>!!document.activeElement.closest('.sidebar')))break}
  await wait(240);r.outside=await f();r.expanded=await at('#tbMenu').getAttribute('aria-expanded');await shot('probe/menue-ende');await key('Tab');r.hidden=await f();await shot('probe/menue-hintergrund');await key('Escape');r.esc=await f();
 });
 await step('tipp',async r=>{
  await open(320,640);await go('abdeckung');await key('Tab');const t=at('#content .tip');await middle('#content .tip');await t.focus();await wait(200);
  const info=()=>t.evaluate(e=>{let b=e.querySelector('.tip-pop'),x=b.getBoundingClientRect();return [e.outerHTML.slice(0,120),getComputedStyle(b).display,x.left,x.top,x.right,x.bottom,b.textContent.slice(0,100),e.getAttribute('aria-describedby')]});
  r.first=await info();r.focus=await f();await shot('probe/tipp');r.ax=await t.ariaSnapshot();await key('Escape');r.esc=await info();await key('Tab');r.leave=await info();
  r.all=[];for(let x of (await p.locator('#content .tip').all()).slice(0,8)){await x.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await x.focus();await wait(80);let rect=await x.locator('.tip-pop').boundingBox();r.all.push(rect);if(rect&&(rect.x<0||rect.x+rect.width>320))await shot('probe/tipp-'+r.all.length)}
 });
 await step('filter',async r=>{
  await open(1366,768);await go('linien');await click('#fDay [data-v=sonntag]');await at('#fKreis').selectOption({index:2});await wait(330);
  const state=()=>p.evaluate(()=>[location.hash,document.querySelector('#fKreis')?.selectedOptions[0].textContent,document.querySelector('#fDay button[aria-pressed=true]')?.innerText,document.querySelector('.cnt')?.innerText,document.title,document.activeElement.id]);
  r.before=await state();await shot('probe/linien-gefiltert');await click('.sb-link[data-id=erreichbarkeit]');r.acc=await state();await shot('probe/filter-teil');await click('#fReset');r.reset=await state();await click('.sb-link[data-id=linien]');r.after=await state();
  await p.goBack();await wait(300);r.back=await state();await p.goForward();await wait(300);r.forward=await state();
 });
 await step('erreichbarkeit',async r=>{
  await open(390,844);await go('erreichbarkeit');await key('Tab');await at('#accTabs button').focus();await key('End');await wait(220);r.end=await f();await shot('probe/tabs-ende');await key('Home');await wait(180);r.home=await f();
  await at('[data-seg=accSp] button[data-v="60"]').focus();r.before=await f();await key('Enter');await wait(250);r.after=await f();await shot('probe/tempo');await key('Tab');r.tab=await f();
  await click('#accTabs [data-tab=areas]');await middle('#accGem');await shot('probe/gebiete');r.width=await at('#accGem .tbl-scroll').evaluate(e=>[e.clientWidth,e.scrollWidth,e.tabIndex]);
 });
 await step('gemeinden',async r=>{
  await open(390,844);await go('linien');await go('gemeinden');const q='#gmTable input[type=search]';await at(q).fill('zzzz0000');await wait(170);await shot('probe/leer');r.none=await at('#gmTable').innerText();await at(q).fill('Neuburg');await wait(150);
  const tr='#gmTable tr[data-k]';r.row=await at(tr).innerText();await at(tr).focus();await key('Enter');await wait(680);r.select=await f();r.detail=await at('#gmDetail').evaluate(e=>[e.getBoundingClientRect().y,e.innerText.slice(0,100)]);await shot('probe/drill');
  await p.goBack();await wait(400);r.back=await f();await p.goForward();await wait(550);r.forward=await f();r.search=await at(q).inputValue();
 });
 await step('protokoll',async r=>{
  await open(1366,768);await go('quellenabgleich');await click('#msvTabs [data-tab=protocol]');const input='#msvProt input[type=search]';
  r.all=await at('#msvProt .cnt').innerText();r.q=await at('#msvProt tbody td code').innerText();await at(input).fill(r.q);await wait(120);r.sub=await at('#msvProt .cnt').innerText();r.head=await at('#msvProt').evaluate(e=>e.closest('.card').innerText.slice(0,280));await middle('#msvProt .tbl-tools');await shot('probe/msv');
  r.csv=await down('#msvProt [data-csv]','suche.csv');r.json=await down('#msvJson','suche.json');
  await at(input).fill('zzzz0000');r.none=await at('#msvProt .cnt').innerText();r.zeroCsv=await down('#msvProt [data-csv]','leer.csv');await shot('probe/msv-null');r.emptyJson=await down('#msvJson','kein-treffer.json');
  await at(input).fill(r.q);await at('#msvProt tbody tr[data-k]').focus();await key('Enter');await wait(230);r.after=await f();r.afterSearch=await at(input).inputValue();r.det=await at('#msvDet').evaluate(e=>[e.tabIndex,e.getBoundingClientRect().y,e.innerText.slice(0,100)]);await shot('probe/msv-detail');
  await at(input).fill('');await at('#msvRule').selectOption({label:(await at('#msvRule').evaluate((e,q)=>[...e.options].find(o=>o.value===q)?.label,r.q))||'--'});await wait(220);r.control=await at('#msvProt .cnt').innerText();r.cjson=await down('#msvJson','regel.json');r.ccsv=await down('#msvProt [data-csv]','regel.csv');
 });
 await step('berichte',async r=>{
  await open(1366,768);await go('berichte');r.ax=await ax();r.csvs=await p.locator('.rp-csv').evaluateAll(l=>l.map(e=>[e.textContent,e.getAttribute('aria-label'),e.parentElement.innerText.slice(0,100)]));r.json=await down('#rpJson','management.json');r.csv=await down('.rp-csv','management-tabelle.csv');await shot('probe/bericht-csv');
 });
 await step('karte',async r=>{
  await open(1366,768);await go('abdeckung');await middle('#abMap');await wait(650);r.ax=await ax();const zoom=()=>p.evaluate(()=>{let m=document.querySelector('#abMap .map')?._fullLayout?.mapbox?._subplot?.map;return [m?.getZoom(),m?.loaded(),document.querySelectorAll('#abMap canvas').length,scrollY]});
  r.before=await zoom();await shot('probe/karte');const box=await at('#abMap .map').boundingBox();await p.mouse.move(box.x+box.width*.52,box.y+box.height*.52);const t=Date.now();await p.mouse.wheel(0,-360);await wait(700);r.after=await zoom();r.window=Date.now()-t;
  await click('#abMap .map-layers .h');if(await at('#abMap .map-legend .lg-t').getAttribute('aria-expanded')==='false')await click('#abMap .map-legend .lg-t');await wait(380);await shot('probe/legende');await cdp.send('Emulation.setEmulatedVisionDeficiency',{type:'deuteranopia'});await wait(250);await shot('probe/deuteranopie');await cdp.send('Emulation.setEmulatedVisionDeficiency',{type:'none'});
  await middle('#abDay');r.chart=await at('#abDay').evaluate(e=>[e.getAttribute('role'),e.getAttribute('aria-label'),e.innerText.slice(0,350),e.querySelectorAll('[tabindex="0"]').length]);r.chartAx=(await at('#abDay').ariaSnapshot()).slice(0,850);await shot('probe/diagramm');
 });
 await step('karte-klein',async r=>{
  await open(320,640);await go('abdeckung');await middle('#abMap');await click('#abMap .map-layers .h');if(await at('#abMap .map-legend .lg-t').getAttribute('aria-expanded')==='false')await click('#abMap .map-legend .lg-t');r.boxes=await at('#abMap').evaluate(e=>[...e.querySelectorAll('.map,.map-layers,.map-legend')].map(o=>[o.className,o.getBoundingClientRect().toJSON()]));await shot('probe/legende-klein');await middle('#abDay');await shot('probe/diagramm-klein');
 });
 await step('laden',async r=>{
  await open(390,844);fault='delay';await p.goto(base+'index.html#/berichte',{waitUntil:'domcontentloaded'});await wait(300);r.visible=await at('#content').innerText();r.ax=await at('#content').ariaSnapshot();await shot('probe/laden');await p.waitForSelector('#rpSheet');r.end=await p.title();
 });
 await step('fehler',async r=>{
  await open(390,844);fault='boot';await p.goto(base+'index.html#/uebersicht');await p.waitForSelector('.errbox');r.ax=await at('#content').ariaSnapshot();r.controls=await p.locator('#content a,#content button').count();await shot('probe/fehler');fault='';await p.reload();await p.waitForSelector('main h1');r.reload=await p.title();
 });
 await step('teilfehler',async r=>{
  await open(1366,768);fault='acc';await go('erreichbarkeit');r.initial=await at('main').evaluate(e=>e.innerText.slice(0,580));await shot('probe/teilfehler');fault='';await go('methodik');await go('erreichbarkeit');r.revisit=await at('main').evaluate(e=>e.innerText.slice(0,580));r.accReq=requests.filter(e=>e.file==='acc/acc.json');await p.reload();await p.waitForSelector('#accFilters');r.afterReload=requests.filter(e=>e.file==='acc/acc.json');
 });
 await step('wechsel',async r=>{
  await open(1366,768);await go('methodik');r.runs=[];
  for(let i=1;i<=3;i++)for(let id of ['berichte','quellenabgleich','linien','architektur','methodik']){let j=requests.length;await go(id);r.runs.push({i,id,...await perf(),requests:requests.slice(j)})}
  r.errors=errors;
 });
 await step('netz',async r=>{
  await open(1366,768);await go('architektur');r.arch=await perf();r.plots=await p.locator('main .js-plotly-plot').count();r.vendor=requests.filter(x=>x.file.includes('plotly'));await go('szenario');await wait(600);await go('methodik');await go('szenario');await wait(600);r.sim=requests.filter(e=>e.file.includes('ingobility_sim'));r.errors=errors;
 });
 await step('focusCycle',async r=>{
  await open(390,844);await go('uebersicht');await click('#tbMenu');
  r.inert=await p.locator('.main').evaluate(e=>e.inert);
  await at('.sb-foot a').focus();await key('Tab');r.wrap=await f();
  await key('Shift+Tab');r.reverse=await f();await key('Escape');r.restore=await f();
  await click('#tbInfo');r.modal=await at('#modal').evaluate(e=>e.open);
  await at('#modal button').focus();await key('Shift+Tab');r.last=await f();await key('Tab');r.first=await f();
  await key('Escape');r.return=await f();
 });
 await step('detailReturn',async r=>{
  await open(390,844);await go('gemeinden');
  await at('#gmTable input').fill('Neuburg');await at('#gmTable tr[data-k]').focus();
  await key('Enter');await wait(250);r.into=await f();r.detailTop=await at('#gmDetail').evaluate(e=>e.getBoundingClientRect().top);
  await key('Escape');r.return=await f();
  await go('haltestellen');await at('tr[data-k]').focus();await key('End');
  r.end=await p.evaluate(()=>document.activeElement===document.querySelector('tbody').lastElementChild);
  await key('Home');r.home=await p.evaluate(()=>document.activeElement===document.querySelector('tbody').firstElementChild);
 });
 await step('msvEn',async r=>{
  await open(1366,768);await go('quellenabgleich?tab=protocol&lang=en');
  const input='#msvProt input[type=search]';await at(input).fill('DUPLICATE_SERVICE_SUSPECTED');
  await at('#msvProt th[data-sort="4"]').click();r.cnt=await at('#msvProt .cnt').innerText();
  r.csv=await down('#msvProt [data-csv]','search-en.csv');r.json=await down('#msvJson','search-en.json');
  await at('#msvProt tr[data-k]').focus();await key('Enter');r.focus=await f();await key('Escape');r.row=await f();
  await p.reload();await at(input).waitFor();r.persist=await at(input).inputValue();
  await at(input).fill('zzzz0000');r.empty=await down('#msvProt [data-csv]','empty-en.csv');r.emptyJson=await down('#msvJson','empty-en.json');
  await click('#fLang [data-v=de]');await p.waitForFunction(()=>document.documentElement.lang==='de');r.lang=await p.title();
 });
 await step('language',async r=>{
  await open(1366,768);r.pages=[];
  for(const entry of modules){
   await go(entry.id+'?lang=en',entry.id===modules[0].id);
   r.pages.push(await p.evaluate(()=>[document.documentElement.lang,document.title,document.querySelector('.sb-link[aria-current]')?.innerText,document.querySelector('#fLang [aria-pressed=true]')?.dataset.v,document.querySelectorAll('.errbox').length]));
  }
  await go('fahrplanaenderungen?tab=quality&lang=en');r.tt=await at('#ttTab').evaluate(e=>e.innerText.slice(0,125));
  await go('erreichbarkeit?tab=quality&lang=en');r.acc=await at('#accTab').evaluate(e=>e.innerText.slice(0,125));r.errors=errors;
 });
 await step('retry',async r=>{
  await open(390,844);fault='acc';await go('erreichbarkeit');
  r.alert=await at('[role=alert]').innerText();fault='';await click('[data-retry]');await at('#accFilters').waitFor();
  r.recovered=await p.title();r.requests=requests.filter(x=>x.file==='acc/acc.json');
  await open(390,844);fault='empty';await go('erreichbarkeit');r.empty=await at('#accTab [role=status]').innerText();
  await open(390,844);fault='bad';await go('erreichbarkeit');r.invalid=await at('[role=alert]').innerText();
  await open(390,844);fault='boot';await p.goto(base+'index.html#/berichte');await at('[data-retry]').waitFor();fault='';await click('[data-retry]');await at('#rpSheet').waitFor();r.boot=await p.title();
 });
 await step('async',async r=>{
  await open(1366,768);await go('methodik');fault='late';
  const req=p.waitForRequest('**/msv/msv.json');
  await p.evaluate(()=>location.hash='#/quellenabgleich');await req;await go('berichte');await wait(1050);
  r.end=await f();r.report=await at('#rpSheet').isVisible();r.msv=await p.locator('#msvBody').count();
  fault='';await go('abdeckung');await middle('#abDay');
  r.values=await p.evaluate(()=>{
   const values=[...document.querySelectorAll('#abDayValues tbody tr')].map(tr=>[...tr.querySelectorAll('td')].map(td=>td.textContent));
   const chart=document.querySelector('#abDay').data;
   return values.flatMap((row,i)=>row.map((v,k)=>[v,chart?.[k]?.y[i]]));
  });
  await p.evaluate(()=>{window.__oldMap=document.querySelector('.map');window.__oldChart=document.querySelector('#abDay')});
  await go('methodik');await wait(320);
  r.purged=await p.evaluate(()=>[window.__oldMap,window.__oldChart].map(e=>[!e.isConnected,!e._fullLayout]));
  await go('szenario');await at('#simCase').selectOption({index:1});await go('methodik');await wait(600);r.simLeft=await p.title();r.errors=errors;
 });
 await step('scenario',async r=>{
  await open(1366,768);await go('szenario');r.cases=[];
  for(const id of ['nd_sonntag','gem_takt']){
    await at('#simCase').selectOption(id);
    await p.waitForFunction(id=>document.querySelector('#simCase')?.value===id&&!document.querySelector('#simKpis.busy'),id);
    await p.waitForFunction(()=>document.querySelectorAll('#simKpis .sim-kpi').length>5);
    await wait(850);r.cases.push([id,await at('#simKpis').innerText()]);await shot('probe/'+id);
  }
  r.requests=requests.filter(x=>x.file.includes('ingobility_sim'));r.errors=errors;
 });
}
