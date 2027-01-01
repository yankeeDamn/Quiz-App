"use client";

import { useState } from "react";
import {
  BookOpenCheck,
  ShieldCheck,
  Sparkles,
  Database,
  MessageSquareText,
  Gauge,
  LockKeyhole,
  Target,
  CheckCircle2,
  CalendarDays,
} from "lucide-react";

const domains = [
  { name: "Copilot features", weight: "25–30%", value: 30, icon: Sparkles, topics: "Chat modes, inline suggestions, CLI, Spaces, pull-request summaries, agents, MCP and plan differences." },
  { name: "Responsible AI", weight: "15–20%", value: 20, icon: ShieldCheck, topics: "Human review, fairness, reliability, privacy, inclusiveness, transparency, accountability and IP." },
  { name: "Data & architecture", weight: "10–15%", value: 15, icon: Database, topics: "Prompt context, request flow, filtering, IDE setup, supported languages and service boundaries." },
  { name: "Prompting & context", weight: "10–15%", value: 15, icon: MessageSquareText, topics: "Specific prompts, examples, role/context framing, slash commands and relevant files." },
  { name: "Developer productivity", weight: "10–15%", value: 15, icon: Gauge, topics: "Use across the SDLC, tests, documentation, code review and productivity measurement." },
  { name: "Privacy & safeguards", weight: "10–15%", value: 15, icon: LockKeyhole, topics: "Content exclusions, public-code matching, sandboxing, local controls and safeguard limitations." },
];

const plan = [
  { title: "Week 1 · Responsible AI", detail: "Learn the principles, human review, security and IP scenarios." },
  { title: "Week 2 · Features", detail: "Compare chat, inline completions, CLI, Spaces, agents and plan capabilities." },
  { title: "Week 3 · Architecture", detail: "Trace prompt → context → service → filtering → response at a conceptual level." },
  { title: "Week 4 · Prompting", detail: "Practise specific prompts, examples, context selection and slash commands." },
  { title: "Week 5 · Productivity", detail: "Map Copilot to planning, coding, testing, documentation and review." },
  { title: "Week 6 · Privacy + revision", detail: "Review exclusions and safeguards, then revisit weak domains and practise questions." },
];

export function Gh300BlueprintVisual() {
  const [done, setDone] = useState<number[]>([]);
  const [showPlan, setShowPlan] = useState(true);
  const percent = Math.round((done.length / plan.length) * 100);

  return (
    <section className="my-8 space-y-7" aria-label="Interactive GH-300 exam blueprint">
      <div className="overflow-hidden rounded-3xl border bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white shadow-sm">
        <div className="grid gap-6 p-6 sm:p-8 md:grid-cols-[1.4fr_0.8fr] md:items-center">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-indigo-100">
              <BookOpenCheck className="h-4 w-4" /> CERTIFICATION ROADMAP
            </p>
            <h2 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">Know the blueprint. Practise the decisions.</h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-200">
              Use this as a study dashboard: understand the exam domains, focus on higher-weight areas, and track a six-week revision plan.
            </p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/10 p-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-100">Passing score</p>
            <div className="mt-1 flex items-baseline gap-2"><span className="text-5xl font-black">700</span><span className="text-sm text-slate-300">/ scaled score</span></div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full w-[70%] rounded-full bg-indigo-300" /></div>
            <p className="mt-2 text-xs leading-5 text-slate-300">A scaled score is not necessarily 70% correct. Confirm current exam details in Microsoft Learn before booking.</p>
          </div>
        </div>
      </div>

      <div>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div><p className="text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-indigo-300">Exam map</p><h2 className="mt-1 text-xl font-bold">Six domains at a glance</h2></div>
          <p className="text-xs text-muted-foreground">Approximate objective weight ranges</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {domains.map((domain, index) => {
            const Icon = domain.icon;
            return <article key={domain.name} className="rounded-2xl border bg-card p-5 transition-shadow hover:shadow-md">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"><Icon className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{index + 1}. {domain.name}</h3><span className="rounded-full border px-2.5 py-1 text-xs font-bold">{domain.weight}</span></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-indigo-500" style={{ width: (domain.value / 30 * 100) + "%" }} /></div></div>
              </div>
              <p className="mt-4 text-sm leading-6 text-muted-foreground">{domain.topics}</p>
            </article>;
          })}
        </div>
      </div>

      <div className="rounded-2xl border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600"><CalendarDays className="h-5 w-5" /></span><div><h2 className="font-bold">Your six-week study plan</h2><p className="text-xs text-muted-foreground">{done.length} of {plan.length} milestones complete</p></div></div>
          <button type="button" onClick={() => setShowPlan(!showPlan)} aria-expanded={showPlan} className="min-h-10 rounded-xl border px-3 text-sm font-semibold">{showPlan ? "Hide plan" : "Show plan"}</button>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: percent + "%" }} /></div>
        {showPlan && <div className="mt-4 space-y-2">{plan.map((item, index) => <label key={item.title} className="flex cursor-pointer items-start gap-3 rounded-xl border p-3 hover:bg-muted/40"><input type="checkbox" checked={done.includes(index)} onChange={(event) => setDone(current => event.target.checked ? [...current, index] : current.filter(value => value !== index))} className="mt-1 h-4 w-4 accent-emerald-600" /><span className="flex-1"><span className="block text-sm font-semibold">{item.title}</span><span className="mt-1 block text-sm leading-6 text-muted-foreground">{item.detail}</span></span>{done.includes(index) && <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />}</label>)}</div>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5"><Target className="h-5 w-5 text-amber-600" /><h3 className="mt-3 font-bold">Exam decision rule</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">When several answers seem plausible, prefer the option that protects data, follows policy, keeps a human accountable, and validates generated output.</p></div>
        <div className="rounded-2xl border bg-card p-5"><BookOpenCheck className="h-5 w-5 text-indigo-600 dark:text-indigo-300" /><h3 className="mt-3 font-bold">How to use this page</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">Read the domain cards, tick off weekly milestones, then continue to the detailed domain chapters and their concept checks.</p></div>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">Study aid, not an official Microsoft exam blueprint. Domain weights, product names, plan entitlements and exam objectives can change; verify the current GH-300 study guide on Microsoft Learn.</p>
    </section>
  );
}
