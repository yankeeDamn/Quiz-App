'use client';

import { useEffect, useState } from 'react';
import { admin, type AdminQuestion, type AdminTest, type AdminTopic } from '@/lib/admin';
import { Button } from '@/components/ui/button';
import { card, input } from './ui';

type Status = {environment:'production'|'staging'|'unconfigured';mode:'preview-only';canPublish:false};
type Preview = {targetName:string;sectionName:string;before:number;after:number;minutes:number;canPublish:false;warning:string;questions:{id:string;question:string;revision:string}[]};

export function ContentPromotionPreflight({tests,topics}:{tests:AdminTest[];topics:AdminTopic[]}) {
  const [status,setStatus]=useState<Status|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [testId,setTestId]=useState('');
  const [manifest,setManifest]=useState('');
  const [section,setSection]=useState('1');
  const [topic,setTopic]=useState('');
  const [questions,setQuestions]=useState<AdminQuestion[]>([]);
  const [selected,setSelected]=useState<string[]>([]);
  const [preview,setPreview]=useState<Preview|null>(null);
  useEffect(()=>{
    let alive=true;
    void admin<Status>('/content-promotion/status').then(r=>{if(alive&&r.ok)setStatus(r.data);});
    return ()=>{alive=false;};
  },[]);
  if(!status||status.environment==='unconfigured')return null;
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
  return <section className={card+' space-y-4'} aria-label="Content promotion preflight">
    <div><h2 className="text-lg font-bold">Content Sync &amp; Publishing Center</h2>
      <p className="mt-1 text-sm font-medium">Preview only · {production?'Production':'Staging'} · Production writes disabled</p>
      <p className="mt-2 text-sm text-muted-foreground">Compare additions to an existing Pro mock without changing its live definition, students or purchases. Full-length SSC CGL mocks retain their separate review workflow.</p></div>
    {production?<div className="grid gap-3">
      <label className="grid gap-1 text-sm">Existing live Pro mock<select className={input} disabled={busy} value={testId} onChange={e=>{setTestId(e.target.value);setManifest('');setError('');}}>
        <option value="">Select mock</option>{tests.filter(t=>t.active&&t.liveInCatalogue&&t.tier==='premium').map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <Button type="button" variant="outline" disabled={!testId||busy} onClick={()=>void exportManifest()}>Export read-only manifest</Button>
      {manifest&&<label className="grid gap-1 text-sm">Copy this manifest to Staging Admin (no answer keys included)
        <textarea className={input+' min-h-32 font-mono text-xs'} value={manifest} readOnly onFocus={e=>e.target.select()}/></label>}
    </div>:<div className="grid gap-3">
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
        <p className="text-sm text-muted-foreground">{preview.warning} Nothing was published.</p></div>}
    </div>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>;
}
