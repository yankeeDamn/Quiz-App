'use client';
import {useState} from 'react';
import Link from 'next/link';
import {Button} from '@/components/ui/button';
const steps=[
 ['Add & publish questions','Review answers and access before publishing.','/admin/questions'],
 ['Map questions to a mock / topic','Choose valid source questions and ranges.','/admin/mocks'],
 ['Publish mock test','Run the existing publication checks.','/admin/mocks'],
 ['Link study plan & free preview','Attach eligible practice to daily tasks.','/admin/study-plans']
] as const;
export function PublishingPipeline({stage}:{stage:1|2|3|4}){
 const [dismissed,setDismissed]=useState(false);
 return dismissed?<Button type="button" size="sm" variant="ghost" onClick={()=>setDismissed(false)}>Show publishing pipeline</Button>:<section aria-label="Publishing pipeline" className="mb-5 space-y-3 rounded-xl border bg-card p-4">
  <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Publishing pipeline</h2><Button type="button" variant="ghost" size="sm" onClick={()=>setDismissed(true)}>Dismiss guide</Button></div>
  <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{steps.map(([title,detail,href],i)=><li key={title} aria-current={stage===i+1?'step':undefined} className={`rounded-lg border p-3 ${stage===i+1?'border-primary bg-accent-soft':'bg-muted/20'}`}><Link className="text-sm font-semibold underline-offset-4 hover:underline" href={href}>Step {i+1}: {title}</Link><p className="mt-1 text-xs text-muted-foreground">{detail}</p></li>)}</ol>
  <p className="text-xs text-muted-foreground">The highlighted stage is guidance, not a claim that previous stages are complete.</p>
 </section>;
}
export function NextStep({message,children,onDismiss}:{message:string;children:React.ReactNode;onDismiss:()=>void}){
 return <section role="status" aria-label="Next step" className="space-y-2 rounded-xl border bg-card p-4"><div className="flex items-start justify-between gap-2"><p className="font-semibold">Next step</p><Button type="button" variant="ghost" size="sm" onClick={onDismiss}>Dismiss next step</Button></div><p className="text-sm text-muted-foreground">{message}</p><div className="flex flex-wrap gap-2">{children}</div></section>;
}
