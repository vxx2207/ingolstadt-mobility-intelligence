module.exports=function inspect(deep){
 const q=s=>[...document.querySelectorAll(s)],vis=e=>e.getClientRects().length&&e.getBoundingClientRect().width>0&&getComputedStyle(e).visibility==='visible'&&!e.closest('[inert]'),bb=e=>e.getBoundingClientRect(),txt=e=>e.innerText?.trim().replace(/\s+/g,' ').slice(0,68)||e.getAttribute('aria-label')||'',id=e=>e.id||e.tagName+'.'+String(e.className).split(' ').slice(0,2).join('.');
 const main=document.querySelector('main'),all=q('button, a[href],select,input, [tabindex="0"],summary').filter(vis),nv=q('.sb-link').filter(vis),above=e=>bb(e).top>=0&&bb(e).bottom<=innerHeight;
 const pos=e=>[id(e),txt(e),Math.round(bb(e).left),Math.round(bb(e).right),Math.round(bb(e).top)];
 const clips=[],scrolls=[],tiny=[],small=[],colors={},sizes={},typo={},dupes=[],ids=new Set(),refs=[];
 for(let e of q('main *,#topbar *,header.top *,#sidebar *')){
  if(e.id){if(ids.has(e.id))dupes.push(e.id);ids.add(e.id)}
  for(const a of ['aria-controls','aria-labelledby','aria-describedby'])if(e.hasAttribute(a))for(let v of e.getAttribute(a).split(' '))if(!document.getElementById(v))refs.push([id(e),a,v]);
  if(e.namespaceURI!=='http://www.w3.org/1999/xhtml'||e.closest('.js-plotly-plot, .sr-only')||e.matches('option,br,input')||!e.clientWidth||e.scrollWidth-e.clientWidth<3||!vis(e))continue;
  const css=getComputedStyle(e),d=[id(e),txt(e),e.clientWidth,e.scrollWidth,css.overflowX];
  if(['auto','scroll'].includes(css.overflowX))scrolls.push(d);else if(['hidden','clip'].includes(css.overflowX))clips.push(d)
 }
 for(let e of all){const r=bb(e);if(r.height<23.99||r.width<23.99)tiny.push([id(e),txt(e),Math.round(r.width),Math.round(r.height)]);if(e.tagName==='BUTTON')sizes[Math.round(r.height)]=(sizes[Math.round(r.height)]||0)+1}
 if(deep){
  const rgb=s=>s.match(/[\d.]+/g)?.map(Number),lum=c=>c.slice(0,3).reduce((a,v,i)=>a+[.2126,.7152,.0722][i]*(v<=10?v/3294.6:((v/255+.055)/1.055)**2.4),0);
  for(const e of q('main *,#sidebar *,#topbar *,header.top *')){
   if(e.namespaceURI!=='http://www.w3.org/1999/xhtml'||e.matches('option,script,style')||e.closest('.js-plotly-plot,.sr-only')||![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())||!vis(e))continue;
   const css=getComputedStyle(e),fs=parseFloat(css.fontSize);typo[fs]=(typo[fs]||0)+1;
   if(fs<12&&small.length<5)small.push([txt(e),fs]);
   const fg=rgb(css.color);if(!fg||fg.length!==3)continue;
   let bg=null;
   for(let a=e;a;a=a.parentElement){let s=getComputedStyle(a);if(s.opacity!=='1'||s.backgroundImage!=='none'){bg=null;break}const c=rgb(s.backgroundColor);if(c&&c.length===3){bg=c;break}if(c?.[3])break}
   if(!bg)continue;
   const v=(lum(fg)+.05)/(lum(bg)+.05),ratio=Math.max(v,1/v),min=fs>=24||(+css.fontWeight>=700&&fs>=18.67)?3:4.5;
   let k=[fg.join('/'),bg.join('/'),min].join(' ');
   if(!colors[k])colors[k]={fg,bg,min,ratio:+ratio.toFixed(3),count:0,sample:[id(e),txt(e),fs]};colors[k].count++
  }
 }
 const th=q('main th[data-sort]'),ts=q('main table'),tips=q('main .tip').filter(vis),nav=document.querySelector('.sb-nav');
 return {title:document.title,active:document.querySelector('.sb-link[aria-current]')?.dataset.id||null,h1:q('h1').map(txt),headings:q('main h1,main h2,main h3,main h4').filter(vis).length,layout:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight,topbar:Math.round(document.querySelector('header')?.getBoundingClientRect().height||0),mainWords:main.innerText.trim().split(/\s+/).length,mainTabStops:all.filter(e=>main.contains(e)&&e.tabIndex>=0).length,
 outside:all.filter(e=>!e.matches('.skip')&&!e.closest('.tbl-scroll,.tabs-bar,.js-plotly-plot')&&(bb(e).left<-1||bb(e).right>innerWidth+1)).slice(0,14).map(pos),
 visibleNav:nv.filter(e=>above(e)&&bb(e).bottom<=bb(nav).bottom&&bb(e).top>=bb(nav).top).length,navCut:nv.filter(e=>e.querySelector('.lbl').scrollWidth>e.querySelector('.lbl').clientWidth+1).map(txt),
 cards:q('main .card').filter(vis).length,buttons:sizes,clips:clips.slice(0,20),scrolls:scrolls.slice(0,20),tiny:tiny.length,tinyExamples:tiny.slice(0,5),dupes,refs:refs.slice(0,15),tips:tips.length,tipRefs:tips.filter(e=>e.hasAttribute('aria-describedby')).length,tables:ts.length,tableNames:ts.filter(e=>e.matches('[aria-label],[aria-labelledby]')||e.caption).length,sortable:th.length,rowKeys:q('tr[tabindex="0"]').length,tablist:q('[role=tablist]').map(e=>[e.id,e.getAttribute('aria-label')]),chart:q('main .chart').map(e=>[e.id,e.getAttribute('role'),e.getAttribute('aria-label')]),maps:q('main .map').map(e=>[e.id,e.getAttribute('aria-label'),e.querySelectorAll('canvas').length]),csv:q('[data-csv]').length,small,typo,colors:Object.values(colors),alerts:q('.errbox, [role=alert]').map(txt).slice(0,4)};
}
