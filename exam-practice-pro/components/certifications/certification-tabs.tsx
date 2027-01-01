"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpen, GraduationCap, Workflow } from "lucide-react";
import { StartLearningHub } from "./start-learning-hub";
import { ScenarioList } from "@/components/scenarios/scenario-list";
export function CertificationTabs({ children }: { children: React.ReactNode }) {
 const query=useSearchParams(),router=useRouter();
 const active=query.get("tab")==="start-learning"?"start-learning":query.get("tab")==="scenarios"?"scenarios":"practice";
 const change=(tab:string)=>{const next=new URLSearchParams(query.toString());next.set("tab",tab);router.replace(`/certifications?${next.toString()}`,{scroll:false});};
 const tabs=[{id:"practice",label:"Certification Practice",icon:GraduationCap},{id:"start-learning",label:"Start Learning",icon:BookOpen},{id:"scenarios",label:"Hands-on Scenarios",icon:Workflow}] as const;
 return <><div role="tablist" aria-label="IT career tracks" className="mt-8 flex w-fit max-w-full flex-wrap gap-1 rounded-2xl border bg-muted/50 p-1.5">
 {tabs.map(tab=><button key={tab.id} id={`tab-${tab.id}`} type="button" role="tab" aria-selected={active===tab.id} aria-controls={`panel-${tab.id}`} onClick={()=>change(tab.id)} onKeyDown={event=>{if(event.key==="ArrowLeft"||event.key==="ArrowRight"){event.preventDefault();const i=tabs.findIndex(t=>t.id===active);const next=tabs[(i+(event.key==="ArrowRight"?1:tabs.length-1))%tabs.length];change(next.id);document.getElementById(`tab-${next.id}`)?.focus();}}} className={`flex min-h-11 items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition-colors sm:px-5 ${active===tab.id?"bg-card text-accent-ink shadow-sm dark:text-accent-ink":"text-muted-foreground hover:text-foreground"}`}><tab.icon className="hidden h-4 w-4 sm:block"/>{tab.label}</button>)}
 </div><section role="tabpanel" id={`panel-${active}`} aria-labelledby={`tab-${active}`} className="mt-8">
 {active==="start-learning"?<StartLearningHub/>:active==="scenarios"?<div><div className="mb-5"><h2 className="text-xl font-bold">GitHub Copilot GH-300 · Hands-on Scenarios</h2><p className="mt-2 text-sm text-muted-foreground">Interactive enterprise decision exercises. Start with content exclusions and data flow, then unlock the agent-mode and MCP rollout scenario.</p></div><ScenarioList compact/></div>:children}
 </section></>;
}