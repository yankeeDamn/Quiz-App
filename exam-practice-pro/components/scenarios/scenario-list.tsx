'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {api} from '@/lib/api';
type Scenario={slug:string;track:string;domain:string;title:string;difficulty:string;is_free:boolean};
export function ScenarioList({compact=false}:{compact?:boolean}){
 const [items,setItems]=useState<Scenario[]>([]),[error,setError]=useState('');
 useEffect(()=>{let active=true;void api<{scenarios:Scenario[]}>('/api/v1/scenarios',{optionalAuth:true}).then(r=>{if(!active)return;if(r.success)setItems(r.data?.scenarios||[]);else setError(r.error?.message||'Scenarios are temporarily unavailable.');});return()=>{active=false}},[]);
 if(error)return <p className="text-sm text-muted-foreground">{error}</p>;
 if(!items.length)return <p className="text-sm text-muted-foreground">Loading GH-300 scenarios…</p>;
 return <div className={compact?'grid gap-4 md:grid-cols-2':'grid gap-5 md:grid-cols-2'}>
 {items.map(s=><article key={s.slug} className="rounded-2xl border bg-card p-5 shadow-sm">
  <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">{s.is_free?'Free':'Pro'}</span><span className="text-xs text-muted-foreground">{s.difficulty}</span></div>
  <h2 className="mt-3 text-lg font-bold">{s.title}</h2><p className="mt-2 text-sm text-muted-foreground">{s.domain}</p>
  <Link className="mt-4 inline-flex font-semibold text-accent-ink underline underline-offset-4" href={'/scenarios/'+s.slug}>Open scenario →</Link>
 </article>)}
 </div>
}