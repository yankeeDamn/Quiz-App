'use client';

import { useEffect, useRef, useState } from 'react';
import { admin, type AdminQuestion, type AdminTest, type AdminTopic } from '@/lib/admin';
import { Button } from '@/components/ui/button';
import { card, input } from './ui';
import { ContentPromotionInventory } from './content-promotion-inventory';
import { NewMockRelease } from './new-mock-release';
import { ProductionReleaseHistory } from './production-release-history';

type Status = {environment:'production'|'staging'|'unconfigured';mode:'preview-only';canPublish:boolean};
type Preview = {targetId:string;targetRevision:string;sectionIndex:number;targetName:string;sectionName:string;before:number;after:number;minutes:number;canPublish:false;warning:string;questions:{id:string;question:string;revision:string}[]};

export function ContentPromotionPreflight({tests,topics,expectedEnvironment}:{tests:AdminTest[];topics:AdminTopic[];expectedEnvironment:string}) {
  const [reportedStatus,setStatus]=useState<Status|null>(null);
  const mismatch=!!reportedStatus && reportedStatus.environment!=='unconfigured' && ['staging','production'].includes(expectedEnvironment) && reportedStatus.environment!==expectedEnvironment;
  // UI is advisory; the backend still enforces all authorization and write gates.
  const status=reportedStatus ? {...reportedStatus,canPublish:reportedStatus.canPublish===true&&reportedStatus.environment==='staging'&&expectedEnvironment==='staging'} : null;
  const [statusError,setStatusError]=useState('');
  const [statusAttempt,setStatusAttempt]=useState(0);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [testId,setTestId]=useState('');
  const [manifest,setManifest]=useState('');
  const [section,setSection]=useState('1');
  const [topic,setTopic]=useState('');
  const [questions,setQuestions]=useState<AdminQuestion[]>([]);
  const [selected,setSelected]=useState<string[]>([]);
  const [preview,setPreview]=useState<Preview|null>(null);
  const [liveMocks,setLiveMocks]=useState<{id:string;name:string}[]>([]);
  const [liveId,setLiveId]=useState('');
  const [published,setPublished]=useState<string>('');
  const [events,setEvents]=useState<{request_id:string;action:string;target_id:string;created_at:string;source_id:string|null;result:{revision:string;before:number;after:number}}[]>([]);
  const retry=useRef<{key:string;id:string}|null>(null);
  const bridge=async<T,>(action:string,body:Record<string,unknown>={})=>{
    const key=JSON.stringify([action,body]);
    const mutating=action==='append'||action==='rollback';
    const requestId=mutating&&retry.current?.key===key?retry.current.id:crypto.randomUUID();
    if(mutating)retry.current={key,id:requestId};
    const result=await admin<T>('/content-promotion/publish','POST',{action,requestId,...body});
    if(result.ok&&mutating)retry.current=null;
    return result;
  };
  const execute=async(action:'catalogue'|'manifest'|'history'|'append'|'rollback',rollbackId?:string,revision?:string)=>{
    setBusy(true);setError('');setPublished('');
    try{
      if(action==='catalogue'){
        const r=await bridge<{tests:{id:string;name:string}[]}>('catalogue');
        if(r.ok)setLiveMocks(r.data.tests);else setError(r.message);
      }else if(action==='manifest'){
        const r=await bridge<unknown>('manifest',{targetId:liveId});
        if(r.ok){setManifest(JSON.stringify(r.data,null,2));setPreview(null);}else setError(r.message);
      }else if(action==='history'){
        const r=await bridge<{events:typeof events}>('history');
        if(r.ok)setEvents(r.data.events);else setError(r.message);
      }else{
        if(action==='append'&&!preview)return;
        const confirmed=window.confirm(action==='append'?'Publish these reviewed questions to the LIVE production mock? Existing attempts keep their original questions. Duration remains unchanged.':'Restore the previous live mock mapping? Existing question records and attempts will be retained.');
        if(!confirmed)return;
        const body=action==='append'&&preview?{targetId:preview.targetId,targetRevision:preview.targetRevision,sectionIndex:preview.sectionIndex,questionIds:preview.questions.map(q=>q.id),revisions:preview.questions.map(q=>q.revision),confirmProduction:true}:{sourceId:rollbackId,targetRevision:revision,confirmProduction:true};
        const r=await bridge<{requestId:string;before:number;after:number}>(action,body);
        if(r.ok){setPublished('Production confirmed: '+r.data.before+' → '+r.data.after+' questions. Audit ID '+r.data.requestId);setPreview(null);setManifest('');}
        else setError(r.message+' If the outcome is unknown, retry the identical action before editing or reloading.');
      }
    }finally{setBusy(false);}
  };

  useEffect(()=>{
    let alive=true;
    void admin<Status>('/content-promotion/status').then(r=>{
      if(!alive)return;
      if(r.ok){setStatus(r.data);setStatusError('');}
      else{setStatus(null);setStatusError(r.message);}
    });
    return ()=>{alive=false;};
  },[statusAttempt]);
  if(!status||status.environment==='unconfigured'||mismatch)return (
    <section className={card+' space-y-3'} aria-label="Content promotion preflight">
      <h2 className="text-lg font-bold">Content Sync &amp; Publishing Center</h2>
      <p className="text-sm font-medium">Production writes disabled</p>
      <p className="text-sm text-muted-foreground" role={statusError?'alert':'status'}>
        {mismatch?'Frontend and backend environment labels disagree. Publishing controls are unavailable.':statusError?'Cannot verify the publishing service: '+statusError:status?.environment==='unconfigured'?'The backend environment is not explicitly configured. Set EXAMPRO_ENV to the correct environment on the backend before using this service.':'Checking publishing service configuration…'}
      </p>
      <Button type="button" variant="outline" onClick={()=>{setStatus(null);setStatusError('');setStatusAttempt(n=>n+1);}}>Retry status check</Button>
    </section>
  );
  const production=status.environment==='production';
  const exportManifest=async()=>{
    setBusy(true);setError('');setManifest('');
    try{
      const r=await admin<unknown>('/content-promotion/manifest/'+encodeURIComponent(testId));
      if(r.ok)setManifest(JSON.stringify(r.data,null,2));else setError(r.message);
    }finally{setBusy(false);}
  };
  const loadQuestions=async()=>{
    setBusy(true);setError('');setQuestions([]);setSelected([]);setPreview(null);
    try{
      const r=await admin<{questions:AdminQuestion[]}>('/topics/'+encodeURIComponent(topic)+'/questions');
      if(r.ok)setQuestions(r.data.questions.filter(q=>q.active&&q.access_tier==='premium'&&q.review_status==='published'&&q.reviewed_at));
      else setError(r.message);
    }finally{setBusy(false);}
  };
  const compare=async()=>{
    setError('');setPreview(null);
    let target:unknown;
    try{target=JSON.parse(manifest);}catch{setError('Paste a valid production manifest JSON.');return;}
    setBusy(true);
    try{
      const r=await admin<Preview>('/content-promotion/preview','POST',{target,sectionIndex:Number(section)-1,questionIds:selected});
      if(r.ok)setPreview(r.data);else setError(r.message);
    }finally{setBusy(false);}
  };
  return <><section className={card+' space-y-4'} aria-label="Content promotion preflight">
    <div><h2 className="text-lg font-bold">{production?'Production mock manifests':'Content Sync & Publishing Center'}</h2>
      <p className="mt-1 text-sm font-medium">{status.canPublish?'Controlled production publishing':'Preview only'} · {production?'Production':'Staging'}{!status.canPublish?' · Production writes disabled':''}</p>
      <p className="mt-2 text-sm text-muted-foreground">Compare additions to an existing Pro mock without changing its live definition, students or purchases. Full-length SSC CGL mocks retain their separate review workflow.</p></div>
    {production?<div className="grid gap-3">
      <label className="grid gap-1 text-sm">Existing live Pro mock<select className={input} disabled={busy} value={testId} onChange={e=>{setTestId(e.target.value);setManifest('');setError('');}}>
        <option value="">Select mock</option>{tests.filter(t=>t.active&&t.liveInCatalogue&&t.tier==='premium').map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <Button type="button" variant="outline" disabled={!testId||busy} onClick={()=>void exportManifest()}>Export read-only manifest</Button>
      {manifest&&<label className="grid gap-1 text-sm">Copy this manifest to Staging Admin (no answer keys included)
        <textarea className={input+' min-h-32 font-mono text-xs'} value={manifest} readOnly onFocus={e=>e.target.select()}/></label>}
    </div>:<div className="grid gap-3">
      {status.canPublish&&<div className="grid gap-2 rounded-xl border p-3"><Button type="button" variant="outline" disabled={busy} onClick={()=>void execute("catalogue")}>Load production Pro mocks</Button><label className="grid gap-1 text-sm">Live production mock<select className={input} disabled={busy} value={liveId} onChange={e=>{setLiveId(e.target.value);setPreview(null);setManifest("");}}><option value="">Select production mock</option>{liveMocks.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label><Button type="button" variant="outline" disabled={busy||!liveId} onClick={()=>void execute("manifest")}>Get current production manifest</Button></div>}
      <label className="grid gap-1 text-sm">Production mock manifest (paste JSON)<textarea className={input+' min-h-28 font-mono text-xs'} value={manifest} disabled={busy} onChange={e=>{setManifest(e.target.value);setPreview(null);}} placeholder="Paste the exported production manifest"/></label>
      <label className="grid gap-1 text-sm">Target section number (from the manifest, starting at 1)<input className={input} type="number" min="1" max="8" disabled={busy} value={section} onChange={e=>{setSection(e.target.value);setPreview(null);}}/></label>
      <label className="grid gap-1 text-sm">Staging question topic<select className={input} disabled={busy} value={topic} onChange={e=>{setTopic(e.target.value);setQuestions([]);setSelected([]);setPreview(null);}}>
        <option value="">Select active topic</option>{topics.filter(t=>t.active).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <Button type="button" variant="outline" disabled={!topic||busy} onClick={()=>void loadQuestions()}>Load reviewed Pro questions</Button>
      {!!questions.length&&<fieldset className="max-h-72 space-y-2 overflow-y-auto rounded-xl border p-3" disabled={busy}><legend className="px-1 text-sm">Select up to 50 ({selected.length} selected)</legend>
        {questions.map(q=><label key={q.id} className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={selected.includes(q.id)} disabled={!selected.includes(q.id)&&selected.length>=50} onChange={e=>{setSelected(old=>e.target.checked?[...old,q.id]:old.filter(id=>id!==q.id));setPreview(null);}}/><span>{q.question}</span></label>)}</fieldset>}
      <Button type="button" disabled={busy||!manifest.trim()||!selected.length||!section} onClick={()=>void compare()}>{busy?'Checking…':'Compare additions (preview only)'}</Button>
      {preview&&<div className="space-y-2 rounded-xl border p-4" role="status"><strong>{preview.targetName} · {preview.sectionName}</strong>
        <p className="text-sm">Question count: {preview.before} → {preview.after}. Duration remains {preview.minutes} minutes; review timing before publication.</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm">{preview.questions.map(q=><li key={q.id}>{q.question}</li>)}</ol>
        <p className="text-sm text-muted-foreground">{preview.warning} Nothing was published by this comparison.</p>{status.canPublish&&<Button type="button" disabled={busy} onClick={()=>void execute("append")}>Publish reviewed additions to production</Button>}</div>}
    </div>}
    {published&&<p role="status" className="text-sm font-medium">{published}</p>}
    {status.canPublish&&<div className="space-y-2 border-t pt-4"><Button type="button" variant="outline" disabled={busy} onClick={()=>void execute('history')}>Load production audit history</Button>{events.map(event=><div key={event.request_id} className="space-y-1 rounded-lg border p-3 text-sm"><strong>{event.target_id} · {event.action}</strong><p>{event.result.before} → {event.result.after} questions · {event.created_at}</p><p className="break-all text-xs text-muted-foreground">{event.request_id}</p>{event.action==='append'&&!events.some(e=>e.source_id===event.request_id)&&<Button type="button" variant="outline" disabled={busy} onClick={()=>void execute('rollback',event.request_id,event.result.revision)}>Rollback this update</Button>}</div>)}</div>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </section><NewMockRelease tests={tests} production={production} canPublish={status.canPublish}/>{production?<ProductionReleaseHistory/>:<ContentPromotionInventory canCompare={status.canPublish}/>}</>;
}
