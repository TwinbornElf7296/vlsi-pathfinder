{
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const main=$('#main');
const D={};
const KEY='vlsi-pathfinder-v1';
const st={done:{},marks:{},have:{},checks:{},assess:null,plan:null,pf:{}};
try{Object.assign(st,JSON.parse(localStorage.getItem(KEY))||{})}catch(e){}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(st))}catch(e){}};
const ORDER=['found','rtl','dv','fpga','pd','sta','dft','ams','layout','psv'];
const ROLES=ORDER.slice(1);
const today=()=>{const d=new Date();d.setHours(0,0,0,0);return d};
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const parseDay=s=>{const [y,m,d]=String(s).split('-').map(Number);return new Date(y,(m||1)-1,d||1)};
let after=[];

async function load(){
  const files=['domains-a','domains-b','projects','resources','careers','chip','glossary','compare'];
  let n=0;const prog=$('#prog');
  const out=await Promise.all(files.map(f=>fetch('data/'+f+'.json').then(r=>{if(!r.ok)throw new Error(f);return r.json()}).then(j=>{n++;if(prog)prog.textContent=`Loaded ${n} of ${files.length} data files…`;return j})));
  const [a,b,projects,resources,careers,chip,glossary,compare]=out;
  D.domains=[...a,...b].sort((x,y)=>ORDER.indexOf(x.id)-ORDER.indexOf(y.id));
  D.dom=Object.fromEntries(D.domains.map(d=>[d.id,d]));
  D.ms={};D.domains.forEach(d=>d.milestones.forEach((m,i)=>{m.dom=d.id;m.idx=i;D.ms[m.id]=m}));
  D.projects=projects;D.proj=Object.fromEntries(projects.map(p=>[p.id,p]));
  D.res=Object.fromEntries(resources.map(r=>[r.id,r]));
  D.car=careers;D.chip=chip;D.glossary=glossary;D.compare=compare;
}

/* ---------- small helpers ---------- */
const dn=id=>D.dom[id]?.name||id;
const short=id=>D.dom[id]?.abbr||id;
const tag=(t,c='')=>`<span class="tag ${c}">${esc(t)}</span>`;
const costTag=c=>tag(c==='free'?'Free':c==='paid'?'Paid':'University access',c==='free'?'':'st-unverified');
const msLink=id=>{const m=D.ms[id];if(!m)return esc(id);return `<a href="#ms-${esc(id)}">${esc(m.title)}</a>${st.done[id]?' '+tag('done','st-open'):''}`};
const starBtn=id=>`<button class="star" data-mark="${esc(id)}" aria-pressed="${!!st.marks[id]}">${st.marks[id]?'Saved':'Save'}</button>`;
const resLink=id=>{const r=D.res[id];if(!r)return '';return `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title)}</a> ${costTag(r.cost)}`};
const srcList=a=>a&&a.length?`<ul class="src">${a.map(s=>`<li><a href="${esc(s.u)}" target="_blank" rel="noopener">${esc(s.t)}</a></li>`).join('')}</ul>`:'';
const ul=a=>`<ul>${(a||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`;
const domOpts=(sel,withFound=false,any=false)=>(any?`<option value="">All roles</option>`:'')+D.domains.filter(d=>withFound||!d.foundation).map(d=>`<option value="${d.id}" ${d.id===sel?'selected':''}>${esc(d.name)}</option>`).join('');
const progressOf=d=>{const t=d.milestones.length,c=d.milestones.filter(m=>st.done[m.id]).length;return [c,t]};

/* ---------- glossary: define acronyms on first use per page ---------- */
function glossify(root){
  const map=Object.fromEntries(D.glossary);
  const re=new RegExp('\\b('+D.glossary.map(t=>t[0]).join('|')+')\\b','g');
  const seen=new Set();
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement.closest('a,button,abbr,code,script,style,select,option,canvas,h1,.brand')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
  const nodes=[];while(w.nextNode())nodes.push(w.currentNode);
  for(const node of nodes){
    let n=node;
    while(n){
      re.lastIndex=0;let m,hit=null;
      while((m=re.exec(n.nodeValue))){if(!seen.has(m[1])){hit=m;break}}
      if(!hit)break;
      seen.add(hit[1]);
      const mid=n.splitText(hit.index);const rest=mid.splitText(hit[1].length);
      const ab=document.createElement('abbr');ab.title=map[hit[1]];ab.textContent=hit[1];mid.replaceWith(ab);n=rest;
    }
  }
}

/* ---------- 3D chip renderer (canvas, no libraries) ---------- */
const SH={cpu:'CPU',npu:'AI / GPU',test:'Test',adc:'ADC',noc:'Interconnect',sram:'SRAM',ddr:'DDR',pll:'PLL',pmu:'Power',serdes:'SerDes'};
function shade(hex,f){const n=parseInt(hex.slice(1),16);const r=Math.round(((n>>16)&255)*f),g=Math.round(((n>>8)&255)*f),b=Math.round((n&255)*f);return `rgb(${r},${g},${b})`}
function makeChip(cv,o={}){
  const ctx=cv.getContext('2d');const B=D.chip.blocks;
  let yaw=-0.55,pitch=0.9,zoom=1,sel=o.sel||null,role=o.role||null,hover=null,paths=[],W=0,H=0,dpr=1,auto=!!o.auto;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;if(reduce)auto=false;
  const P=(x,y,z)=>{x-=6;y-=6;const c=Math.cos(yaw),s=Math.sin(yaw);const xr=x*c-y*s,yr=x*s+y*c;const cp=Math.cos(pitch),sp=Math.sin(pitch);const Y=yr*cp-z*sp,dep=yr*sp+z*cp;const f=30/(30-dep);const k=Math.min(W,H)/15.5*zoom;return [W/2+xr*k*f,H/2+Y*k*f+H*.04,dep]};
  function boxFaces(x0,y0,w,d,z0,h){const x1=x0+w,y1=y0+d,z1=z0+h;
    return {sides:[[[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]],[[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]],[[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[x1,y0,z1]],[[x0,y0,z0],[x0,y1,z0],[x0,y1,z1],[x0,y0,z1]]],top:[[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],c:[x0+w/2,y0+d/2,z1]}}
  function poly(pts,fill,stroke,lw){const p=new Path2D();pts.forEach((q,i)=>{const s=P(...q);i?p.lineTo(s[0],s[1]):p.moveTo(s[0],s[1])});p.closePath();ctx.fillStyle=fill;ctx.fill(p);if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=lw||1;ctx.stroke(p)}return p}
  const depth=pts=>pts.reduce((a,q)=>a+P(...q)[2],0)/pts.length;
  function draw(){
    if(!W)return;ctx.clearRect(0,0,W,H);paths=[];
    const dark=matchMedia('(prefers-color-scheme: dark)').matches&&document.documentElement.dataset.theme!=='light'||document.documentElement.dataset.theme==='dark';
    const base=boxFaces(0,0,12,12,0,0.3);
    base.sides.sort((a,b)=>depth(a)-depth(b)).forEach(f=>poly(f,dark?'#1c2440':'#9aa6c8'));
    poly(base.top,dark?'#222b4a':'#c9d2ec',dark?'#3a4670':'#8f9cc4');
    const order=B.map(b=>({b,f:boxFaces(b.x,b.y,b.w,b.d,0.3,b.h)})).sort((p,q)=>P(...p.f.c)[2]-P(...q.f.c)[2]);
    for(const {b,f} of order){
      const on=!role||b.roles[role];const col=on?b.c:(dark?'#3a425e':'#b9c0d3');
      ctx.globalAlpha=on?1:.55;
      const ps=[];
      f.sides.sort((p,q)=>depth(p)-depth(q)).forEach((s,i)=>ps.push(poly(s,shade(col.startsWith('#')?col:'#888888',0.62+0.1*i))));
      const isSel=sel===b.id,isHov=hover===b.id;
      ps.push(poly(f.top,col,isSel?(dark?'#ffffff':'#0b0d12'):isHov?'#ffffff':'rgba(0,0,0,.25)',isSel?3:isHov?2:1));
      ctx.globalAlpha=1;
      paths.push({id:b.id,ps});
      const c=P(...f.c);const fs=Math.max(11,Math.min(14,12*zoom));
      ctx.font=`600 ${fs}px Inter,sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.lineWidth=3;ctx.strokeStyle='rgba(0,0,0,.55)';ctx.strokeText(SH[b.id]||b.id,c[0],c[1]);ctx.fillStyle='#fff';ctx.fillText(SH[b.id]||b.id,c[0],c[1]);
    }
  }
  function pick(x,y){for(let i=paths.length-1;i>=0;i--){for(const p of paths[i].ps){if(ctx.isPointInPath(p,x*dpr,y*dpr))return paths[i].id}}return null}
  const ro=new ResizeObserver(()=>{const r=cv.getBoundingClientRect();dpr=Math.min(2,devicePixelRatio||1);W=r.width;H=r.height;cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);draw()});
  ro.observe(cv);
  const pts=new Map();let moved=0,lastD=0;
  cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);moved=0;auto=false;cv.style.cursor='grabbing'});
  cv.addEventListener('pointermove',e=>{
    const r=cv.getBoundingClientRect();
    if(!pts.has(e.pointerId)){const h=pick(e.clientX-r.left,e.clientY-r.top);if(h!==hover){hover=h;cv.style.cursor=h?'pointer':'grab';draw()}return}
    const [px,py]=pts.get(e.pointerId);const dx=e.clientX-px,dy=e.clientY-py;pts.set(e.pointerId,[e.clientX,e.clientY]);
    if(pts.size===2){const [a,b]=[...pts.values()];const d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(lastD)zoom=Math.max(.6,Math.min(2.4,zoom*d/lastD));lastD=d;moved+=5;draw();return}
    moved+=Math.abs(dx)+Math.abs(dy);yaw+=dx*.008;pitch=Math.max(.2,Math.min(1.35,pitch-dy*.006));draw()});
  const up=e=>{const r=cv.getBoundingClientRect();if(pts.size===1&&moved<6){const id=pick(e.clientX-r.left,e.clientY-r.top);if(id){sel=id;draw();o.onSelect&&o.onSelect(id)}}pts.delete(e.pointerId);if(pts.size<2)lastD=0;cv.style.cursor='grab'};
  cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',e=>{pts.delete(e.pointerId);lastD=0});
  if(o.zoomable!==false)cv.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(.6,Math.min(2.4,zoom*Math.exp(-e.deltaY*.0012)));draw()},{passive:false});
  cv.addEventListener('keydown',e=>{const k=e.key;let h=1;
    if(k==='ArrowLeft')yaw-=.15;else if(k==='ArrowRight')yaw+=.15;else if(k==='ArrowUp')pitch=Math.max(.2,pitch-.1);else if(k==='ArrowDown')pitch=Math.min(1.35,pitch+.1);
    else if(k==='+'||k==='=')zoom=Math.min(2.4,zoom*1.15);else if(k==='-')zoom=Math.max(.6,zoom/1.15);
    else if(k==='n'||k==='N'){const i=B.findIndex(b=>b.id===sel);sel=B[(i+1)%B.length].id;o.onSelect&&o.onSelect(sel)}else h=0;
    if(h){e.preventDefault();auto=false;draw()}});
  function tick(){if(!cv.isConnected){ro.disconnect();return}if(auto){yaw+=.003;draw()}requestAnimationFrame(tick)}
  requestAnimationFrame(tick);
  return {select(id){sel=id;draw()},follow(r){role=r||null;draw()},rot(d){yaw+=d;auto=false;draw()},tilt(d){pitch=Math.max(.2,Math.min(1.35,pitch+d));draw()},zoom(f){zoom=Math.max(.6,Math.min(2.4,zoom*f));draw()},reset(){yaw=-.55;pitch=.9;zoom=1;draw()}};
}

/* ---------- views ---------- */
const V={};

V.home=()=>{
  const a=st.assess;
  after.push(()=>{const cv=$('#heroChip');if(cv)makeChip(cv,{auto:true,zoomable:false,onSelect:id=>{location.hash='chip';setTimeout(()=>window.__chipSel&&window.__chipSel(id),50)}})});
  return `<section class="hero">
  <div><h1>Find your next step into chip design</h1>
  <p>For ECE and VLSI students in India and beyond: see what each semiconductor role really does, find the first skill you're missing, and pick a project that proves it — with free tools and sources you can check.</p>
  <div class="entry">
    <a href="#roles"><b>Explore VLSI roles</b>Compare nine roles: what engineers receive, decide and deliver.</a>
    <a href="#skills"><b>Find my next skill</b>Answer short "Can you do this?" checks to find your first gap.</a>
    <a href="#projects"><b>Choose a project</b>Filter by role, time and tools; see what makes a project credible.</a>
  </div>
  <p class="small">Not sure where you stand? <a href="#assess">Take the 2-minute check</a> — optional, nothing leaves your browser.</p>
  </div>
  <figure class="chipwrap" style="height:min(56vh,460px);margin:0"><canvas id="heroChip" class="chip" aria-label="Rotating 3D model of a system-on-chip. Click a block to open the chip explorer." role="img"></canvas>
  <figcaption class="tiny muted" style="position:absolute;left:12px;bottom:8px">Conceptual chip — click a block to see which engineers work on it</figcaption></figure>
  </section>
  ${a?`<section class="band"><h2>Your starting point</h2><p>Based on your check: begin <b>${esc(dn(a.rec.dom))}</b> with ${msLink(a.rec.start)}.</p><div class="row"><a class="btn" href="#ms-${esc(a.rec.start)}">Open this milestone</a><a class="btn ghost" href="#plan">Build my weekly plan</a><a class="btn ghost" href="#assess">Redo the check</a></div></section>`:''}
  <section class="band"><h2>Nine roles, one chip</h2><p class="muted">Every role works on the same chip at a different stage. Start anywhere.</p>
  <div class="grid">${D.domains.filter(d=>!d.foundation).map(d=>{const [c,t]=progressOf(d);return `<div class="card"><h3><a href="#role-${d.id}">${esc(d.name)}</a></h3><p class="small">${esc(d.tagline)}</p><div class="row small"><a href="#role-${d.id}">What they do</a><a href="#skills-${d.id}">Roadmap</a>${c?tag(`${c}/${t} milestones done`,'st-open'):''}</div></div>`}).join('')}</div></section>
  <section><h2>How to use this in your first visit</h2><ol class="steps">
  <li><b>Pick a role to explore.</b> Read what the engineer actually receives and delivers; compare similar-sounding roles side by side.</li>
  <li><b>Find your first gap.</b> Answer five "Can you do this?" checks on that role's roadmap.</li>
  <li><b>Do this week's milestone.</b> Each one names one starting resource, an exercise, free tools and how to know you understand it.</li>
  <li><b>Keep the evidence.</b> A waveform, report or write-up you can show and explain — that's your tangible progress.</li></ol>
  <p class="small muted">New to hardware description languages? Start with <a href="#skills-found">Shared foundations</a>.</p></section>`;
};

V.roles=()=>{
  const fams=[...new Set(D.domains.filter(d=>!d.foundation).map(d=>d.family))];
  return `<h1>Explore VLSI roles</h1><p>Nine common entry points into the semiconductor industry. Each page explains what the work involves, what transfers from your coursework, what postings ask for, and what you can practise on a laptop.</p>
  <h2>Compare roles that sound similar</h2><div class="row">${D.compare.map(c=>`<a class="btn ghost" href="#compare-${c.a}-${c.b}">${esc(short(c.a))} vs ${esc(short(c.b))}</a>`).join('')}<a class="btn ghost" href="#compare-rtl-pd">Pick any two</a></div>
  ${fams.map(f=>`<section><h2 style="margin-top:28px">${esc(f)}</h2><div class="grid">${D.domains.filter(d=>d.family===f).map(d=>`<div class="card"><h3><a href="#role-${d.id}">${esc(d.name)}</a></h3><p class="small">${esc(d.tagline)}</p><p class="tiny muted">Also called: ${esc(d.aka.slice(0,3).join(' · '))}</p><div class="row small"><a href="#role-${d.id}">Role details</a><a href="#skills-${d.id}">Roadmap</a><a href="#prep-${d.id}">OT prep</a></div></div>`).join('')}</div></section>`).join('')}
  <div class="note small">Starting from zero? Every digital role assumes the <a href="#skills-found">shared foundations</a>: FSMs, a first HDL, timing basics and scripting.</div>`;
};

V.role=id=>{
  const d=D.dom[id];if(!d)return V.roles();
  if(d.foundation)return V.skills(id);
  const cmp=D.compare.filter(c=>c.a===id||c.b===id);
  const projs=D.projects.filter(p=>p.domains.includes(id));
  const posts=D.car.postings.filter(p=>p.dom.includes(id));
  return `<p class="small"><a href="#roles">Roles</a> / ${esc(d.family)}</p><h1>${esc(d.name)}</h1><p style="font-size:18px">${esc(d.tagline)}</p>
  <p><b>Job titles and search keywords:</b> ${d.aka.map(a=>tag(a)).join('')}</p>
  <div class="row"><a class="btn" href="#skills-${id}">Start the roadmap</a><a class="btn ghost" href="#chip-${id}">See where this role works on a chip</a><a class="btn ghost" href="#prep-${id}">OT &amp; interview prep</a></div>
  <section class="band"><h2>What the work looks like</h2><dl class="kv">
  <dt>Receives</dt><dd>${esc(d.work.inputs)}</dd><dt>Decides</dt><dd>${esc(d.work.decisions)}</dd><dt>Delivers</dt><dd>${esc(d.work.outputs)}</dd><dt>Who uses it</dt><dd>${esc(d.work.users)}</dd></dl></section>
  <div class="g2"><section><h2>From coursework to the job</h2><h4>Subjects that transfer directly</h4>${ul(d.transfers)}<h4>Where courses stop short</h4><p>${esc(d.gap)}</p></section>
  <section><h2>Laptop or lab?</h2><h4>Practise with a laptop and free tools</h4>${ul(d.access.laptop)}<h4>Needs a university lab, licence or company access</h4>${ul(d.access.lab)}</section></div>
  <section><h2>What entry-level postings ask for</h2><div class="g2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))">
  <div class="card"><h4>Repeatedly required</h4>${ul(d.skills.core)}</div><div class="card"><h4>Often "preferred"</h4>${ul(d.skills.preferred)}</div><div class="card"><h4>Usually for experienced hires</h4>${ul(d.skills.senior)}</div></div>
  <p class="small muted" style="margin-top:10px">Summarised from postings found on 17 December 2026 — small sample, labelled by status and location:</p>${srcList(d.skillsSource)}</section>
  <div class="g2"><section><h2>Evidence to show</h2>${ul(d.evidence)}</section><section><h2>Overlaps</h2><p>${esc(d.overlaps)}</p>${cmp.map(c=>`<p><a href="#compare-${c.a}-${c.b}">Compare ${esc(short(c.a))} with ${esc(short(c.b))}</a></p>`).join('')}</section></div>
  <section><h2>Projects for this role</h2><div class="grid">${projs.map(projCard).join('')}</div></section>
  ${posts.length?`<section><h2>Postings that show what employers ask for</h2>${postTable(posts)}<p class="small"><a href="#careers">All employers and timelines</a></p></section>`:''}`;
};

V.compare=arg=>{
  const [a='rtl',b='dv']=(arg||'').split('-');const A=D.dom[a]||D.dom.rtl,B=D.dom[b]||D.dom.dv;
  const note=D.compare.find(c=>(c.a===A.id&&c.b===B.id)||(c.a===B.id&&c.b===A.id));
  const rows=[['In one line',d=>esc(d.tagline)],['Receives',d=>esc(d.work.inputs)],['Decides',d=>esc(d.work.decisions)],['Delivers',d=>esc(d.work.outputs)],['Core skills',d=>ul(d.skills.core)],['Laptop practice',d=>ul(d.access.laptop)],['Needs lab or licence',d=>ul(d.access.lab)],['Evidence',d=>ul(d.evidence)],['Job titles',d=>esc(d.aka.join(', '))],['First milestone',d=>msLink(d.milestones[0].id)]];
  after.push(()=>{const go=()=>location.hash=`compare-${$('#ca').value}-${$('#cb').value}`;$('#ca').onchange=go;$('#cb').onchange=go});
  const flip=note&&note.a!==A.id;
  return `<p class="small"><a href="#roles">Roles</a> / Compare</p><h1>${esc(A.name)} vs ${esc(B.name)}</h1>
  <div class="row"><label>Role A <select id="ca">${domOpts(A.id)}</select></label><label>Role B <select id="cb">${domOpts(B.id)}</select></label></div>
  ${note?`<div class="note"><p><b>The key difference.</b> ${esc(note.diff)}</p><p>${esc(flip?note.chooseB:note.chooseA)}</p><p>${esc(flip?note.chooseA:note.chooseB)}</p></div>`:''}
  <div class="scroll"><table class="cmp"><thead><tr><th></th><th><a href="#role-${A.id}">${esc(A.name)}</a></th><th><a href="#role-${B.id}">${esc(B.name)}</a></th></tr></thead><tbody>
  ${rows.map(([l,f])=>`<tr><th scope="row">${l}</th><td>${f(A)}</td><td>${f(B)}</td></tr>`).join('')}</tbody></table></div>
  <p class="small">Already have a project? See how <a href="#project-fifo">one FIFO design becomes an RTL, verification or physical-design portfolio</a>.</p>`;
};

function firstGap(d){
  const ans=st.checks[d.id]||{};
  for(let i=0;i<d.checks.length;i++){if(ans[i]!=='yes')return {i,answered:ans[i]==='no'}}
  return null;
}
V.skills=id=>{
  if(!id||!D.dom[id])return `<h1>Find my next skill</h1><p>Pick a role. You'll answer up to six short "Can you do this?" checks; the first "Not yet" is the milestone worth working on first.</p>
  <p class="small">Not sure which role? <a href="#assess">Take the 2-minute check</a> or <a href="#roles">explore roles</a> first.</p>
  <div class="grid">${D.domains.map(d=>{const [c,t]=progressOf(d);return `<a class="card" style="text-decoration:none;color:inherit" href="#skills-${d.id}"><h3 style="color:var(--co)">${esc(d.name)}</h3><p class="small">${d.foundation?'Start here if you have never written HDL or simulated a circuit.':esc(d.tagline)}</p><div class="bars"><div class="b" style="width:${t?c/t*100:0}%"></div></div><span class="tiny muted">${c} of ${t} milestones done</span></a>`}).join('')}</div>`;
  const d=D.dom[id];const ans=st.checks[id]||{};const g=firstGap(d);
  const gapMs=g?d.checks[g.i].m:null;const open=V._open||gapMs;
  V._open=null;
  const [c,t]=progressOf(d);
  return `<p class="small"><a href="#skills">Next skill</a> / ${esc(d.name)}</p><h1>${esc(d.name)} roadmap</h1>
  <p>${esc(d.tagline)}</p>${d.foundation?'':`<p class="small"><a href="#role-${id}">What this role does</a> · <a href="#prep-${id}">OT &amp; interview prep</a> · <a href="#projects" data-pfdom="${id}">Projects</a></p>`}
  <section class="band"><h2>Can you do this?</h2><p class="small muted">Answer honestly — "Yes" means you could do it today without a tutorial. Your answers stay in this browser.</p>
  <ol style="padding-left:20px">${d.checks.map((q,i)=>`<li style="margin:10px 0"><p style="margin:0 0 6px">${esc(q.q)}</p><div class="row"><button class="sm ${ans[i]==='yes'?'':'ghost'}" data-check="${id}|${i}|yes" aria-pressed="${ans[i]==='yes'}">Yes</button><button class="sm ${ans[i]==='no'?'':'ghost'}" data-check="${id}|${i}|no" aria-pressed="${ans[i]==='no'}">Not yet</button><span class="tiny muted">→ ${esc(D.ms[q.m]?.title||'')}</span></div></li>`).join('')}</ol>
  ${g?(g.answered||Object.keys(ans).length?`<div class="note"><b>Your first gap:</b> ${msLink(gapMs)}. It's highlighted and open below.</div>`:''):`<div class="note"><b>You answered yes to every check.</b> Go straight to a portfolio project: ${D.projects.filter(p=>p.domains.includes(id)&&p.level!=='beginner').slice(0,2).map(p=>`<a href="#project-${p.id}">${esc(p.title)}</a>`).join(' or ')}.</div>`}
  </section>
  <h2>Milestones <span class="tiny muted">${c} of ${t} done</span></h2>
  ${d.milestones.map((m,i)=>msBlock(m,i,m.id===gapMs,m.id===open)).join('')}
  ${d.mini?`<div class="note"><b>Short on time?</b> ${esc(d.mini)}</div>`:''}
  ${d.projects?`<h2>Projects that use these skills</h2><div class="grid">${d.projects.map(p=>D.proj[p]).filter(Boolean).map(projCard).join('')}</div>`:''}`;
};
function msBlock(m,i,isGap,isOpen){
  const pre=[...(m.pre||[]).map(p=>`${msLink(p)}${st.done[p]?'':' <span class="tiny muted">(not done yet)</span>'}`),m.preText?esc(m.preText):''].filter(Boolean);
  const nextTxt=D.ms[m.next]?msLink(m.next):esc(m.next);
  const L=m.learn;
  return `<details class="ms ${st.done[m.id]?'done':''} ${isGap?'gap':''}" id="m-${m.id}" ${isOpen?'open':''}><summary><span class="num">${i+1}</span><span><b>${esc(m.title)}</b><br><span class="tiny muted">About ${m.hrs} hours${isGap?' · your first gap':''}${st.done[m.id]?' · done':''}</span></span></summary>
  <div class="body"><table class="qa stack"><tbody>
  <tr><th scope="row">Why am I learning this?</th><td>${esc(m.why)}</td></tr>
  <tr><th scope="row">What should I know first?</th><td>${pre.length?pre.join('<br>'):'Nothing beyond your coursework.'}</td></tr>
  <tr><th scope="row">Where should I learn it?</th><td><b>Start with:</b> ${resLink(L.r)} ${starBtn(L.r)}<br><b>Section:</b> ${esc(L.sec)}<br><b>Use it for:</b> ${esc(L.use)}${m.alt&&m.alt.length?`<br><span class="small"><b>Alternatives:</b> ${m.alt.map(r=>D.res[r]?`<a href="${esc(D.res[r].url)}" target="_blank" rel="noopener">${esc(D.res[r].title)}</a> (${esc(D.res[r].cost)})`:'').join('; ')}</span>`:''}</td></tr>
  <tr><th scope="row">How do I practise?</th><td>${esc(m.practice.task)}<br><b>Tools:</b> ${esc(m.practice.tools)}<br><b>Accessible setup:</b> ${esc(m.practice.setup)}</td></tr>
  <tr><th scope="row">How do I know I understand it?</th><td>${esc(m.check)}</td></tr>
  <tr><th scope="row">What comes next?</th><td>${nextTxt}</td></tr>
  </tbody></table>
  <label style="margin-top:10px"><input type="checkbox" data-done="${m.id}" ${st.done[m.id]?'checked':''}> I've completed this and can show the result</label></div></details>`;
}

function projCard(p){
  const pre=(p.prereq||[]).every(x=>st.done[x]);
  return `<div class="card"><h3><a href="#project-${p.id}">${esc(p.title)}</a></h3><div>${tag(p.level)}${tag('~'+p.hours+' h')}${tag(p.access==='laptop'?'Laptop only':p.access==='board'?'Needs a board':'Licence')}${pre?tag('Prerequisites done','st-open'):''}</div><p class="small" style="margin-top:8px">${esc(p.problem)}</p><p class="tiny muted">${p.domains.map(short).join(' · ')}</p></div>`;
}
V.projects=()=>{
  const f=st.pf||{};
  let list=D.projects.filter(p=>(!f.dom||p.domains.includes(f.dom))&&(!f.level||p.level===f.level)&&(!f.hrs||p.hours<=+f.hrs)&&(!f.access||f.access==='board'||p.access==='laptop')&&(!f.ready||(p.prereq||[]).every(x=>st.done[x])));
  const lv={beginner:0,intermediate:1,advanced:2};list.sort((a,b)=>lv[a.level]-lv[b.level]||a.hours-b.hours);
  after.push(()=>{['fdom','flevel','fhrs','faccess'].forEach(i=>$('#'+i).onchange=e=>{st.pf[e.target.dataset.k]=e.target.value;save();rerender()});$('#fready').onchange=e=>{st.pf.ready=e.target.checked;save();rerender()}});
  return `<h1>Choose a project</h1><p>Every brief states the engineering problem, effort with its assumptions, milestones with a definition of done, a debugging challenge, the evidence to keep and what a reviewer can infer from it.</p>
  <div class="band" style="padding-block:16px"><div class="row">
  <label>Role<br><select id="fdom" data-k="dom">${domOpts(f.dom,true,true)}</select></label>
  <label>Difficulty<br><select id="flevel" data-k="level"><option value="">Any</option>${['beginner','intermediate','advanced'].map(l=>`<option ${f.level===l?'selected':''}>${l}</option>`).join('')}</select></label>
  <label>Time I have<br><select id="fhrs" data-k="hrs"><option value="">Any</option>${[15,30,50].map(h=>`<option value="${h}" ${+f.hrs===h?'selected':''}>Up to ${h} hours</option>`).join('')}</select></label>
  <label>Tool access<br><select id="faccess" data-k="access"><option value="">Any</option><option value="laptop" ${f.access==='laptop'?'selected':''}>Laptop and free tools only</option><option value="board" ${f.access==='board'?'selected':''}>I have an FPGA/MCU board</option></select></label>
  <label style="align-self:end"><input type="checkbox" id="fready" ${f.ready?'checked':''}> Only projects whose prerequisites I've marked done</label></div></div>
  <p class="small muted">${list.length} project${list.length===1?'':'s'}</p><div class="grid">${list.map(projCard).join('')||'<p>No projects match. Loosen a filter.</p>'}</div>
  <div class="note small"><b>Already built something?</b> Open a project close to yours and use "One design, different portfolios" to see what each role expects you to add.</div>`;
};
V.project=id=>{
  const p=D.proj[id];if(!p)return V.projects();
  const lens=Object.keys(p.lenses||{});const cur=V._lens&&lens.includes(V._lens)?V._lens:lens[0];
  return `<p class="small"><a href="#projects">Projects</a> / ${esc(p.level)}</p><h1>${esc(p.title)}</h1>
  <div>${tag(p.level)}${tag('~'+p.hours+' hours')}${p.domains.map(d=>tag(dn(d))).join('')}</div>
  <section class="band"><div class="g2"><div><h2>The engineering problem</h2><p>${esc(p.problem)}</p><p><b>Scope:</b> ${esc(p.scope)}</p></div>
  <div><h2>Before you start</h2><p><b>Prerequisites:</b> ${(p.prereq||[]).map(msLink).join(', ')}</p><p><b>Tools:</b> ${esc(p.tools)}</p><p><b>Effort:</b> about ${p.hours} hours. <span class="small">${esc(p.assumptions)}</span></p></div></div></section>
  <h2>Milestones</h2><ol class="steps">${p.milestones.map(m=>`<li><b>${esc(m.n)}</b><br><span class="small"><b>Deliverable:</b> ${esc(m.d)}<br><b>Done when:</b> ${esc(m.done)}</span></li>`).join('')}</ol>
  <div class="g2"><section><h2>Checking correctness</h2><p>${esc(p.verify)}</p><h4>Edge cases to cover</h4>${ul(p.edge)}</section>
  <section><h2>Debugging challenge</h2><div class="note">${esc(p.debug)}</div><h2>Evidence to keep</h2>${ul(p.evidence)}</section></div>
  <div class="g2"><section><h2>What a reviewer can infer</h2><p>${esc(p.infer)}</p><h4>One extension that shows independent thinking</h4><p>${esc(p.extension)}</p></section>
  <section><h2>Interview questions about your decisions</h2>${ul(p.questions)}</section></div>
  ${lens.length?`<section class="band"><h2>One design, different portfolios</h2><p class="small">The same project tells a different story to each team. Pick the role you're applying for, then tick the evidence you already have — what's left unticked is what your project is missing.</p>
  <div class="tabs" role="tablist">${lens.map(l=>`<button role="tab" class="sm" data-lens="${l}" aria-selected="${l===cur}">${esc(dn(l))}</button>`).join('')}</div>
  ${(()=>{const d=D.dom[cur];const ev=d.evidence||[];const have=ev.filter((e,i)=>st.have[`${id}|${cur}|${i}`]).length;
    return `<div class="card"><p><b>How to present it for ${esc(d.name)}:</b> ${esc(p.lenses[cur])}</p><h4>Evidence ${esc(d.name)} reviewers look for — you have ${have} of ${ev.length}</h4>${ev.map((e,i)=>`<label><input type="checkbox" data-have="${id}|${cur}|${i}" ${st.have[`${id}|${cur}|${i}`]?'checked':''}> ${esc(e)}</label>`).join('')}
    <p class="small" style="margin-top:8px">Next: ${d.milestones.filter(m=>!st.done[m.id]).slice(0,1).map(m=>msLink(m.id)).join('')||'all milestones done'} · <a href="#role-${cur}">role details</a></p></div>`})()}</section>`:''}`;
};

function postTable(posts){
  return `<table class="stack"><thead><tr><th>Employer</th><th>Role</th><th>Location</th><th>Level and requirements</th><th>Status</th></tr></thead><tbody>${posts.map(p=>`<tr><td>${esc(p.co)}</td><td><a href="${esc(p.u)}" target="_blank" rel="noopener">${esc(p.title)}</a></td><td>${esc(p.loc)}</td><td><b>${esc(p.level)}.</b> <span class="small">${esc(p.req)}</span></td><td>${tag({open:'Appeared open',past:'Past posting',unverified:'Unverified',programme:'Recurring programme'}[p.status],'st-'+p.status)}<br><span class="tiny">${esc(p.statusText)}</span></td></tr>`).join('')}</tbody></table>`;
}
V.careers=arg=>{
  const f=V._cf||{dom:arg||'',status:''};
  const posts=D.car.postings.filter(p=>(!f.dom||p.dom.includes(f.dom))&&(!f.status||p.status===f.status));
  const cos=D.car.companies.filter(c=>!f.dom||c.dom.includes(f.dom));
  after.push(()=>{const go=()=>{V._cf={dom:$('#kd').value,status:$('#ks').value};rerender()};$('#kd').onchange=go;$('#ks').onchange=go});
  return `<h1>Roles, employers and hiring timelines</h1>
  <div class="note"><p><b>Checked ${esc(D.car.checked)}.</b> ${esc(D.car.method)}</p></div>
  <div class="row"><label>Role<br><select id="kd">${domOpts(f.dom,false,true)}</select></label><label>Status<br><select id="ks"><option value="">All</option><option value="open" ${f.status==='open'?'selected':''}>Appeared open when checked</option><option value="programme" ${f.status==='programme'?'selected':''}>Recurring programme</option><option value="past" ${f.status==='past'?'selected':''}>Past posting (illustrative)</option><option value="unverified" ${f.status==='unverified'?'selected':''}>Seen, not verified</option></select></label></div>
  <h2>Postings</h2>${posts.length?postTable(posts):'<p>No postings in this filter.</p>'}
  ${f.dom?`<p class="small"><b>Search keywords for ${esc(dn(f.dom))}:</b> ${D.dom[f.dom].aka.map(a=>tag(a)).join('')} — combine with "intern", "new college graduate", "fresher" or "campus".</p>`:''}
  <h2>Employers with evidence of hiring for this work</h2><p class="small muted">Not a complete list. "Evidence" links to the source we used; always apply through the official careers page.</p>
  <div class="grid">${cos.map(c=>`<div class="card"><h3>${esc(c.name)}</h3><p class="small"><b>India sites (as listed on postings):</b> ${esc(c.india)}</p><p class="small">${c.dom.map(d=>tag(short(d))).join('')}</p><p class="small"><a href="${esc(c.careers)}" target="_blank" rel="noopener">Official careers page</a> · <a href="${esc(c.eu)}" target="_blank" rel="noopener">Evidence</a></p><p class="tiny muted">${esc(c.evidence)}</p></div>`).join('')}</div>
  <section class="band"><h2>Hiring timeline</h2><ol class="steps">${D.car.timeline.map(t=>`<li><b>${esc(t.when)}</b> ${tag({'official-recurring':'Official, recurring','official-institute':'Official, one institute','historical':'Historical pattern','news':'News report','pattern':'General pattern'}[t.kind]||t.kind)}<br>${esc(t.what)}${t.u?` <a class="small" href="${esc(t.u)}" target="_blank" rel="noopener">Source</a>`:''}</li>`).join('')}</ol>
  <div class="note"><b>Your campus schedule depends on your placement office.</b> ${esc(D.car.campusNote)}</div></section>
  <h2>What we could not verify</h2>${ul(D.car.noData)}`;
};

V.prep=arg=>{
  const id=D.dom[arg]&&!D.dom[arg].foundation?arg:(V._pd||'rtl');const d=D.dom[id];
  const kind=V._pk||'';
  const qs=D.car.questions.filter(q=>q.dom.includes(id)&&(!kind||q.kind===kind));
  after.push(()=>{$('#pd').onchange=e=>{location.hash='prep-'+e.target.value};$('#pk').onchange=e=>{V._pk=e.target.value;rerender()}});
  return `<h1>OT and interview preparation</h1>
  <p>An online test (OT) screens many applicants quickly with timed questions; a technical interview probes how deeply you understand your own work. Prepare for them differently.</p>
  <div class="note small"><b>General preparation advice, not company-specific.</b> We found no reliable public source for individual companies' OT formats or interview rounds, so nothing here is attributed to a company. For verified hiring information see <a href="#careers">Careers</a>.</div>
  <label>Role <select id="pd">${domOpts(id)}</select></label>
  <div class="g2" style="margin-top:14px"><section class="card"><h2>Online test (OT)</h2><h4>Fundamentals to revise</h4>${ul(d.ot.revise)}<h4>Timed practice sets</h4>${ul(d.ot.timed)}</section>
  <section class="card"><h2>Technical interview</h2><h4>Topics to expect</h4>${ul(d.interview.topics)}<h4>Project decisions to defend</h4>${ul(d.interview.defend)}<p class="small"><a href="#projects">Pick a project</a> so you have decisions of your own to defend.</p></section></div>
  <h2 style="margin-top:28px">Practice questions with worked explanations</h2><p class="small muted">Original questions written for this app. Try first, then open the answer.</p>
  <label>Show <select id="pk"><option value="">OT and interview</option><option value="ot" ${kind==='ot'?'selected':''}>OT-style (timed)</option><option value="interview" ${kind==='interview'?'selected':''}>Interview-style</option></select></label>
  ${qs.map((q,i)=>`<details class="ms"><summary><span class="num">${i+1}</span><span>${tag(q.kind==='ot'?'OT':'Interview')}${tag(q.topic)}<br>${esc(q.q)}</span></summary><div class="body"><p><b>Answer:</b> ${esc(q.a)}</p><p>${esc(q.e)}</p></div></details>`).join('')||'<p>No questions in this filter.</p>'}
  <p class="small"><a href="#plan">Build a day-by-day OT plan</a></p>`;
};

/* ---------- planner ---------- */
function prereqClosure(id){const out=[];const seen=new Set();(function walk(x){const m=D.ms[x];if(!m||seen.has(x))return;seen.add(x);(m.pre||[]).forEach(walk);if(!st.done[x])out.push(x)})(id);return out}
function makePlan(p){
  const d=D.dom[p.dom];const days=Math.max(1,Math.round((parseDay(p.date)-today())/864e5));const hpw=Math.max(1,+p.hpw||7);const hpd=hpw/7;const total=Math.round(days*hpd);
  let h=`<h2>Your plan: ${esc(d.name)}, ${days} day${days===1?'':'s'}, about ${total} hours</h2>`;
  if(p.goal==='ot'){
    const topics=d.ot.revise,timed=d.ot.timed;
    if(days<=21){
      const rev=Math.max(1,Math.floor(days*.55)),mock=Math.min(2,Math.max(0,days-rev-1));const prac=days-rev-mock;
      const rows=[];for(let i=0;i<days;i++){let what;
        if(i<rev){const t=topics[Math.floor(i*topics.length/rev)];what=`<b>Revise:</b> ${esc(t)}. Finish with 2–3 related <a href="#prep-${d.id}">practice questions</a> under time.`}
        else if(i<rev+prac){what=`<b>Timed practice:</b> ${esc(timed[(i-rev)%timed.length])}. Review every mistake and write why.`}
        else what=`<b>Mock test:</b> mix all topics for ${Math.round(hpd*60)} minutes without notes; then redo only wrong answers.`;
        if((i+1)%7===0&&i<days-1)what+=` <b>Plus:</b> rehearse explaining one project decision aloud (5 minutes).`;
        const dt=new Date(today());dt.setDate(dt.getDate()+i);rows.push(`<tr><td>${dt.toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short'})}</td><td>${what}</td></tr>`)}
      h+=`<p class="small">${tag('General preparation advice')} Not based on any specific company's test. For verified company and timeline information, see <a href="#careers-${d.id}">Careers</a>; your campus OT date and format come from your placement office.</p><div class="note"><b>Priority with ${days} days:</b> revise fundamentals and practise timed questions. Don't start a new project — ${total>=15?`if you have no project at all, the smallest useful deliverable is: ${esc(d.mini)}`:'use the time you have on revision only.'}</div>
      <table><thead><tr><th>Day</th><th>About ${hpd<1?Math.round(hpd*60)+' minutes':(Math.round(hpd*10)/10)+(Math.round(hpd*10)/10===1?' hour':' hours')} a day</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
    }else{
      h+=`<div class="note">With more than three weeks, spend roughly half your time on revision and timed practice and half on one milestone, so you have fresh project evidence to discuss if you clear the OT.</div>`;
      p={...p,goal:'skill',budgetFactor:.5};h+=planMilestones(d,p,total*.5,hpw*.5)+`<h3>Alongside: revision rotation</h3>${ul(topics.map((t,i)=>`Week ${i%Math.ceil(days/7)+1}: ${t}`))}`;
    }
  }else{
    const budget=p.goal==='internship'?total*.8:total;
    h+=planMilestones(d,p,budget,p.goal==='internship'?hpw*.8:hpw);
    if(p.goal==='internship')h+=`<div class="note"><b>Reserve the last ~20% (${Math.round(total*.2)} hours) for applications:</b> a one-page résumé listing your project evidence, a README with results, practising the <a href="#prep-${d.id}">interview questions</a>, and checking <a href="#careers-${d.id}">official career pages</a> and your placement office's calendar.</div>`;
  }
  return h;
}
function planMilestones(d,p,budget,hpw){
  const start=p.start&&D.ms[p.start]?p.start:(d.milestones.find(m=>!st.done[m.id])||d.milestones[0]).id;
  const seq=[...prereqClosure(start)];const sm=D.ms[start];
  if(sm.dom===d.id)d.milestones.slice(sm.idx+1).forEach(m=>{if(!st.done[m.id])seq.push(m.id)});
  let used=0;const fit=[],skip=[];seq.forEach(id=>{const m=D.ms[id];if(used+m.hrs<=budget){fit.push(id);used+=m.hrs}else skip.push(id)});
  const weeks=[];let w=0,left=hpw;fit.forEach(id=>{let need=D.ms[id].hrs;while(need>0){if(!weeks[w])weeks[w]=[];const take=Math.min(need,left);weeks[w].push([id,take]);need-=take;left-=take;if(left<=0.01){w++;left=hpw}}});
  const lastIsProject=skip.some(id=>D.ms[id].idx===D.dom[D.ms[id].dom].milestones.length-1);
  const first=D.ms[fit[0]||start];
  return `<section class="band"><h3>This week</h3><p><b>Do:</b> ${msLink(first.id)}</p><p><b>Resource:</b> ${resLink(first.learn.r)} — ${esc(first.learn.sec)}</p><p><b>Tangible result:</b> ${esc(first.check)}</p></section>
  ${fit.length?weeks.map((wk,i)=>`<div class="week"><b>Week ${i+1}</b>${ul(wk.map(([id,t])=>`${D.ms[id].title} (${Math.round(t*10)/10} h)`))}</div>`).join(''):'<p>Your available time is less than the first milestone needs.</p>'}
  ${skip.length?`<div class="note"><b>Doesn't fit in your time:</b> ${skip.map(id=>esc(D.ms[id].title)).join('; ')}.${lastIsProject||!fit.length?` <b>Smaller deliverable you can finish and explain well:</b> ${esc(D.dom[d.id].mini||'')}`:''}</div>`:`<p class="small">Everything fits — consider a <a href="#projects">portfolio project</a> next.</p>`}`;
}
V.plan=()=>{
  const p=st.plan||{dom:st.assess?.rec?.dom&&!D.dom[st.assess.rec.dom]?.foundation?st.assess.rec.dom:'rtl',goal:'ot',date:iso(new Date(today().getTime()+14*864e5)),hpw:7,start:''};
  const d=D.dom[p.dom]||D.dom.rtl;
  const msOpts=[...D.dom.found.milestones,...d.milestones].map(m=>`<option value="${m.id}" ${p.start===m.id?'selected':''}>${esc(short(m.dom))}: ${esc(m.title)}</option>`).join('');
  after.push(()=>{$('#planf').onsubmit=e=>{e.preventDefault();st.plan={dom:$('#pl-dom').value,goal:$('#pl-goal').value,date:$('#pl-date').value,hpw:$('#pl-hpw').value,start:$('#pl-start').value};save();rerender();setTimeout(()=>$('#planout')?.scrollIntoView({behavior:'smooth'}),30)};$('#pl-dom').onchange=e=>{st.plan={...p,dom:e.target.value,start:''};save();rerender()}});
  return `<h1>My preparation plan</h1><p>Tell us your target, date and weekly hours. The plan starts from your first unfinished milestone (or the one you pick) and adds any missing prerequisites.</p>
  <form id="planf" class="band" style="padding-block:18px"><div class="row" style="align-items:end">
  <label>Target role<br><select id="pl-dom">${domOpts(d.id)}</select></label>
  <label>Goal<br><select id="pl-goal"><option value="ot" ${p.goal==='ot'?'selected':''}>An online test (OT) is coming</option><option value="internship" ${p.goal==='internship'?'selected':''}>Internship / job application</option><option value="skill" ${p.goal==='skill'?'selected':''}>Build skills, no deadline pressure</option></select></label>
  <label>Target date<br><input type="date" id="pl-date" value="${esc(p.date)}" min="${iso(today())}"></label>
  <label>Hours per week<br><input type="number" id="pl-hpw" min="1" max="60" value="${esc(p.hpw)}" style="width:7em"></label>
  <label>Start from<br><select id="pl-start"><option value="">My first unfinished milestone</option>${msOpts}</select></label>
  <button type="submit">Make my plan</button></div>
  <p class="tiny muted" style="margin:8px 0 0">Examples: an OT in two weeks with one hour a day = 14 days, 7 hours/week. An internship application in three months ≈ 13 weeks.</p></form>
  <div id="planout">${st.plan?makePlan(p):'<p class="muted">Fill in the form to see a day-by-day or week-by-week plan.</p>'}</div>`;
};

/* ---------- chip explorer ---------- */
V.chip=arg=>{
  const role=ROLES.includes(arg)?arg:'';
  const B=D.chip.blocks;
  let api;
  const panel=(sel,r)=>{
    if(r){const blocks=B.filter(b=>b.roles[r]);const stages=new Set(blocks.map(b=>b.roles[r][0]));
      return `<h2>Following: ${esc(dn(r))}</h2><p class="small">Highlighted blocks show where this role contributes, and at which design stage.</p>
      <div class="stagebar">${D.chip.stages.map(s=>`<span class="${stages.has(s)?'on':''}">${esc(s)}</span>`).join('')}</div>
      <ul>${blocks.map(b=>`<li><b>${esc(b.name)}</b> — ${esc(b.roles[r][1])} <span class="tiny muted">(${esc(b.roles[r][0])})</span></li>`).join('')}</ul>
      <div class="row"><a class="btn" href="#skills-${r}">Open the ${esc(short(r))} roadmap</a><a class="btn ghost" href="#role-${r}">Role details</a></div>`}
    const b=B.find(x=>x.id===sel);if(!b)return `<h2>Pick a block</h2><p>Click or tap a block on the chip, use the list below, or choose a role to follow. Drag to rotate; scroll or pinch to zoom. With the chip focused: arrow keys rotate, + and − zoom, N selects the next block.</p>`;
    const rs=Object.entries(b.roles).sort((x,y)=>D.chip.stages.indexOf(x[1][0])-D.chip.stages.indexOf(y[1][0]));
    return `<h2>${esc(b.name)}</h2><p>${esc(b.what)}</p><h3>Who works on it, in design order</h3><ol class="steps">${rs.map(([r,[s,t]])=>`<li><b>${esc(dn(r))}</b> <span class="tiny muted">· ${esc(s)}</span><br><span class="small">${esc(t)}</span><br><span class="small"><a href="#skills-${r}">Roadmap</a> · <a href="#role-${r}">Role</a>${D.projects.find(p=>p.domains.includes(r))?` · <a href="#project-${D.projects.find(p=>p.domains.includes(r)&&p.level!=='beginner')?.id||D.projects.find(p=>p.domains.includes(r)).id}">A project</a>`:''}</span></li>`).join('')}</ol>`};
  const listView=(sel,r)=>B.map(b=>`<button data-blk="${b.id}" aria-pressed="${sel===b.id}" class="${r&&!b.roles[r]?'dim':''}"><span class="sw" style="background:${b.c}"></span>${esc(b.name)}</button>`).join('');
  let sel=window.__pendingBlk||null;window.__pendingBlk=null;let cur=role;
  const refresh=()=>{$('#cpanel').innerHTML=panel(sel,cur);$('#blist').innerHTML=listView(sel,cur);glossify($('#cpanel'))};
  window.__chipSel=id=>{sel=id;cur='';const fr=$('#follow');if(fr)fr.value='';api&&(api.follow(''),api.select(id));refresh()};
  after.push(()=>{
    api=makeChip($('#bigChip'),{sel,role:cur,onSelect:id=>{sel=id;cur='';$('#follow').value='';api.follow('');refresh()}});
    $('#follow').onchange=e=>{cur=e.target.value;api.follow(cur);refresh()};
    $('#blist').onclick=e=>{const b=e.target.closest('[data-blk]');if(b){sel=b.dataset.blk;cur='';$('#follow').value='';api.follow('');api.select(sel);refresh()}};
    $('#cctl').onclick=e=>{const a=e.target.closest('[data-c]')?.dataset.c;if(!a)return;({l:()=>api.rot(-.3),r:()=>api.rot(.3),u:()=>api.tilt(-.15),d:()=>api.tilt(.15),i:()=>api.zoom(1.2),o:()=>api.zoom(1/1.2),z:()=>api.reset()})[a]()};
  });
  return `<h1>How engineers share one chip</h1><p>A conceptual system-on-chip (SoC). Each block passes through many hands: RTL designers write it, verification proves it, physical design and timing engineers implement it, DFT makes it testable, and validation engineers test the real silicon.</p>
  <div class="g2"><div><div class="chipwrap" style="height:min(60vh,480px)"><canvas id="bigChip" class="chip" tabindex="0" aria-label="3D chip model. Use the block list below for the same information."></canvas></div>
  <div class="row" id="cctl" style="margin-top:8px"><button class="sm ghost" data-c="l" aria-label="Rotate left">Rotate ←</button><button class="sm ghost" data-c="r" aria-label="Rotate right">Rotate →</button><button class="sm ghost" data-c="u">Tilt up</button><button class="sm ghost" data-c="d">Tilt down</button><button class="sm ghost" data-c="i" aria-label="Zoom in">Zoom +</button><button class="sm ghost" data-c="o" aria-label="Zoom out">Zoom −</button><button class="sm ghost" data-c="z">Reset</button></div>
  <label style="margin-top:12px"><b>Follow a role</b><br><select id="follow"><option value="">— none —</option>${ROLES.map(r=>`<option value="${r}" ${r===cur?'selected':''}>${esc(dn(r))}</option>`).join('')}</select></label>
  <h3 style="margin-top:16px">Blocks (list view)</h3><div id="blist" class="blocklist">${listView(sel,cur)}</div></div>
  <div id="cpanel" aria-live="polite">${panel(sel,cur)}</div></div>
  <details style="margin-top:24px"><summary><b>Full table: every block and role</b></summary><div class="scroll"><table><thead><tr><th>Block</th>${ROLES.map(r=>`<th>${esc(short(r))}</th>`).join('')}</tr></thead><tbody>${B.map(b=>`<tr><th scope="row">${esc(b.name)}</th>${ROLES.map(r=>`<td class="small">${b.roles[r]?esc(b.roles[r][0]):''}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>
  <p class="tiny muted">${esc(D.chip.note)}</p>`;
};

/* ---------- assessment ---------- */
function recommend(a){
  const why=[],notes=[];let dom=a.interest,alt=null;
  const lean={code:['rtl','dv'],circuits:['ams','layout'],lab:['fpga','psv']};
  if(lean[dom]){[dom,alt]=lean[dom];why.push(`You said you enjoy ${a.interest==='code'?'logic and coding':a.interest==='circuits'?'circuits and devices':'hands-on lab work'}, which fits ${dn(dom)} (alternative: ${dn(alt)}).`)}
  else if(!D.dom[dom]){dom='rtl';alt='dv';why.push('You are unsure, so we suggest starting where most digital roles overlap — RTL and verification — while you explore roles.')}
  else why.push(`You chose ${dn(dom)}.`);
  const d=D.dom[dom];const digital=['rtl','dv','fpga','pd','sta','dft'].includes(dom);let start;
  if(digital){
    if(a.hdl==='none'){start=a.subj.includes('digital')?'f2':'f1';why.push(start==='f2'?'You have studied digital logic but not written HDL: every digital role assumes you can write and simulate a small module, so that comes first.':'Turning a specification into a state machine is the first step before writing HDL.')}
    else{const off={exercises:0,project:['rtl','dv','fpga'].includes(dom)?1:0,independent:['rtl','dv','fpga'].includes(dom)?2:1}[a.hdl]||0;start=d.milestones[off].id;
      why.push(a.hdl==='exercises'?'You have done guided HDL exercises, so the next step is your first independently specified block.':'You have project experience, so we skip ahead — run the "Can you do this?" checks to confirm.');
      if(['pd','sta'].includes(dom)&&!a.subj.includes('vlsi'))notes.push('A VLSI/CMOS design course helps here; if you haven\'t taken one, do the CMOS foundation milestone alongside.')}
  }else if(dom==='ams'||dom==='layout'){
    start=a.hands.includes('spice')?d.milestones[0].id:'f5';why.push(start==='f5'?'Analog and layout work start from transistor-level simulation, which you haven\'t done yet.':'You have SPICE experience, so you can start designing directly.');
  }else if(dom==='psv'){start=a.hands.includes('script')?'psv1':'f6';why.push(start==='f6'?'Validation work is mostly Python automation; scripting comes first.':'You can already script, so start with register-level bring-up.')}
  if(['fpga','psv'].includes(dom)&&!a.access.includes('board'))notes.push('You don\'t have a board yet: many milestones still work in simulation, and low-cost boards or your college lab cover the rest.');
  if(['ams','layout','pd','sta'].includes(dom))notes.push(a.access.includes('licence')?'You have university EDA licences — use Virtuoso/Innovus where available, but keep the free open-PDK route for a portfolio you can publish.':'Free route: the IIC-OSIC-TOOLS Docker image bundles the open tools and SKY130 PDK.');
  if(a.date){const days=Math.round((parseDay(a.date)-today())/864e5);if(a.goal==='ot'&&days<=21)notes.push(`Your OT is ${days} days away: use the planner's OT mode for revision and timed practice before starting new material.`)}
  return {dom,alt,start,why,notes};
}
V.assess=()=>{
  const a=st.assess||{};const ch=(k,v)=>(a[k]||[]).includes(v)?'checked':'';
  const subj=[['digital','Digital electronics / logic design'],['analog','Analog circuits'],['devices','Electronic devices'],['arch','Computer organisation / architecture'],['vlsi','VLSI / CMOS design'],['dsp','Signals and systems / DSP'],['embedded','Microprocessors / embedded systems'],['prog','Programming (C/Python)']];
  after.push(()=>{$('#asf').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);const ans={year:f.get('year'),subj:f.getAll('subj'),hdl:f.get('hdl')||'none',hands:f.getAll('hands'),access:f.getAll('access'),interest:f.get('interest')||'unsure',hpw:f.get('hpw'),goal:f.get('goal'),date:f.get('date')};ans.rec=recommend(ans);st.assess=ans;st.plan={dom:D.dom[ans.rec.dom].foundation?'rtl':ans.rec.dom,goal:ans.goal==='explore'?'skill':ans.goal,date:ans.date||iso(new Date(today().getTime()+60*864e5)),hpw:ans.hpw||7,start:ans.rec.start};save();rerender();setTimeout(()=>$('#asres')?.scrollIntoView({behavior:'smooth'}),30)}});
  const r=a.rec;
  return `<h1>Where should I start?</h1><p>Optional, about two minutes. Your answers stay in this browser and are used only to suggest a starting milestone.</p>
  <form id="asf">
  <fieldset><legend>Year of study</legend><select name="year" id="as-year">${['1st year','2nd year','3rd year','4th year','M.Tech / M.E.','Graduated'].map(y=>`<option ${a.year===y?'selected':''}>${y}</option>`).join('')}</select></fieldset>
  <fieldset><legend>Subjects you've studied</legend>${subj.map(([v,l])=>`<label><input type="checkbox" name="subj" value="${v}" ${ch('subj',v)}> ${l}</label>`).join('')}</fieldset>
  <fieldset><legend>Hardware description language (Verilog/VHDL) experience</legend>${[['none','None yet'],['exercises','Guided exercises (lab sheets, HDLBits)'],['project','A course project (e.g., a FIFO, ALU or UART)'],['independent','An independent project I specified myself']].map(([v,l])=>`<label><input type="radio" name="hdl" value="${v}" ${(a.hdl||'none')===v?'checked':''}> ${l}</label>`).join('')}</fieldset>
  <fieldset><legend>Other hands-on experience</legend>${[['spice','Transistor-level (SPICE) simulation'],['fpga','Programmed an FPGA board'],['instr','Used oscilloscopes / lab instruments'],['script','Linux and scripting (Python/shell)']].map(([v,l])=>`<label><input type="checkbox" name="hands" value="${v}" ${ch('hands',v)}> ${l}</label>`).join('')}</fieldset>
  <fieldset><legend>Tool access</legend>${[['laptop','A laptop (always assumed)'],['licence','University-licensed EDA tools (Cadence/Synopsys/Siemens)'],['board','An FPGA or microcontroller board'],['lab','A college electronics lab']].map(([v,l])=>`<label><input type="checkbox" name="access" value="${v}" ${ch('access',v)||(v==='laptop'&&!a.access?'checked':'')}> ${l}</label>`).join('')}</fieldset>
  <fieldset><legend>What interests you?</legend><select name="interest" id="as-int"><option value="unsure">Not sure yet</option><option value="code" ${a.interest==='code'?'selected':''}>Not sure — I enjoy logic and coding</option><option value="circuits" ${a.interest==='circuits'?'selected':''}>Not sure — I enjoy circuits and devices</option><option value="lab" ${a.interest==='lab'?'selected':''}>Not sure — I enjoy hands-on lab work</option>${ROLES.map(x=>`<option value="${x}" ${a.interest===x?'selected':''}>${esc(dn(x))}</option>`).join('')}</select></fieldset>
  <fieldset><legend>Time and target</legend><div class="row"><label>Hours per week<br><input type="number" name="hpw" id="as-hpw" min="1" max="60" value="${esc(a.hpw||7)}" style="width:7em"></label>
  <label>Goal<br><select name="goal" id="as-goal"><option value="explore">Explore and build skills</option><option value="ot" ${a.goal==='ot'?'selected':''}>Prepare for an OT</option><option value="internship" ${a.goal==='internship'?'selected':''}>Apply for an internship/job</option></select></label>
  <label>Target date (optional)<br><input type="date" name="date" id="as-date" value="${esc(a.date||'')}"></label></div></fieldset>
  <button type="submit">Recommend my starting point</button></form>
  ${r?`<section id="asres" class="band"><h2>Start with: ${esc(D.ms[r.start].title)}</h2><p><b>Role:</b> <a href="#role-${r.dom}">${esc(dn(r.dom))}</a>${r.alt?` (also consider <a href="#compare-${r.dom}-${r.alt}">${esc(dn(r.alt))} — compare</a>)`:''}</p>
  <h3>Why this fits</h3>${ul(r.why)}${r.notes.length?`<h3>Things to know</h3>${ul(r.notes)}`:''}
  <h3>This week</h3><p><b>Resource:</b> ${resLink(D.ms[r.start].learn.r)} — ${esc(D.ms[r.start].learn.sec)}</p><p><b>Exercise:</b> ${esc(D.ms[r.start].practice.task)}</p><p><b>You'll know you've made progress when:</b> ${esc(D.ms[r.start].check)}</p>
  <div class="row"><a class="btn" href="#ms-${r.start}">Open this milestone</a><a class="btn ghost" href="#skills-${D.ms[r.start].dom==='found'?'found':r.dom}">Run the "Can you do this?" checks</a><a class="btn ghost" href="#plan">See my weekly plan</a></div></section>`:''}`;
};

V.saved=()=>{
  const marks=Object.keys(st.marks).filter(k=>st.marks[k]&&D.res[k]);
  after.push(()=>{const b=$('#reset');if(b)b.onclick=()=>{if(b.dataset.armed){for(const k of ['done','marks','have','checks'])st[k]={};st.assess=null;st.plan=null;st.pf={};save();rerender()}else{b.dataset.armed=1;b.textContent='Click again to erase everything'}}});
  return `<h1>Saved resources and progress</h1><p class="small muted">Stored only in this browser (no account). Clearing browser data removes it.</p>
  <h2>Bookmarked resources</h2>${marks.length?`<ul>${marks.map(k=>`<li>${resLink(k)} <span class="small muted">${esc(D.res[k].note)}</span> ${starBtn(k)}</li>`).join('')}</ul>`:'<p>Nothing saved yet. Use "Save" next to a resource on any roadmap milestone.</p>'}
  <h2>Roadmap progress</h2><div class="grid">${D.domains.map(d=>{const [c,t]=progressOf(d);return `<div class="card"><h4><a href="#skills-${d.id}">${esc(d.name)}</a></h4><div class="bars"><div class="b" style="width:${c/t*100}%"></div></div><span class="tiny">${c} of ${t} milestones</span></div>`}).join('')}</div>
  ${st.assess?`<h2>Your check result</h2><p>Start ${msLink(st.assess.rec.start)} in ${esc(dn(st.assess.rec.dom))}. <a href="#assess">See details</a></p>`:''}
  <h2>All resources</h2><p class="small">Every resource used across the roadmaps, with cost labels.</p><table class="stack"><thead><tr><th>Resource</th><th>Type</th><th>Cost</th><th>What it's for</th><th></th></tr></thead><tbody>${Object.values(D.res).map(r=>`<tr><td><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title)}</a></td><td>${esc(r.kind)}</td><td>${costTag(r.cost)}</td><td class="small">${esc(r.note)}</td><td>${starBtn(r.id)}</td></tr>`).join('')}</tbody></table>
  <p style="margin-top:24px"><button class="ghost" id="reset">Erase my progress</button></p>`;
};

V.about=()=>`<h1>About this guide</h1>
<h2>How the content was researched</h2><p>Roadmaps combine: university and open-course material (AICTE model curricula, NPTEL, MIT OpenCourseWare, UC Berkeley EECS 151, ETH Zürich), technical documentation for open-source EDA tools and the SkyWater SKY130 PDK, engineering papers, and internship and entry-level job postings found on 17 December 2026. Postings are a small sample and are labelled by status (appeared open, past, unverified, recurring programme), location and date. Student interview accounts are labelled anecdotal. Practice questions are original.</p>
<p class="src"><a href="${esc(D.res.aicte_vlsi.url)}" target="_blank" rel="noopener">AICTE model curriculum: Electronics Engineering (VLSI Design and Technology)</a> · <a href="${esc(D.res.nptel_flow.url)}" target="_blank" rel="noopener">NPTEL VLSI Design Flow: RTL to GDS</a></p>
<h2>Coverage</h2><p>All nine domains have a complete roadmap (five milestones each) plus a shared-foundations track. Depth is uneven in two areas: <b>DFT</b> practice relies on a small open-source tool (Fault) because industry DFT tools are rarely available to students, and <b>post-silicon validation</b> uses microcontroller boards as a stand-in for first silicon. Company coverage is a sample, not a directory; no company-specific OT formats or interview rounds are included because no reliable source was found.</p>
<h2>Updating content</h2><p>All content lives in the <code>data/</code> folder as JSON: <code>domains-a.json</code>/<code>domains-b.json</code> (roles, checks, milestones), <code>projects.json</code>, <code>resources.json</code>, <code>careers.json</code> (postings, employers, timeline, questions), <code>chip.json</code>, <code>compare.json</code> and <code>glossary.json</code>. Edit a file and reload — no build step. Milestones refer to resources and other milestones by id.</p>
<h2>Privacy</h2><p>No account and no tracking. Checks, progress, bookmarks and plans are stored in your browser's local storage.</p>`;

/* ---------- router ---------- */
function render(h){
  after=[];
  const [v,...rest]=h.split('-');const arg=rest.join('-');
  let html;
  if(v==='ms'&&D.ms[arg]){V._open=arg;html=V.skills(D.ms[arg].dom);setTimeout(()=>document.getElementById('m-'+arg)?.scrollIntoView(),40)}
  else if(v==='careers'){V._cf=arg?{dom:arg,status:''}:V._cf;html=V.careers(arg)}
  else if(v==='chip'){html=V.chip(arg)}
  else html=(V[v]&&v[0]!=='_'?V[v](arg):V.home());
  main.innerHTML=html;
  const navKey={role:'roles',compare:'roles',skills:'skills',ms:'skills',project:'projects',projects:'projects',assess:'skills'}[v]||v;
  document.querySelectorAll('nav a').forEach(a=>a.getAttribute('href')==='#'+navKey?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
  after.forEach(f=>f());glossify(main);
  const t=main.querySelector('h1');document.title=(t&&v!=='home'?t.textContent+' · ':'')+'VLSI career pathfinder';
}
let keepScroll=false;
function route(){const h=location.hash.slice(1)||'home';render(h);if(!keepScroll&&!h.startsWith('ms-'))scrollTo(0,0);keepScroll=false}
function rerender(){const y=scrollY;keepScroll=true;route();scrollTo(0,y)}
addEventListener('hashchange',()=>{if(location.hash.startsWith('#chip')&&window.__chipSel){window.__pendingBlk=null}route();main.focus({preventScroll:true})});

document.addEventListener('click',e=>{
  const m=e.target.closest('[data-mark]');if(m){const id=m.dataset.mark;st.marks[id]=!st.marks[id];save();document.querySelectorAll(`[data-mark="${id}"]`).forEach(b=>{b.setAttribute('aria-pressed',!!st.marks[id]);b.textContent=st.marks[id]?'Saved':'Save'});return}
  const c=e.target.closest('[data-check]');if(c){const [d,i,v]=c.dataset.check.split('|');st.checks[d]=st.checks[d]||{};st.checks[d][i]=v;save();rerender();return}
  const l=e.target.closest('[data-lens]');if(l){V._lens=l.dataset.lens;rerender();return}
  const pf=e.target.closest('[data-pfdom]');if(pf){st.pf={dom:pf.dataset.pfdom};save()}
});
document.addEventListener('change',e=>{
  const d=e.target.dataset;
  if(d.done){st.done[d.done]=e.target.checked;save();rerender()}
  else if(d.have){st.have[d.have]=e.target.checked;save();rerender()}
});

load().then(route).catch(err=>{main.innerHTML=`<h1>Couldn't load the content files</h1><p>This app reads its roadmaps from the <code>data/</code> folder, which browsers block when you open <code>index.html</code> directly from disk.</p><p>From the app's folder, run <code>python -m http.server 8000</code> and open <a href="http://localhost:8000">http://localhost:8000</a>.</p><p class="small muted">Details: ${esc(err.message)}</p>`});
}
