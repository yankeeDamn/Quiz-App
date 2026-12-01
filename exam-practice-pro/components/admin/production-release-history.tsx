'use client';

import {useState} from 'react';
import {admin} from '@/lib/admin';
import {Button} from '@/components/ui/button';
import {card} from './ui';

type ReleaseEvent={request_id:string;kind:string;action:string;target_id:string;status:string|null;created_at:string};
type History={available:{mocks:boolean;drafts:boolean};events:ReleaseEvent[]};
export function ProductionReleaseHistory(){
 const [history,setHistory]=useState<History|null>(null);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 async function load(){
  if(busy)return;
  setBusy(true);setError('');setHistory(null);
  try{const result=await admin<History>('/content-promotion/release-history');if(result.ok)setHistory(result.data);else setError(result.message);}
  finally{setBusy(false);}
 }
 return <section className={card+' space-y-3'} aria-label="Incoming releases and audit history">
  <h2 className="text-lg font-bold">Incoming Releases &amp; Audit History</h2>
  <p className="text-sm text-muted-foreground">Read-only local audit records. Existing production editing, user and payment operations are unchanged. This screen never sends content to staging.</p>
  <Button variant="outline" disabled={busy} onClick={()=>void load()}>{busy?'Loading…':'Load production release history'}</Button>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {history&&<div className="space-y-2">
   {(!history.available.mocks||!history.available.drafts)&&<p role="status" className="text-sm text-muted-foreground">One or more audit ledgers are not installed. Missing history is not evidence that no releases occurred.</p>}
   {history.events.length===0&&<p className="text-sm">No recorded releases in the available ledgers.</p>}
   {history.events.map(event=><div key={event.kind+':'+event.request_id} className="rounded-lg border p-3 text-sm"><strong>{event.kind} · {event.action}</strong><p className="break-all">{event.target_id}</p><p>{event.status||'Recorded'} · {event.created_at}</p><p className="break-all text-xs text-muted-foreground">Audit ID {event.request_id}</p></div>)}
  </div>}
 </section>;
}
