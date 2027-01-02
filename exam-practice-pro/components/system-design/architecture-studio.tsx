'use client';
import {useEffect,useRef,useState} from 'react';
import {Check,CircleAlert,Copy,Download,Lightbulb,Minus,Pause,Play,Plus,Trash2,Undo2,Upload} from 'lucide-react';
import {GROUP_NAMES,PartIcon} from '@/components/system-design/studio-style';
import {useClientReady} from '@/hooks/use-client-ready';
import {StudioCanvas} from '@/components/system-design/studio-canvas';
import {
 BY_TYPE,CHALLENGES,COMPONENTS,MAX_NODES,challengeById,clampPosition,emptyDesign,estimate,freeSlot,parseDesign,
 nextStep,referenceDesign,review,simulateFailure,toMermaid,trace,type Design,
} from '@/lib/studio-engine';

const LAST_KEY='exampro:arch-studio:v1:last';
const designKey=(id:string)=>'exampro:arch-studio:v1:'+id;
const button='inline-flex min-h-10 items-center gap-1.5 rounded-lg border bg-card px-3 text-sm font-semibold hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50';
const VERDICTS={
 empty:['Start designing','text-muted-foreground'],
 blocked:['Not safe to ship yet','text-danger'],
 improve:['Safe core, room to improve','text-warning'],
 ready:['Ready for a design review','text-success'],
} as const;

const AREA_TONES:Record<string,string>={Security:'bg-danger/15 text-danger',Reliability:'bg-info/15 text-info',Quality:'bg-success/15 text-success',Cost:'bg-warning/15 text-warning'};
function readStorage(key:string){try{return localStorage.getItem(key)}catch{return null}}
function loadDesign(id:string):Design{return parseDesign(readStorage(designKey(id)),id)??emptyDesign(id)}

export function ArchitectureStudio(){
 // The studio reads browser storage on first render, so render it client-side only.
 return useClientReady()?<Studio/>:<p className="mt-8 text-sm text-muted-foreground">Loading the studio…</p>;
}

function Studio(){
 const [design,setDesign]=useState<Design>(()=>{const last=readStorage(LAST_KEY);return loadDesign(challengeById(last??'store-support').id)});
 const [history,setHistory]=useState<Design[]>([]);
 const [selected,setSelected]=useState<string|null>(null),[connectFrom,setConnectFrom]=useState<string|null>(null);
 const [hop,setHop]=useState(-1),[drill,setDrill]=useState<string|null>(null),[notice,setNotice]=useState('');
 const [zoom,setZoom]=useState<number|null>(null);
 const file=useRef<HTMLInputElement>(null);
 const [playing,setPlaying]=useState(false);
 const challenge=challengeById(design.challengeId);
 const result=review(design),hops=trace(design),totals=estimate(design),guide=nextStep(design);
 const node=design.nodes.find(n=>n.id===selected);
 const failure=drill?simulateFailure(design,drill):null;
 const label=(id:string)=>BY_TYPE[design.nodes.find(n=>n.id===id)?.type??'']?.label??id;

 useEffect(()=>{try{localStorage.setItem(designKey(design.challengeId),JSON.stringify(design));localStorage.setItem(LAST_KEY,design.challengeId)}catch{}},[design]);

 // Listen on the window: deleting the focused component moves focus to the page.
 const shortcuts=useRef<(e:KeyboardEvent)=>void>(()=>{});
 useEffect(()=>{shortcuts.current=e=>{
  if(e.key==='Escape'){setConnectFrom(null);setSelected(null)}
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'){e.preventDefault();undo()}
 }});
 useEffect(()=>{const listen=(e:KeyboardEvent)=>shortcuts.current(e);window.addEventListener('keydown',listen);return()=>window.removeEventListener('keydown',listen)},[]);

 // The story advances by itself and stops on the last step.
 useEffect(()=>{
  if(!playing)return;
  const timer=window.setTimeout(()=>{if(hop>=hops.length-1)setPlaying(false);else setHop(hop+1)},2200);
  return()=>window.clearTimeout(timer);
 },[playing,hop,hops.length]);

 function resetViews(){setPlaying(false);setHop(-1);setDrill(null);setNotice('');setConnectFrom(null)}
 function commit(next:Design){setHistory(h=>[...h.slice(-49),design]);setDesign(next);resetViews()}
 function undo(){const previous=history.at(-1);if(!previous)return;setHistory(h=>h.slice(0,-1));setDesign(previous);setSelected(null);resetViews()}
 function switchTo(id:string){setDesign(loadDesign(id));setHistory([]);setSelected(null);resetViews()}
 function add(type:string,at?:{x:number;y:number}){
  if(design.nodes.length>=MAX_NODES){setNotice(`A design holds at most ${MAX_NODES} components.`);return}
  const id=type+'-'+crypto.randomUUID().slice(0,8);
  commit({...design,nodes:[...design.nodes,{id,type,...(at?clampPosition(at.x,at.y):freeSlot(design.nodes)),settings:{}}]});
  setSelected(id);
 }
 function remove(id:string){commit({...design,nodes:design.nodes.filter(n=>n.id!==id),edges:design.edges.filter(e=>e.from!==id&&e.to!==id)});setSelected(null)}
 function connect(from:string,to:string){
  if(from===to||design.edges.some(e=>e.from===from&&e.to===to)){setConnectFrom(null);return}
  commit({...design,edges:[...design.edges,{from,to}]});setSelected(to);
 }
 function move(id:string,x:number,y:number){commit({...design,nodes:design.nodes.map(n=>n.id===id?{...n,x,y}:n)});setSelected(id)}
 function toggle(id:string,key:string,value:boolean){commit({...design,nodes:design.nodes.map(n=>n.id===id?{...n,settings:{...n.settings,[key]:value}}:n)})}
 function download(){
  const url=URL.createObjectURL(new Blob([JSON.stringify(design,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=`architecture-${design.challengeId}.json`;a.click();URL.revokeObjectURL(url);
 }
 async function upload(picked?:File){
  if(!picked)return;
  const raw=picked.size<=200_000?await picked.text():'';
  // An imported file is reviewed against the challenge it was made for.
  const next=parseDesign(raw);
  if(!next){setNotice('That file is not a design exported from this studio.');return}
  if(next.challengeId===design.challengeId)commit(next);
  // Keep that challenge's saved design reachable through Undo.
  else{setHistory([loadDesign(next.challengeId)]);setDesign(next);resetViews()}
  setSelected(null);
 }
 async function copyMermaid(){try{await navigator.clipboard.writeText(toMermaid(design));setNotice('Mermaid diagram copied.')}catch{setNotice('Your browser blocked clipboard access.')}}

 const traced=hop>=0?hops.slice(0,hop+1).map(h=>h.id):[];
 const step=hop>=0?hops[hop]:undefined,stepType=design.nodes.find(n=>n.id===step?.id)?.type;
 const met=result.checks.filter(c=>c.passed),open=result.checks.length-met.length;
 const palette=COMPONENTS.filter(c=>challenge.palette.includes(c.type));
 const groups=[...new Set(palette.map(c=>c.group))];
 const [verdict,verdictTone]=VERDICTS[result.verdict];
 const todo=result.checks.filter(c=>!c.passed).sort((a,b)=>Number(b.critical)-Number(a.critical));
 const goal=(c:(typeof result.checks)[number])=><li key={c.id} className="py-2">
  <details>
   <summary className="flex cursor-pointer list-none items-start gap-2 text-sm">
    {c.passed?<Check role="img" aria-label="Passed" className="mt-0.5 h-4 w-4 shrink-0 text-success"/>:<CircleAlert role="img" aria-label="Not yet passed" className={'mt-0.5 h-4 w-4 shrink-0 '+(c.critical?'text-danger':'text-warning')}/>}
    <span className="flex-1 font-semibold">{c.title}</span>
    <span className={'shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold '+AREA_TONES[c.area]}>{!c.passed&&c.critical?'Must fix · ':''}{c.area}</span>
   </summary>
   <div className="ml-6 mt-1 text-sm leading-6"><p className="text-muted-foreground">{c.why}</p>{!c.passed&&<p className="mt-1"><strong>How to fix:</strong> {c.fix}</p>}</div>
  </details>
 </li>;

 return <div className="ep-studio mt-6">
  <ol className="mb-4 grid gap-2 sm:grid-cols-3">{[['Entry','Add parts','Each colour is a different kind of job.'],['Orchestration','Connect them','Arrows show who calls whom.'],['Knowledge','Press Play','Watch a question travel, step by step.']].map(([group,title,text],i)=><li key={title} data-group={group} className="flex items-center gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--g)_45%,transparent)] bg-[color-mix(in_srgb,var(--g)_10%,var(--card))] p-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--g)] font-bold text-card">{i+1}</span><span><span className="block text-sm font-bold">{title}</span><span className="block text-xs text-muted-foreground">{text}</span></span></li>)}</ol>
  <section className="rounded-2xl border bg-card p-4 sm:p-5">
   <label className="text-xs font-bold uppercase tracking-wide text-muted-foreground" htmlFor="studio-challenge">Challenge</label>
   <div className="mt-1 flex flex-wrap items-center gap-3">
    <select id="studio-challenge" className="min-h-11 max-w-full rounded-lg border bg-background px-3 font-semibold" value={design.challengeId} onChange={e=>switchTo(e.target.value)}>
     {CHALLENGES.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}
    </select>
    <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">{challenge.level}</span>
   </div>
   <p className="mt-3 max-w-3xl text-sm leading-6">{challenge.brief}</p>
   <ul className="mt-3 flex flex-wrap gap-2">{challenge.requirements.map(r=><li key={r} className="rounded-full border px-3 py-1 text-xs">{r}</li>)}</ul>
  </section>

  <div className="mt-4 flex flex-wrap items-center gap-2">
   <button type="button" className={button} onClick={undo} disabled={!history.length}><Undo2 className="h-4 w-4"/>Undo</button>
   <button type="button" className={button} onClick={()=>{commit(emptyDesign(design.challengeId));setSelected(null)}} disabled={!design.nodes.length}><Trash2 className="h-4 w-4"/>Clear</button>
   {challenge.reference!=null&&<button type="button" className={button} onClick={()=>{commit(referenceDesign(design.challengeId)!);setSelected(null);setNotice('Reference design loaded. Undo brings yours back.')}}>Show a reference design</button>}
   <button type="button" className={button} onClick={download} disabled={!design.nodes.length}><Download className="h-4 w-4"/>Export</button>
   <button type="button" className={button} onClick={()=>file.current?.click()}><Upload className="h-4 w-4"/>Import</button>
   <input ref={file} type="file" accept="application/json,.json" aria-label="Import a design file" className="sr-only" tabIndex={-1} onChange={e=>{void upload(e.target.files?.[0]);e.target.value=''}}/>
   <button type="button" className={button} onClick={()=>void copyMermaid()} disabled={!design.nodes.length}><Copy className="h-4 w-4"/>Copy Mermaid</button>
   <span className="ml-auto flex items-center gap-1">
    <button type="button" className={button} aria-label="Zoom out" onClick={()=>setZoom(z=>Math.max(.4,(z??.9)-.1))}><Minus className="h-4 w-4"/></button>
    <button type="button" className={button} onClick={()=>setZoom(null)}>Fit</button>
    <button type="button" className={button} aria-label="Zoom in" onClick={()=>setZoom(z=>Math.min(1.4,(z??.9)+.1))}><Plus className="h-4 w-4"/></button>
   </span>
  </div>
  <p role="status" className="mt-2 min-h-5 text-sm text-muted-foreground">{connectFrom?`Now choose where ${label(connectFrom)} sends data. Press Esc to cancel.`:notice}</p>

  <div className="mt-1 grid gap-3 lg:grid-cols-2">
   <section aria-label="Guide" className="rounded-2xl border-2 border-primary/60 bg-primary/10 p-4">
    <div className="flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 text-base font-bold"><Lightbulb className="h-5 w-5 text-accent-ink"/>{guide.check?'Your next step':'All goals met'}</h2><span className="text-xs font-semibold text-muted-foreground">{guide.done} of {guide.total} goals</span></div>
    {guide.check?<>
     <p className="mt-2 text-sm font-semibold">{guide.check.title}</p>
     <p className="mt-1 text-sm text-muted-foreground">{guide.check.why}</p>
     {!guide.missing.length&&<p className="mt-1 text-sm">{guide.check.fix}</p>}
     <div className="mt-3 flex flex-wrap gap-2">
      {guide.missing.map(type=><button key={type} type="button" data-group={BY_TYPE[type].group} onClick={()=>add(type)} className={button+' border-[var(--g)]'}><PartIcon type={type} className="h-6 w-6"/>Add {BY_TYPE[type].label}</button>)}
      {!guide.missing.length&&guide.present.slice(0,3).map(id=><button key={id} type="button" className={button} onClick={()=>setSelected(id)}>Select {label(id)}</button>)}
     </div>
    </>:<p className="mt-2 text-sm">Well done. Press Play to watch your system answer a question, or try another challenge.</p>}
   </section>

   <section aria-label="Request story" className="rounded-2xl border bg-card p-4">
    <h2 className="text-base font-bold">Watch a question travel</h2>
    <div className="mt-2 flex flex-wrap gap-2">
     <button type="button" className={button+' border-primary bg-primary text-primary-foreground hover:bg-primary-hover'} disabled={hops.length<2} onClick={()=>{if(playing){setPlaying(false);return}if(hop<0||hop>=hops.length-1)setHop(0);setPlaying(true)}}>{playing?<><Pause className="h-4 w-4"/>Pause</>:<><Play className="h-4 w-4"/>Play</>}</button>
     <button type="button" className={button} disabled={hops.length<2} onClick={()=>{setPlaying(false);setHop(h=>h>=hops.length-1?0:h+1)}}>Next step</button>
     {hop>=0&&<button type="button" className={button} onClick={()=>{setPlaying(false);setHop(-1)}}>Stop</button>}
    </div>
    <div aria-live="polite" className="mt-3 min-h-12 text-sm leading-6">{step&&stepType?<div data-group={BY_TYPE[stepType].group} className="flex items-start gap-3"><PartIcon type={stepType}/><p><strong>Step {hop+1} of {hops.length} · {step.label}</strong><br/>{step.event}</p></div>:<p className="text-muted-foreground">{hops.length<2?'Connect the User to another part first.':`Press Play. The question visits ${hops.length} parts.`}</p>}</div>
   </section>
  </div>

  <div className="mt-4 grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
   <aside aria-label="Components" className="flex gap-4 overflow-x-auto rounded-2xl border bg-card p-3 [scrollbar-width:thin] lg:block lg:max-h-[75vh] lg:overflow-y-auto">
    {groups.map(g=><div key={g} data-group={g} className="shrink-0 lg:mb-4">
     <p className="mb-1.5 flex items-center gap-2 text-xs font-bold"><span className="h-2.5 w-2.5 rounded-full bg-[var(--g)]"/>{GROUP_NAMES[g]}</p>
     <div className="flex gap-1.5 lg:flex-col">{palette.filter(c=>c.group===g).map(c=><button key={c.type} type="button" aria-label={c.label} title={c.hint} draggable onDragStart={e=>e.dataTransfer.setData('application/x-studio-component',c.type)} onClick={()=>add(c.type)} className="flex min-h-12 shrink-0 items-center gap-2 rounded-xl border px-2 py-1.5 text-left hover:border-[var(--g)] hover:bg-[color-mix(in_srgb,var(--g)_12%,transparent)]"><PartIcon type={c.type}/><span className="whitespace-nowrap lg:whitespace-normal"><span className="block text-sm font-semibold leading-4">{c.label}</span><span className="block text-xs text-muted-foreground">{c.plain}</span></span></button>)}</div>
    </div>)}
   </aside>
   <div className="min-w-0">
    <StudioCanvas design={design} selected={selected} connectFrom={connectFrom} traced={traced} current={step?.id??null} failed={drill} zoom={zoom}
     onSelect={setSelected} onStartConnect={setConnectFrom} onConnect={connect} onMove={move} onRemove={remove} onDropType={(type,x,y)=>{if(challenge.palette.includes(type))add(type,{x,y})}}/>
    <p className="mt-2 text-xs text-muted-foreground">An arrow means “calls or sends data to”. Replies travel back along the same arrow, so don’t draw them.</p>
   </div>
  </div>

  <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1.3fr]">
   <div className="space-y-4">
    <section aria-label="Selected component" className="rounded-2xl border bg-card p-4">
     {node?<>
      <div data-group={BY_TYPE[node.type].group} className="flex items-start justify-between gap-2"><div className="flex items-start gap-3"><PartIcon type={node.type} className="h-10 w-10"/><div><h2 className="text-lg font-bold">{BY_TYPE[node.type].label}</h2><p className="text-sm text-muted-foreground">{BY_TYPE[node.type].hint}</p></div></div><button type="button" className={button} onClick={()=>remove(node.id)}><Trash2 className="h-4 w-4"/>Remove</button></div>
      <p data-group={BY_TYPE[node.type].group} className="mt-3 rounded-xl bg-[color-mix(in_srgb,var(--g)_12%,transparent)] p-3 text-sm"><strong>In everyday life:</strong> like {BY_TYPE[node.type].like}.</p>
      {BY_TYPE[node.type].settings&&<fieldset className="mt-3 space-y-2"><legend className="text-xs font-bold uppercase text-muted-foreground">Design decisions</legend>{BY_TYPE[node.type].settings!.map(s=><label key={s.key} className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={node.settings[s.key]===true} onChange={e=>toggle(node.id,s.key,e.target.checked)}/>{s.label}</label>)}</fieldset>}
      <label className="mt-3 block text-sm font-semibold">Sends data to
       <select className="mt-1 min-h-10 w-full rounded-lg border bg-background px-2 font-normal" value="" onChange={e=>{if(e.target.value){connect(node.id,e.target.value);setSelected(node.id)}}}>
        <option value="">Add a connection…</option>
        {design.nodes.filter(n=>n.id!==node.id&&!design.edges.some(e=>e.from===node.id&&e.to===n.id)).map(n=><option key={n.id} value={n.id}>{BY_TYPE[n.type].label}</option>)}
       </select>
      </label>
      <ul className="mt-2 space-y-1">{design.edges.filter(e=>e.from===node.id||e.to===node.id).map(e=><li key={e.from+'>'+e.to} className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-2 py-1 text-sm"><span>{label(e.from)} → {label(e.to)}</span><button type="button" className="underline" aria-label={`Remove arrow from ${label(e.from)} to ${label(e.to)}`} onClick={()=>commit({...design,edges:design.edges.filter(x=>x!==e)})}>Remove</button></li>)}</ul>
      {node.type!=='client'&&<button type="button" className={button+' mt-3'} onClick={()=>setDrill(drill===node.id?null:node.id)}>{drill===node.id?'End failure drill':'What if this fails?'}</button>}
     </>:<p className="text-sm text-muted-foreground">Select a component to set its design decisions, manage its arrows or test what happens when it fails.</p>}
     {failure&&<p role="status" className={'mt-3 rounded-lg border p-3 text-sm font-semibold '+(failure.level==='ok'?'text-success':failure.level==='degraded'?'text-warning':'text-danger')}>{failure.message}</p>}
    </section>

    <section aria-label="Speed and cost" className="rounded-2xl border bg-card p-4">
     <h2 className="text-lg font-bold">Speed and cost</h2>
     <dl className="mt-3 grid grid-cols-2 gap-2">
      <div className="rounded-xl bg-info/10 p-3"><dt className="text-xs text-muted-foreground">Time, if every part runs in turn</dt><dd className="text-xl font-bold text-info">~{(totals.latencyMs/1000).toFixed(1)} s</dd></div>
      <div className="rounded-xl bg-warning/10 p-3"><dt className="text-xs text-muted-foreground">Relative running cost</dt><dd className="text-xl font-bold text-warning">{totals.costUnits} units</dd></div>
     </dl>
     <p className="mt-2 text-xs text-muted-foreground">Rough teaching estimates for comparing designs, not vendor pricing or benchmarks.</p>
    </section>
   </div>

   <section aria-label="Architecture review" className="rounded-2xl border bg-card p-4">
    <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-lg font-bold">Architecture review</h2><p className={'text-sm font-semibold '+verdictTone}>{verdict}{result.verdict==='blocked'?` · ${result.blockers} critical`:''}</p></div><p className="text-3xl font-bold ep-tabular">{result.score}<span className="text-base text-muted-foreground">/100</span></p></div>
    <div role="progressbar" aria-label="Review score" aria-valuenow={result.score} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className={'h-full transition-all duration-500 '+(result.verdict==='ready'?'bg-success':result.verdict==='blocked'?'bg-danger':'bg-warning')} style={{width:result.score+'%'}}/></div>
    {open>0&&<><h3 className="mt-4 text-sm font-bold">To do ({open})</h3><ul className="divide-y">{todo.map(goal)}</ul></>}
    {met.length>0&&<details className="mt-3"><summary className="cursor-pointer text-sm font-bold text-success">✓ Goals met ({met.length})</summary><ul className="divide-y">{met.map(goal)}</ul></details>}
    <p className="mt-2 text-xs text-muted-foreground">The review checks how parts are connected and configured. It is a learning aid, not a security audit.</p>
   </section>
  </div>
 </div>;
}
