'use client';
import {useRef,useState} from 'react';
import {admin,type AdminTest} from '@/lib/admin';
import {Button} from '@/components/ui/button';
import {card,input} from './ui';

type Preview={sourceId:string;title:string;tier:'free'|'premium';minutes:number;marksPerCorrect:number;negativeMarks:number;passPercent:number;sections:{name:string;count:number}[];questionCount:number;revision:string};
type Review=Preview&{transferId:string;status:string;releaseRevision:string|null;ready:boolean;blocker:string|null;questions:{question:string;options:string[];answer:number;explanation:string}[]};
type Event={request_id:string;action:string;source_id:string;transfer_id:string|null;result:{status:string};created_at:string};
export function NewMockRelease({tests,production,canPublish}:{tests:AdminTest[];production:boolean;canPublish:boolean}){
 const [sourceId,setSourceId]=useState(''),[preview,setPreview]=useState<Preview|null>(null),[review,setReview]=useState<Review|null>(null);
 const [events,setEvents]=useState<Event[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const retry=useRef<{key:string;id:string}|null>(null);
 async function bridge<T>(action:string,data:Record<string,unknown>={}){
  const mutating=['mock-transfer','mock-publish','mock-rollback'].includes(action);
  const key=JSON.stringify([action,data]),requestId=mutating&&retry.current?.key===key?retry.current.id:crypto.randomUUID();
  if(mutating)retry.current={key,id:requestId};
  const r=await admin<T>('/content-promotion/publish','POST',{action,requestId,...data});
  if(r.ok&&mutating)retry.current=null;
  return r;
 }
 async function run(fn:()=>Promise<void>){
  if(busy)return;setBusy(true);setError('');setNotice('');
  try{await fn();}catch(e){setError(e instanceof Error?e.message:'Request failed');}finally{setBusy(false);}
 }
 async function inspect(){await run(async()=>{
  setPreview(null);setReview(null);
  const r=await admin<Preview>('/content-promotion/inspect-mock','POST',{sourceId});
  if(r.ok)setPreview(r.data);else setError(r.message);
 });}
 async function history(){
  const r=production?await admin<{events:Event[]}>('/content-promotion/new-mock-history'):await bridge<{events:Event[]}>('mock-history');
  if(r.ok)setEvents(r.data.events);else setError(r.message);
 }
 async function check(id:string){
  const r=production?await admin<Review>('/content-promotion/new-mock-status/'+encodeURIComponent(id)):await bridge<Review>('mock-status',{transferId:id});
  if(r.ok)setReview(r.data);else setError(r.message);
 }
 async function transfer(){
  if(!preview||!canPublish||!window.confirm('Transfer this reviewed mock as a private production package? Nothing is published to students.'))return;
  await run(async()=>{
   const r=await bridge<{transferId:string}>('mock-transfer',{sourceId:preview.sourceId,sourceRevision:preview.revision,confirmProduction:true});
   if(!r.ok){setError(r.message+' If the outcome is unknown, retry the identical request.');return;}
   setNotice('Private production package created. Review the exact questions before publication.');setPreview(null);
   await check(r.data.transferId);await history();
  });
 }
 async function publish(rollback=false){
  if(!review||!canPublish||(!rollback&&!review.ready)||(rollback&&!review.releaseRevision))return;
  const message=rollback?'Hide this released mock? Existing attempts and bank questions are retained; Free questions may remain available as practice.':'Publish this exact reviewed mock to LIVE production with its current access tier? Confirm all answers, explanations, rights, timing and marking scheme.';
  if(!window.confirm(message))return;
  await run(async()=>{
   const r=await bridge<{status:string}>(rollback?'mock-rollback':'mock-publish',{sourceId:review.sourceId,transferId:review.transferId,revision:rollback?review.releaseRevision:review.revision,acknowledged:true,confirmProduction:true});
   if(!r.ok){setError(r.message+' If the outcome is unknown, retry the identical request or check audit history.');return;}
   setNotice('Production confirmed: '+r.data.status);await check(review.transferId);await history();
  });
 }
 return <section className={card+' space-y-3'} aria-label="New Free and Pro mock releases">
  <h2 className="text-lg font-bold">{production?'Incoming new mock releases':'Release a complete new Free or Pro mock'}</h2>
  <p className="text-sm text-muted-foreground">Use the existing Mock Tests Manager to create a mock and review and publish its source questions in staging. Transfer creates a private package, not a live mock. Full-length SSC CGL retains its separate academic and bilingual workflow. Existing production mock IDs are never overwritten.</p>
  {!production&&<><label className="grid gap-1 text-sm">Staging mock<select className={input} value={sourceId} disabled={busy} onChange={e=>{setSourceId(e.target.value);setPreview(null);setReview(null);}}><option value="">Choose mock</option>{tests.map(t=><option key={t.id} value={t.id}>{t.name} · {t.tier==='premium'?'Pro':'Free'}</option>)}</select></label>
  <Button variant="outline" disabled={!sourceId||busy} onClick={()=>void inspect()}>Inspect complete mock</Button></>}
  {preview&&<div className="rounded-lg border p-3 space-y-2 text-sm"><strong>{preview.title} · {preview.tier==='premium'?'Pro':'Free'}</strong><p>{preview.questionCount} questions · {preview.minutes} minutes · +{preview.marksPerCorrect} / −{preview.negativeMarks} · Pass {preview.passPercent}%</p>{preview.sections.map((s,i)=><p key={i}>{s.name}: {s.count}</p>)}<Button disabled={!canPublish||busy} onClick={()=>void transfer()}>Transfer private mock package</Button></div>}
  {(production||canPublish)&&<Button variant="outline" disabled={busy} onClick={()=>void run(history)}>Load new mock release history</Button>}
  {events.map(e=><div key={e.request_id} className="rounded-lg border p-3 text-sm"><strong>{e.source_id} · {e.action}</strong><p>{e.result.status} · {e.created_at}</p><p className="break-all text-xs">{e.request_id}</p>{e.action==='mock-transfer'&&<Button variant="outline" size="sm" disabled={busy} onClick={()=>void run(()=>check(e.request_id))}>Review production package</Button>}</div>)}
  {review&&<div className="rounded-lg border p-3 space-y-3 text-sm"><strong>{review.title} · {review.tier==='premium'?'Pro':'Free'} · {review.status}</strong><p>{review.questionCount} questions · {review.minutes} minutes · +{review.marksPerCorrect} / −{review.negativeMarks} · Pass {review.passPercent}%</p>{review.sections.map((s,i)=><p key={i}>{s.name}: {s.count}</p>)}{review.blocker&&<p role="alert">{review.blocker}</p>}
   <details><summary>Review all questions, answer keys and explanations</summary><ol className="max-h-96 overflow-y-auto list-decimal pl-5 space-y-3">{review.questions.map((q,i)=><li key={i}><strong>{q.question}</strong>{q.options.map((o,j)=><p key={j}>{j===q.answer?'Correct: ':''}{o}</p>)}<p>{q.explanation}</p></li>)}</ol></details>
   {!production&&review.status==='private-draft'&&<Button disabled={!canPublish||!review.ready||busy} onClick={()=>void publish()}>Publish reviewed new mock to production</Button>}
   {!production&&review.status==='published'&&<Button variant="outline" disabled={!canPublish||busy} onClick={()=>void publish(true)}>Rollback mock release</Button>}
  </div>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}
 </section>;
}
