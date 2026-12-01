'use client';
import {useState} from 'react';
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
  <p className="text-sm text-muted-foreground">Dependency inventory only. Plan editions, editorial approval, question and mock references, PDF access and purchases must pass their own release workflows. This screen cannot publish these content types.</p>
  <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={()=>void load(false)}>Inspect local content</Button>{canCompare&&<Button variant="outline" disabled={busy} onClick={()=>void load(true)}>Compare production metadata</Button>}</div>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {local&&!local.available.study&&<p className="text-sm">Study-plan schema is unavailable in this environment.</p>}
  {local&&!local.available.ebooks&&<p className="text-sm">Ebook schema is unavailable in this environment.</p>}
  {(local||comparison)&&<div className="grid gap-3 lg:grid-cols-2">
   <div className="space-y-2"><h3 className="font-semibold">Study plans / IT certifications ({plans.length})</h3>
   {plans.map(({source:p,target,status})=><div key={p.id} className="rounded-lg border p-3 text-sm"><strong>{p.title} · edition {p.edition}</strong><p>{p.category||'Study plan'} · {p.status} · {p.access_policy}</p><p>{p.days} days · {p.tasks} tasks · {p.mock_dependencies} mock / {p.resource_dependencies} resource / {p.question_dependencies} question dependencies</p><p>{p.unpublished_topics} unpublished syllabus topics</p><p className="text-muted-foreground">{status}{target?' · target revision '+target.revision:''}</p></div>)}</div>
   <div className="space-y-2"><h3 className="font-semibold">Ebooks ({ebooks.length})</h3>
   {ebooks.map(({source:e,target,status})=><div key={e.slug} className="rounded-lg border p-3 text-sm"><strong>{e.title||e.slug}</strong><p>{e.visibility} · {e.access_level} · {e.has_pdf?'PDF present':'No PDF asset'}</p><p>Preview: {e.actual_preview_pages}/{e.free_preview_pages} pages</p><p className="text-muted-foreground">{status}{target?' · target revision '+target.revision:''}{e.is_bundled_public_edition?' · bundled public edition':''}</p></div>)}</div>
  </div>}
 </section>;
}
