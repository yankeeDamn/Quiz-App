'use client';
import {useEffect,useRef,useState} from 'react';
import {Link2,X} from 'lucide-react';
import {GROUP_NAMES,PartIcon} from '@/components/system-design/studio-style';
import {BY_TYPE,CANVAS,clampPosition,type Design,type StudioNode} from '@/lib/studio-engine';

const {width:W,height:H,nodeWidth:NW,nodeHeight:NH}=CANVAS;

/** Curve between the two facing sides of a pair of nodes. */
function edgePath(a:StudioNode,b:StudioNode){
 const dx=b.x-a.x,dy=b.y-a.y;
 if(Math.abs(dx)>=NW&&Math.abs(dx)>=Math.abs(dy)){
  const dir=dx>0?1:-1,x1=a.x+NW/2+dir*NW/2,x2=b.x+NW/2-dir*NW/2,y1=a.y+NH/2,y2=b.y+NH/2,bend=Math.max(30,Math.abs(x2-x1)/2)*dir;
  return `M${x1},${y1} C${x1+bend},${y1} ${x2-bend},${y2} ${x2},${y2}`;
 }
 const dir=dy>0?1:-1,y1=a.y+NH/2+dir*NH/2,y2=b.y+NH/2-dir*NH/2,x1=a.x+NW/2,x2=b.x+NW/2,bend=Math.max(20,Math.abs(y2-y1)/2)*dir;
 return `M${x1},${y1} C${x1},${y1+bend} ${x2},${y2-bend} ${x2},${y2}`;
}

type Props={
 design:Design;selected:string|null;connectFrom:string|null;traced:string[];current:string|null;failed:string|null;zoom:number|null;
 onSelect:(id:string|null)=>void;onStartConnect:(id:string|null)=>void;onConnect:(from:string,to:string)=>void;
 onMove:(id:string,x:number,y:number)=>void;onRemove:(id:string)=>void;onDropType:(type:string,x:number,y:number)=>void;
};

export function StudioCanvas({design,selected,connectFrom,traced,current,failed,zoom,onSelect,onStartConnect,onConnect,onMove,onRemove,onDropType}:Props){
 const frame=useRef<HTMLDivElement>(null);
 const [fit,setFit]=useState(1);
 const [drag,setDrag]=useState<{id:string;x:number;y:number;moved:boolean;startX:number;startY:number}|null>(null);
 const scale=zoom??fit;

 useEffect(()=>{
  const el=frame.current;if(!el)return;
  // Never shrink below 75%: labels stop being readable, so small screens scroll.
  const observer=new ResizeObserver(([entry])=>setFit(Math.min(1,Math.max(.75,entry.contentRect.width/W))));
  observer.observe(el);return()=>observer.disconnect();
 },[]);

 const nodes=design.nodes.map(n=>drag?.id===n.id?{...n,x:drag.x,y:drag.y}:n);
 const byId=new Map(nodes.map(n=>[n.id,n]));
 // Show only as much board as the design needs, so there is no large empty area.
 const boardHeight=Math.min(H,Math.max(440,...nodes.map(n=>n.y+NH+48)));
 const groups=[...new Set(nodes.map(n=>BY_TYPE[n.type].group))];
 const tracing=traced.length>0;

 // Keep the part the story is on in view when the board is larger than the frame.
 useEffect(()=>{
  const el=frame.current,n=design.nodes.find(x=>x.id===current);if(!el||!n)return;
  el.scrollTo({left:(n.x+NW/2)*scale-el.clientWidth/2,top:(n.y+NH/2)*scale-el.clientHeight/2,behavior:'smooth'});
 },[current,design.nodes,scale]);

 function pick(id:string){
  if(connectFrom&&connectFrom!==id){onConnect(connectFrom,id);return}
  onSelect(id);
 }

 return <div ref={frame} className="max-h-[75vh] overflow-auto rounded-2xl border bg-muted/30">
  <div style={{width:W*scale,height:boardHeight*scale}}>
   <div className="relative origin-top-left" style={{width:W,height:boardHeight,transform:`scale(${scale})`,backgroundImage:'radial-gradient(var(--border) 1px, transparent 1px)',backgroundSize:'24px 24px'}}
    onClick={e=>{if(e.target===e.currentTarget){onSelect(null);onStartConnect(null)}}}
    onDragOver={e=>e.preventDefault()}
    onDrop={e=>{e.preventDefault();const type=e.dataTransfer.getData('application/x-studio-component');if(!type)return;const box=e.currentTarget.getBoundingClientRect();onDropType(type,(e.clientX-box.left)/scale-NW/2,(e.clientY-box.top)/scale-NH/2)}}>
    <svg aria-hidden="true" width={W} height={boardHeight} className="pointer-events-none absolute inset-0">
     <defs>
      {groups.map(g=><marker key={g} data-group={g} id={'studio-arrow-'+g} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="var(--g)"/></marker>)}
     </defs>
     {design.edges.map(e=>{const a=byId.get(e.from),b=byId.get(e.to);if(!a||!b)return null;const on=traced.includes(e.from)&&traced.includes(e.to),g=BY_TYPE[a.type].group;
      return <path key={e.from+'>'+e.to} data-group={g} className={on?'ep-flow':undefined} d={edgePath(a,b)} fill="none" stroke="var(--g)" strokeWidth={on?3.5:2} opacity={on?1:tracing?.25:.75} markerEnd={`url(#studio-arrow-${g})`}/>})}
    </svg>
    {!nodes.length&&<p className="pointer-events-none absolute left-6 top-6 max-w-sm text-base text-muted-foreground">This is your empty board. Press “Add” in the guide above, or pick a part from the list. Then use the round link button on a part to draw an arrow.</p>}
    {nodes.map(n=>{const c=BY_TYPE[n.type],active=selected===n.id,lit=traced.includes(n.id),down=failed===n.id,now=current===n.id;
     return <div key={n.id} data-group={c.group} className={'absolute transition-opacity '+(tracing&&!lit?'opacity-40':'')} style={{left:n.x,top:n.y,width:NW,height:NH}}>
      <button type="button" aria-pressed={active} aria-label={`${c.label}, ${GROUP_NAMES[c.group]}: ${c.plain}${connectFrom&&connectFrom!==n.id?'. Connect to this':''}`} data-part={c.label}
       className={'flex h-full w-full cursor-grab touch-none select-none items-center gap-2 rounded-2xl border-2 bg-[color-mix(in_srgb,var(--g)_13%,var(--card))] px-2 text-left shadow-md transition-shadow hover:shadow-lg '+(down?'border-dashed border-danger grayscale':now?'border-[var(--g)] ring-4 ring-[var(--g)]':active||connectFrom===n.id?'border-[var(--g)] ring-4 ring-[color-mix(in_srgb,var(--g)_35%,transparent)]':connectFrom?'border-dashed border-[var(--g)]':'border-[color-mix(in_srgb,var(--g)_55%,transparent)]')}
       onPointerDown={e=>{if(e.button)return;e.currentTarget.setPointerCapture(e.pointerId);setDrag({id:n.id,x:n.x,y:n.y,moved:false,startX:e.clientX,startY:e.clientY})}}
       onPointerMove={e=>{if(drag?.id!==n.id)return;const dx=(e.clientX-drag.startX)/scale,dy=(e.clientY-drag.startY)/scale;if(!drag.moved&&Math.hypot(dx,dy)<5)return;const original=design.nodes.find(x=>x.id===n.id)!;setDrag({...drag,...clampPosition(original.x+dx,original.y+dy),moved:true})}}
       onPointerUp={e=>{if(e.button)return;if(drag?.id===n.id&&drag.moved)onMove(n.id,drag.x,drag.y);else pick(n.id);setDrag(null)}}
       onPointerCancel={()=>setDrag(null)}
       onClick={e=>{if(e.detail===0)pick(n.id)}}
       onKeyDown={e=>{
        const step={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,-16],ArrowDown:[0,16]}[e.key];
        if(step){e.preventDefault();const p=clampPosition(n.x+step[0],n.y+step[1]);onMove(n.id,p.x,p.y)}
        else if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();onRemove(n.id)}
       }}>
       <PartIcon type={n.type}/>
       <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[13px] font-bold leading-4">{c.label}</span>
        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{down?'Broken (drill)':c.plain}</span>
       </span>
      </button>
      {lit&&<span aria-hidden="true" className="absolute -left-2.5 -top-2.5 grid h-6 w-6 place-items-center rounded-full bg-[var(--g)] text-xs font-bold text-card">{traced.indexOf(n.id)+1}</span>}
      <button type="button" aria-label={`Draw an arrow from ${c.label}`} title="Draw an arrow from here" onClick={()=>onStartConnect(connectFrom===n.id?null:n.id)}
       className={'absolute -right-3 -top-3 grid h-7 w-7 place-items-center rounded-full border shadow-sm '+(connectFrom===n.id?'bg-primary text-primary-foreground':'bg-card hover:bg-muted')}>
       {connectFrom===n.id?<X className="h-3.5 w-3.5"/>:<Link2 className="h-3.5 w-3.5"/>}
      </button>
     </div>})}
   </div>
  </div>
 </div>;
}
