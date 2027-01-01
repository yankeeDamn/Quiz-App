'use client';

import {useState} from 'react';
import {Activity,ArrowRight,BrainCircuit,Check,CircleDot,Database,LockKeyhole,RotateCcw,ShieldCheck,Workflow,type LucideIcon} from 'lucide-react';

type N={id:string;title:string;subtitle:string;detail:string;risk:string;signal:string;icon:LucideIcon;group:string};
const maps:Record<'gh300'|'store',N[]> = {
gh300:[
{id:'ide',title:'Developer / IDE',subtitle:'Prompt + workspace',detail:'The IDE supplies the task and eligible workspace context. Keep secrets and restricted customer data out of prompts.',risk:'Excessive context may expose sensitive code.',signal:'Task and eligible workspace context are assembled.',icon:CircleDot,group:'ENTRY'},
{id:'policy',title:'Copilot policies',subtitle:'Org + repository controls',detail:'Apply content exclusions and public-code policy centrally, then verify effective behavior for the actual plan and client.',risk:'Prompt instructions are not access-control boundaries.',signal:'Organization and repository policy checks run before context is sent.',icon:ShieldCheck,group:'GOVERN'},
{id:'context',title:'Context selection',subtitle:'Relevant, bounded context',detail:'Only eligible context should be sent for inference. Remove committed credentials and rotate them; exclusions do not erase repository history.',risk:'Stale secrets may remain in history or other files.',signal:'Eligible context is filtered and bounded.',icon:Database,group:'CONTEXT'},
{id:'model',title:'Model service',subtitle:'Suggestion / agent plan',detail:'The service returns code or a proposed tool action. Treat output as untrusted and validate it against enterprise policy.',risk:'Generated code can be insecure or incorrect.',signal:'The model returns a suggestion or proposed action.',icon:BrainCircuit,group:'REASON'},
{id:'review',title:'Validation + review',subtitle:'Tests + human approval',detail:'Keep normal code review, tests, secret scanning, dependency checks and release approvals.',risk:'Unreviewed agent changes can reach production.',signal:'Tests and human review decide whether the change can proceed.',icon:Check,group:'VERIFY'}
],
store:[
{id:'chat',title:'Store chat',subtitle:'Authenticated shopper',detail:'The chat UI collects the request. The signed-in store session, not a typed order number, establishes identity.',risk:'Identity must be bound to every request.',signal:'A shopper request enters with a signed session.',icon:CircleDot,group:'ENTRY'},
{id:'api',title:'FastAPI + LangGraph',subtitle:'Agent orchestration',detail:'Validate the session, rate-limit traffic and run the agent graph. Persist state so another task can resume the conversation.',risk:'In-memory-only state is lost across restarts.',signal:'The API validates identity and routes the request through the graph.',icon:Workflow,group:'ORCHESTRATE'},
{id:'guard',title:'Guardrails',subtitle:'Input + tool text + output',detail:'Screen user messages, retrieved content, tool results and final replies. Tool permissions must also be enforced outside the model.',risk:'Reviews or tool text can contain prompt injection.',signal:'Untrusted text is screened; tool permissions remain deterministic.',icon:LockKeyhole,group:'PROTECT'},
{id:'llm',title:'LLM gateway + model',subtitle:'Plan, call tools, answer',detail:'A gateway centralizes retry, fallback and circuit-breaker behavior; the model chooses a tool but does not grant itself permissions.',risk:'Unbounded retries cause spend spikes and retry storms.',signal:'The model proposes a response or a narrowly defined tool call.',icon:BrainCircuit,group:'REASON'},
{id:'tools',title:'Policy + commerce tools',subtitle:'Vector search / Shopify / Razorpay',detail:'Retrieve policy chunks with sources, verify order ownership and issue only capped refunds with a stable idempotency key.',risk:'Unbounded refunds or unverified order access.',signal:'Policy is retrieved with citations; commerce actions pass server-side checks.',icon:Database,group:'TAKE ACTION'},
{id:'state',title:'Durable state + handoff',subtitle:'Chat / refund record / queue',detail:'Persist chats and refund records. Queue risky cases for human review with enough context to resume safely.',risk:'Lost state can lose handoffs or repeat money movement.',signal:'Conversation state and action outcomes are recorded before retry or handoff.',icon:ShieldCheck,group:'RECOVER'},
{id:'ops',title:'Monitoring + evaluations',subtitle:'Metrics / traces / eval CI',detail:'Track p95 latency, errors, spend and safety outcomes; replay saved chats and block regressions before release.',risk:'Healthy servers do not guarantee good answers.',signal:'Traces, cost, latency and safety outcomes are measured.',icon:Activity,group:'OBSERVE'}
]};
export function ArchitectureDiagram({mode='gh300'}:{mode?:'gh300'|'store'}) {
 const nodes=maps[mode];const [active,setActive]=useState(nodes[0].id);const [trace,setTrace]=useState(-1);
 const n=nodes.find(x=>x.id===active)||nodes[0];const tracing=trace>=0;const activeIndex=nodes.findIndex(x=>x.id===n.id);
 function nextTrace(){const next=trace>=nodes.length-1?-1:trace+1;setTrace(next);if(next>=0)setActive(nodes[next].id)}
 function reset(){setTrace(-1);setActive(nodes[0].id)}
 return <section className="ep-architecture mt-7 overflow-hidden rounded-3xl border bg-card shadow-sm">
  <div className="relative overflow-hidden border-b bg-gradient-to-br from-sky-500/10 via-indigo-500/5 to-transparent p-5 sm:p-7">
   <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-40 [background-image:radial-gradient(var(--control-border)_0.7px,transparent_0.7px)] [background-size:18px_18px]"/>
   <div className="relative flex flex-wrap items-start justify-between gap-4"><div className="max-w-2xl">
    <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[.16em] text-accent-ink"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary"/>Interactive system map</span>
    <h2 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">{mode==='gh300'?'From developer intent to governed code':'From shopper request to safe resolution'}</h2>
    <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">{mode==='gh300'?'Explore how context and policy controls protect the path from a Copilot suggestion to a reviewed change.':'Follow identity, agent reasoning, trusted tools, durable state and monitoring in a production-style support agent.'}</p>
   </div><div className="flex shrink-0 gap-2">
    <button type="button" onClick={nextTrace} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground shadow-sm transition hover:opacity-90"><Activity className="h-4 w-4"/>{tracing?'Next hop':'Trace a request'}</button>
    <button type="button" onClick={reset} aria-label="Reset architecture trace" className="inline-flex min-h-10 items-center justify-center rounded-xl border bg-background/80 px-3 transition hover:bg-muted"><RotateCcw className="h-4 w-4"/></button>
   </div></div>
   <div className="relative mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground"><span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-primary"/>{tracing?'Trace hop '+(trace+1)+' of '+nodes.length:'Select any component to inspect it'}</span><span>•</span><span>Simulated request flow · no external systems called</span></div>
  </div>
  <div className="p-4 sm:p-6">
   <div className="mb-3 flex items-center justify-between gap-3"><p className="text-xs font-bold uppercase tracking-[.15em] text-muted-foreground">Request path</p><p className="text-xs text-muted-foreground">{nodes.length} connected components</p></div>
   <div className="flex snap-x snap-mandatory items-stretch gap-2 overflow-x-auto pb-4">{nodes.map((x,i)=>{const Icon=x.icon;const selected=active===x.id;const passed=tracing&&i<=trace;return <div key={x.id} className="flex shrink-0 snap-start items-center gap-2">
    <button type="button" onClick={()=>{setActive(x.id);setTrace(i)}} aria-pressed={selected} className={'group relative w-44 rounded-2xl border p-3.5 text-left transition-all duration-300 sm:w-48 '+(selected?'border-primary bg-primary/10 shadow-lg shadow-primary/10 ring-1 ring-primary/30':'bg-background hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md')}>
     <div className="flex items-center justify-between gap-2"><span className="text-[10px] font-bold tracking-[.13em] text-muted-foreground">{String(i+1).padStart(2,'0')} / {String(nodes.length).padStart(2,'0')}</span>{passed?<Check className="h-4 w-4 text-emerald-500"/>:<Icon className={'h-4 w-4 '+(selected?'text-primary':'text-muted-foreground')}/>}</div>
     <span className="mt-4 block text-[10px] font-bold uppercase tracking-[.12em] text-accent-ink">{x.group}</span><span className="mt-1.5 block text-sm font-bold leading-5">{x.title}</span><span className="mt-1.5 block min-h-10 text-xs leading-5 text-muted-foreground">{x.subtitle}</span>
     <span className={'mt-3 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold '+(passed?'bg-emerald-500/10 text-emerald-600':'bg-muted text-muted-foreground')}>{passed?'In trace':'Inspect node'} <ArrowRight className="h-3 w-3"/></span>{selected&&<span className="absolute inset-x-4 -bottom-px h-0.5 rounded-full bg-primary"/>}
    </button>{i<nodes.length-1&&<div aria-hidden="true" className={'flex w-5 shrink-0 items-center justify-center '+(tracing&&i<trace?'text-primary':'text-muted-foreground/50')}><ArrowRight className="h-4 w-4"/></div>}
   </div>})}</div>
   <div className="grid gap-3 lg:grid-cols-[1.2fr_.8fr]">
    <div className="rounded-2xl border bg-background p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><span className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.13em] text-accent-ink"><CircleDot className="h-3 w-3"/>Component inspector</span><span className="text-xs tabular-nums text-muted-foreground">{activeIndex+1} of {nodes.length}</span></div>
     <h3 className="mt-4 text-xl font-bold">{n.title}</h3><p className="mt-2 text-sm leading-7 text-muted-foreground">{n.detail}</p><div className="mt-5 rounded-xl border border-primary/20 bg-primary/5 p-4"><p className="text-[10px] font-bold uppercase tracking-[.14em] text-accent-ink">What happens in this hop</p><p className="mt-2 text-sm leading-6">{tracing&&trace<activeIndex?'This component has not received the request yet. Advance the trace to see its event.':n.signal}</p></div>
    </div>
    <aside className="rounded-2xl border border-amber-500/25 bg-amber-500/[.045] p-5 sm:p-6"><span className="inline-flex items-center gap-2 rounded-full bg-amber-500/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.13em] text-amber-700 dark:text-amber-300"><ShieldCheck className="h-3.5 w-3.5"/>Design risk</span><h3 className="mt-4 text-lg font-bold">What can fail here?</h3><p className="mt-2 text-sm font-medium leading-6">{n.risk}</p><p className="mt-4 border-t border-amber-500/20 pt-4 text-xs leading-6 text-muted-foreground">Production check: define the trust boundary, required evidence and safe fallback before connecting this component to the next hop.</p></aside>
   </div>
   <div className="mt-4 flex flex-wrap gap-2">{['Identity before access','Model proposes; code enforces','Durable state before retry','Observe outcomes, not just uptime'].map((label,i)=><span key={label} className="inline-flex items-center gap-2 rounded-full border bg-muted/20 px-3 py-2 text-[11px] font-semibold"><span className="text-primary">{['01','02','03','04'][i]}</span>{label}</span>)}</div>
  </div>
 </section>
}
