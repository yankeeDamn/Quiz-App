'use client';
import {useEffect,useRef,useState} from 'react';
import {Link2,X} from 'lucide-react';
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
 design:Design;selected:string|null;connectFrom:string|null;traced:string[];failed:string|null;zoom:number|null;
 onSelect:(id:string|null)=>void;onStartConnect:(id:string|null)=>void;onConnect:(from:string,to:string)=>void;
 onMove:(id:string,x:number,y:number)=>void;onRemove:(id:string)=>void;onDropType:(type:string,x:number,y:number)=>void;
};

export function StudioCanvas({design,selected,connectFrom,traced,failed,zoom,onSelect,onStartConnect,onConnect,onMove,onRemove,onDropType}:Props){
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

 function pick(id:string){
  if(connectFrom&&connectFrom!==id){onConnect(connectFrom,id);return}
  onSelect(id);
 }

 return <div ref={frame} className="max-h-[75vh] overflow-auto rounded-2xl border bg-muted/30">
  <div style={{width:W*scale,height:H*scale}}>
   <div className="relative origin-top-left" style={{width:W,height:H,transform:`scale(${scale})`,backgroundImage:'radial-gradient(var(--border) 1px, transparent 1px)',backgroundSize:'24px 24px'}}
    onClick={e=>{if(e.target===e.currentTarget){onSelect(null);onStartConnect(null)}}}
    onDragOver={e=>e.preventDefault()}
    onDrop={e=>{e.preventDefault();const type=e.dataTransfer.getData('application/x-studio-component');if(!type)return;const box=e.currentTarget.getBoundingClientRect();onDropType(type,(e.clientX-box.left)/scale-NW/2,(e.clientY-box.top)/scale-NH/2)}}>
    <svg aria-hidden="true" width={W} height={H} className="pointer-events-none absolute inset-0">
     <defs>
      <marker id="studio-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="var(--control-border)"/></marker>
      <marker id="studio-arrow-on" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="var(--accent-ink)"/></marker>
     </defs>
     {design.edges.map(e=>{const a=byId.get(e.from),b=byId.get(e.to);if(!a||!b)return null;const on=traced.includes(e.from)&&traced.includes(e.to);
      return <path key={e.from+'>'+e.to} d={edgePath(a,b)} fill="none" stroke={on?'var(--accent-ink)':'var(--control-border)'} strokeWidth={on?3:1.75} markerEnd={on?'url(#studio-arrow-on)':'url(#studio-arrow)'}/>})}
    </svg>
    {!nodes.length&&<p className="pointer-events-none absolute left-6 top-6 max-w-sm text-base text-muted-foreground">Add a component from the list, then use the link button on a component to draw an arrow to the next one.</p>}
    {nodes.map(n=>{const c=BY_TYPE[n.type],active=selected===n.id,lit=traced.includes(n.id),down=failed===n.id;
     return <div key={n.id} className="absolute" style={{left:n.x,top:n.y,width:NW,height:NH}}>
      <button type="button" aria-pressed={active} aria-label={`${c.label}${connectFrom&&connectFrom!==n.id?': connect to this':''}`}
       className={'flex h-full w-full cursor-grab touch-none select-none flex-col justify-center rounded-xl border-2 bg-card px-3 text-left shadow-sm '+(down?'border-dashed border-danger opacity-60':active||connectFrom===n.id?'border-primary ring-4 ring-primary/25':lit?'border-primary':connectFrom?'border-dashed border-input':'border-border')}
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
       <span className="truncate text-sm font-bold">{c.label}</span>
       <span className="truncate text-[11px] text-muted-foreground">{down?'Failed in drill':lit?'Step '+(traced.indexOf(n.id)+1):c.group}</span>
      </button>
      <button type="button" aria-label={`Draw an arrow from ${c.label}`} title="Draw an arrow from here" onClick={()=>onStartConnect(connectFrom===n.id?null:n.id)}
       className={'absolute -right-3 -top-3 grid h-7 w-7 place-items-center rounded-full border shadow-sm '+(connectFrom===n.id?'bg-primary text-primary-foreground':'bg-card hover:bg-muted')}>
       {connectFrom===n.id?<X className="h-3.5 w-3.5"/>:<Link2 className="h-3.5 w-3.5"/>}
      </button>
     </div>})}
   </div>
  </div>
 </div>;
}
