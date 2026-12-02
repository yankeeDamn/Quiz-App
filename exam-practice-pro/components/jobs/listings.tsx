'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {api,API_BASE_URL} from '@/lib/api';
import {closingSoon,fallbackPortals,govtFilters,itFilters,matchesJob,safeApplyUrl,safePrepLink,type JobListing,type JobTrack} from '@/lib/jobs';

const TTL=6*60*60*1000;
export function JobsListings({track,search:externalSearch,filter:externalFilter}:{track:JobTrack;search?:string;filter?:string}){
 const [jobs,setJobs]=useState<JobListing[]>([]),[search,setSearch]=useState(''),[filter,setFilter]=useState('All'),[loading,setLoading]=useState(true),[message,setMessage]=useState(''),[reload,setReload]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  const key='exampro:career-jobs:v1:'+API_BASE_URL;
  const timeout=setTimeout(()=>controller.abort(),10000);
  let alive=true;
  void api<JobListing[]>('/api/v1/jobs',{public:true,signal:controller.signal}).then(r=>{
   if(!alive)return;
   if(r.success&&Array.isArray(r.data)){setJobs(r.data);setMessage('');try{localStorage.setItem(key,JSON.stringify({at:Date.now(),jobs:r.data}));}catch{}}
   else{
    let cached:JobListing[]=[];
    try{const data=JSON.parse(localStorage.getItem(key)||'null');if(data&&Date.now()-data.at<TTL&&Array.isArray(data.jobs))cached=data.jobs;}catch{}
    setJobs(cached);setMessage(cached.length?'Showing saved listings from the last six hours. Availability may have changed.':'Job feed unavailable. Check the source portals directly.');
   }
   setLoading(false);
  }).catch(()=>{if(alive){setMessage('Job feed unavailable.');setLoading(false);}}).finally(()=>clearTimeout(timeout));
  return()=>{alive=false;clearTimeout(timeout);controller.abort();};
 },[reload]);
 const visible=jobs.filter(j=>matchesJob(j,track,externalSearch??search,externalFilter??filter));
 return <section className="my-6 space-y-4" aria-label={track==='govt'?'Curated recruitment notices':'IT and private jobs'}>
 <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">{track==='govt'?'Curated recruitment notices':'Explore technology careers'}</h2><p className="text-sm text-muted-foreground">Published listings from reviewed sources. Confirm eligibility and location before applying.</p></div><button type="button" disabled={loading} onClick={()=>{setLoading(true);setReload(x=>x+1)}} className="rounded-lg border px-4 py-2 text-sm">Refresh</button></div>
 {externalSearch===undefined&&<input type="search" aria-label="Search jobs" placeholder="Search role, company, skills or location" value={search} onChange={e=>setSearch(e.target.value)} className="w-full rounded-xl border bg-background px-4 py-3"/>}
 {externalFilter===undefined&&<div className="flex flex-wrap gap-2">{(track==='it'?itFilters:govtFilters).map(f=><button key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)} className={'rounded-full border px-3 py-2 text-sm '+(filter===f?'bg-primary text-primary-foreground':'bg-card')}>{f}</button>)}</div>}
 {loading&&<p role="status" className="text-sm text-muted-foreground">Checking listings…</p>}
 {message&&<p role="status" className="rounded-xl border bg-muted p-3 text-sm">{message}</p>}
 {!loading&&!visible.length&&<p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">No published jobs match these filters. Check again or visit the original recruitment portals.</p>}
 <div className="grid gap-4 md:grid-cols-2">{visible.map(j=><JobCard key={j.id} job={j}/>)}</div>
 {track==='it'&&<div className="rounded-xl border bg-card p-4"><h3 className="font-semibold">Browse original career portals</h3><p className="mt-1 text-sm text-muted-foreground">These are directory links, not verified openings.</p><div className="mt-3 flex flex-wrap gap-3">{fallbackPortals.map(p=><a key={p.url} href={p.url} target="_blank" rel="noopener noreferrer" className="text-sm underline">{p.name} ↗</a>)}</div></div>}
 </section>;
}
function JobCard({job:j}:{job:JobListing}){
 const url=safeApplyUrl(j.applyUrl);
 const prep=safePrepLink(j.prepLink)||(j.track==='govt'?'/india-mocks':'/certifications?tab=start-learning');
 const share=()=>{const link=window.location.origin+'/jobs?tab='+j.track;const text=j.title+' — '+j.organization+' | '+j.location+' | '+j.sourceName+' | '+(url||'')+' | '+link;window.open('https://wa.me/?text='+encodeURIComponent(text),'_blank','noopener,noreferrer');};
 return <article className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-sm">
 <div className="flex flex-wrap gap-2 text-xs font-semibold">{j.isFeatured&&<span className="rounded-full border px-2 py-1">Featured</span>}<span className="rounded-full bg-muted px-2 py-1">{j.category}</span>{j.isRemote&&<span className="rounded-full bg-muted px-2 py-1">Remote · check region</span>}<span className="rounded-full border px-2 py-1">via {j.sourceName}</span></div>
 <div><h3 className="text-lg font-bold">{j.title}</h3><p className="text-sm text-muted-foreground">{j.organization} · {j.location}</p></div>
 <p className="text-sm font-semibold">{j.vacanciesOrSalary}</p>
 {j.deadlineDate&&<p className={'text-sm '+(closingSoon(j.deadlineDate)?'font-semibold text-amber-700 dark:text-amber-300':'')}>Apply by {j.deadlineDate}</p>}
 <div className="flex flex-wrap gap-2">{j.eligibilityOrSkills.map((tag,i)=><span key={tag+i} className="rounded-md bg-muted px-2 py-1 text-xs">{tag}</span>)}</div>
 <p className="text-sm leading-relaxed text-muted-foreground">{j.summary}</p>
 <div className="mt-auto flex flex-wrap gap-2">{url&&<a href={url} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">{j.track==='govt'?'Apply on official portal':'View listing / apply'} ↗</a>}<Link href={prep} className="rounded-lg border px-3 py-2 text-sm font-semibold">{j.prepLabel||(j.track==='govt'?'Practice mock tests':'Prep with ebooks & certs')} →</Link><button onClick={share} type="button" className="rounded-lg border px-3 py-2 text-sm">Share on WhatsApp</button></div>
 </article>;
}
