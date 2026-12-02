'use client';

import {useEffect,useState} from 'react';
import Link from 'next/link';
import {admin,type AdminTest,type AdminTopic} from '@/lib/admin';
import {Button} from '@/components/ui/button';
import {card} from './ui';
import {ContentPromotionPreflight} from './content-promotion-preflight';

export function ContentSyncWorkspace(){
 const [tests,setTests]=useState<AdminTest[]>([]);
 const [topics,setTopics]=useState<AdminTopic[]>([]);
 const [errors,setErrors]=useState<string[]>([]);
 const [attempt,setAttempt]=useState(0);
 const [loading,setLoading]=useState(true);
 const expectedEnvironment=process.env.NEXT_PUBLIC_APP_ENV||'';
 useEffect(()=>{
  let active=true;
  void Promise.all([admin<{tests:AdminTest[]}>('/tests'),admin<{topics:AdminTopic[]}>('/topics')]).then(([t,p])=>{
   if(!active)return;
   setTests(t.ok?t.data.tests:[]);
   setTopics(p.ok?p.data.topics:[]);
   setErrors([t.ok?'':t.message,p.ok?'':p.message].filter(Boolean));
   setLoading(false);
  });
  return ()=>{active=false;};
 },[attempt]);
 return <div className="space-y-5">
  <section className={card+' space-y-3'} aria-label="Release workspace overview">
   <div className="grid gap-3 sm:grid-cols-2">
    <div className="rounded-xl border p-4"><p className="text-xs text-muted-foreground">Source</p><p className="text-lg font-semibold">Staging · author and review</p></div>
    <div className="rounded-xl border p-4"><p className="text-xs text-muted-foreground">Target</p><p className="text-lg font-semibold">Production · live operations</p></div>
   </div>
   <p className="text-sm text-muted-foreground">The databases stay separate. Ordinary saves never publish across environments. Connection and authorization are checked below; no write is triggered by opening this page.</p>
   <div className="grid gap-2 sm:grid-cols-2">
    <div className="rounded-lg border p-3 text-sm"><strong>Existing Pro mocks &amp; new Free / Pro mocks</strong><p className="text-muted-foreground">Reviewed additions, private complete mock packages, revision checks and supported rollback.</p></div>
    <div className="rounded-lg border p-3 text-sm"><strong>Study plans, certifications &amp; ebooks</strong><p className="text-muted-foreground">Eligible new private drafts only; publication requires review.</p></div>
    <div className="rounded-lg border p-3 text-sm"><strong>General Free / Pro question bank</strong><p className="text-muted-foreground">Standalone cross-environment sync is not available. Use the local editor.</p><Button variant="link" asChild><Link href="/admin/questions">Question bank</Link></Button></div>
    <div className="rounded-lg border p-3 text-sm"><strong>Jobs portal</strong><p className="text-muted-foreground">Cross-environment sync is not available. Use the local Jobs Manager.</p><Button variant="link" asChild><Link href="/admin?section=jobs">Jobs Manager</Link></Button></div>
   </div>
  </section>
  {loading&&<p role="status" className="text-sm text-muted-foreground">Loading local mock and topic metadata…</p>}
  {!!errors.length&&<div className={card} role="alert"><p>Local catalogue could not be fully loaded: {errors.join('; ')}</p><Button variant="outline" onClick={()=>{setLoading(true);setErrors([]);setAttempt(n=>n+1);}}>Retry catalogue</Button></div>}
  <ContentPromotionPreflight tests={tests} topics={topics} expectedEnvironment={expectedEnvironment}/>
 </div>;
}
