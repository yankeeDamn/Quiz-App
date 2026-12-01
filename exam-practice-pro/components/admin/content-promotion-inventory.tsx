'use client';
import {useRef,useState} from 'react';
import {admin} from '@/lib/admin';
import {Button} from '@/components/ui/button';
import {card} from './ui';
type Plan={id:string;slug:string;edition:number;title:string;status:string;category:string;days:number;tasks:number;mock_dependencies:number;resource_dependencies:number;question_dependencies:number;unpublished_topics:number;access_policy:string;revision:number};
type Ebook={slug:string;title:string;revision:number;visibility:string;access_level:string;has_pdf:boolean;actual_preview_pages:number;free_preview_pages:number;is_bundled_public_edition:boolean};
type Compared<T>={source:T;target:T|null;status:string;canPublish:false};
type Inventory={plans:Plan[];ebooks:Ebook[];available:{study:boolean;ebooks:boolean}};
type Comparison={plans:Compared<Plan>[];ebooks:Compared<Ebook>[]};
export function ContentPromotionInventory({canCompare}:{canCompare:boolean}){
 const [local,setLocal]=useState<Inventory|null>(null);
 const [comparison,setComparison]=useState<Comparison|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [selection,setSelection]=useState<{kind:'study'|'ebook';sourceId:string;title:string;revision:string;days:number;tasks:number;hasPdf:boolean}|null>(null);
 const retry=useRef<{key:string;id:string}|null>(null);
 const inspect=async(kind:'study'|'ebook',sourceId:string)=>{
  setBusy(true);setError('');setNotice('');setSelection(null);
  try{const r=await admin<NonNullable<typeof selection>>('/content-promotion/inspect-draft','POST',{kind,sourceId});if(r.ok)setSelection(r.data);else setError(r.message);}
  finally{setBusy(false);}
 };
 const transfer=async()=>{
  if(!selection||busy||!canCompare||!window.confirm('Transfer this content to production as a PRIVATE DRAFT? It will not be published to students. Confirm you have permission to transfer the content and PDF.'))return;
  const body={action:'draft-transfer',kind:selection.kind,sourceId:selection.sourceId,sourceRevision:selection.revision,confirmProduction:true};
  const key=JSON.stringify(body),requestId=retry.current?.key===key?retry.current.id:crypto.randomUUID();
  retry.current={key,id:requestId};setBusy(true);setError('');setNotice('');
  try{const r=await admin<{targetId:string;status:string;edition?:number}>('/content-promotion/publish','POST',{...body,requestId});
   if(r.ok){setNotice('Private production draft created: '+r.data.targetId+(r.data.edition?' · edition '+r.data.edition:'')+'. Review and publish in Production Admin.');setSelection(null);retry.current=null;}
   else setError(r.message+' Retry the identical request if its outcome is unknown.');
  }finally{setBusy(false);}
 };
 const load=async(remote:boolean)=>{
  setBusy(true);setError('');
  try{
   if(remote){const r=await admin<Comparison>('/content-promotion/compare-inventory','POST',{});if(r.ok)setComparison(r.data);else setError(r.message);}
   else{const r=await admin<Inventory>('/content-promotion/inventory');if(r.ok){setLocal(r.data);setComparison(null);}else setError(r.message);}
  }finally{setBusy(false);}
 };
 const plans=comparison?.plans??local?.plans.map(source=>({source,target:null,status:'local-only',canPublish:false as const}))??[];
 const ebooks=comparison?.ebooks??local?.ebooks.map(source=>({source,target:null,status:'local-only',canPublish:false as const}))??[];
 return <section className={card+' space-y-3'} aria-label="Study and ebook promotion inventory">
  <h2 className="text-lg font-bold">Study plans, IT certifications &amp; ebooks</h2>
  <p className="text-sm text-muted-foreground">Inspect dependencies and transfer eligible content as private production drafts. Existing published editions, ebooks, student progress and purchases are not overwritten. Final publication uses the existing Production Admin review workflow.</p>
  <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={()=>void load(false)}>Inspect local content</Button>{canCompare&&<Button variant="outline" disabled={busy} onClick={()=>void load(true)}>Compare production metadata</Button>}</div>
  {notice&&<p role="status" className="text-sm font-medium">{notice}</p>}
  {selection&&<div className="space-y-2 rounded-lg border p-3 text-sm"><strong>Transfer preview: {selection.title}</strong><p>{selection.kind==='study'?selection.days+' days · '+selection.tasks+' tasks':selection.hasPdf?'Includes protected PDF':'No PDF asset'}</p><p>Production dependencies are rechecked before writing. Existing drafts or ebook slugs may block transfer.</p><div className="flex flex-wrap gap-2"><Button disabled={busy||!canCompare} onClick={()=>void transfer()}>Transfer private draft to production</Button><Button variant="outline" disabled={busy} onClick={()=>setSelection(null)}>Cancel transfer</Button></div></div>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {local&&!local.available.study&&<p className="text-sm">Study-plan schema is unavailable in this environment.</p>}
  {local&&!local.available.ebooks&&<p className="text-sm">Ebook schema is unavailable in this environment.</p>}
  {(local||comparison)&&<div className="grid gap-3 lg:grid-cols-2">
   <div className="space-y-2"><h3 className="font-semibold">Study plans / IT certifications ({plans.length})</h3>
   {plans.map(({source:p,target,status})=><div key={p.id} className="rounded-lg border p-3 text-sm"><strong>{p.title} · edition {p.edition}</strong><p>{p.category||'Study plan'} · {p.status} · {p.access_policy}</p><p>{p.days} days · {p.tasks} tasks · {p.mock_dependencies} mock / {p.resource_dependencies} resource / {p.question_dependencies} question dependencies</p><p>{p.unpublished_topics} unpublished syllabus topics</p><p className="text-muted-foreground">{status}{target?' · target revision '+target.revision:''}</p>{canCompare&&p.status!=='archived'&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void inspect('study',p.id)}>Inspect plan transfer</Button>}</div>)}</div>
   <div className="space-y-2"><h3 className="font-semibold">Ebooks ({ebooks.length})</h3>
   {ebooks.map(({source:e,target,status})=><div key={e.slug} className="rounded-lg border p-3 text-sm"><strong>{e.title||e.slug}</strong><p>{e.visibility} · {e.access_level} · {e.has_pdf?'PDF present':'No PDF asset'}</p><p>Preview: {e.actual_preview_pages}/{e.free_preview_pages} pages</p><p className="text-muted-foreground">{status}{target?' · target revision '+target.revision:''}{e.is_bundled_public_edition?' · bundled public edition':''}</p>{canCompare&&!e.is_bundled_public_edition&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void inspect('ebook',e.slug)}>Inspect ebook transfer</Button>}</div>)}</div>
  </div>}
 </section>;
}
