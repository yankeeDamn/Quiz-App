'use client';

import { AdminJobsManager } from '@/components/admin/admin-jobs-manager';
import { StudyPlanManager } from '@/components/study-plans/manager';
import { MonetizationTab } from '@/components/admin/monetization-tab';
import { Suspense, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowUpRight, ChevronRight, CreditCard, FileQuestion, GraduationCap, ShieldCheck, LayoutDashboard, Plus, RefreshCw } from 'lucide-react';
import { CommandPalette } from '@/components/ui/command-palette';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { CommandMetrics } from '@/components/admin/command-metrics';
import { QaTab } from '@/components/admin/qa-tab';
import { CashfreeSandboxAudit } from '@/components/admin/cashfree-sandbox-audit';
import { AdminOverview } from '@/components/admin/overview';
import { PlansTab } from '@/components/admin/plans-tab';
import { QuestionsTab } from '@/components/admin/questions-tab';
import { TestsTab } from '@/components/admin/tests-tab';
import { PracticeLibraryTab } from '@/components/admin/practice-library-tab';
import type { AdminSection } from '@/lib/admin';
import { ContentSyncWorkspace } from '@/components/admin/content-sync-workspace';
import {PublishingPipeline} from '@/components/admin/publishing-pipeline';

const SECTIONS = [
  { id:'content-sync', label:process.env.NEXT_PUBLIC_APP_ENV==='production'?'Incoming Releases & Audit History':'Content Sync & Publishing Center', icon:RefreshCw, description:'Inspect content and approved releases. Production writes require explicit environment and server authorization.' },
  { id:'jobs', label:'Jobs Manager', icon:FileQuestion, description:'Review government and private job listings and synchronize approved public sources.' },
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, description: 'Your content, publishing queue and service status at a glance.' },
  { id: 'study-plans', label: 'Study Plans', icon: GraduationCap, description: 'Build syllabus-based plans, preview daily tasks and manage publication.' },
  { id: 'monetization', label: 'Monetization, Ads & B2B', icon: CreditCard, description: 'Manage verified payments, sponsors, coaching portals and live events.' },
  { id: 'tests', label: 'Mocks & Tests Manager', icon: GraduationCap, description: 'Review, publish and manage Free and Pro mock tests.' },
  { id: 'questions', label: 'Question Bank', icon: FileQuestion, description: 'Search topics, import questions and maintain the practice library.' },
  { id: 'plans', label: 'User Plans & Manual Grants', icon: CreditCard, description: 'Review access and manage independently verified plan grants.' },
  { id: 'payments', label: 'Cashfree Payment Audit', icon: CreditCard, description: 'Inspect sandbox orders and verified webhook activity.' },
  { id: 'qa', label: 'Beta Learners & QA', icon: ShieldCheck, description: 'Staging invitations, feedback and release readiness.' },
] as const;

export function AdminWorkspacePage({initialSection='overview'}:{initialSection?:AdminSection}) {
  return <Suspense fallback={<p role="status" className="p-6 text-muted-foreground">Loading workspace…</p>}><WorkspaceContent initialSection={initialSection}/></Suspense>;
}
function WorkspaceContent({initialSection}:{initialSection:AdminSection}) {
  const value=useSearchParams().get('section');
  const section=value&&(SECTIONS.some(x=>x.id===value)||value==='practice'||value==='catalogue')?value as AdminSection:initialSection;
  const [createOpen,setCreateOpen]=useState(false);
  const [questionTopic,setQuestionTopic]=useState('');
  const [questionMock,setQuestionMock]=useState<string|undefined>();
  const [focusedMock,setFocusedMock]=useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const selected = SECTIONS.find((item) => item.id === (section==='practice'?'questions':section==='catalogue'?'tests':section)) ?? {label:'Overview', description:'Your content, publishing queue and service status at a glance.'};
  const navigate = (next: AdminSection,focusMock='') => {
    if(next==='tests')setFocusedMock(focusMock);
    setCreateOpen(false);
    const url=new URL(window.location.href);
    url.searchParams.set('section',next);
    if(url.href!==window.location.href)window.history.pushState(null,'',url);
    requestAnimationFrame(()=>heading.current?.focus());
  };
  return (
    <main className="min-w-0 flex-1">
            <div className="min-w-0 px-4 py-6 sm:px-7 lg:px-8 lg:py-8">
              <div className="mb-5 flex flex-wrap items-center gap-2"><CommandPalette items={SECTIONS.map(item=>({label:item.label,href:`/admin?section=${item.id}`}))} onSelect={href=>{const next=new URL(href,window.location.origin).searchParams.get("section");if(SECTIONS.some(item=>item.id===next))navigate(next as AdminSection);}}/><Button onClick={()=>setCreateOpen(true)}><Plus/> Create</Button></div><Dialog open={createOpen} onOpenChange={setCreateOpen}><DialogContent><DialogTitle>Create content</DialogTitle><DialogDescription>Open the existing editor to create a draft.</DialogDescription><Button onClick={()=>navigate("tests")}>Mock test editor</Button><Button onClick={()=>navigate("study-plans")}>Study plan editor</Button><Button onClick={()=>navigate("questions")}>Import questions</Button><Button asChild variant="outline"><Link href="/admin/ebooks">Existing ebook and PDF studio</Link></Button></DialogContent></Dialog><div className="mb-7 flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0"><p className="mb-3 flex items-center gap-2 text-xs font-medium text-muted-foreground">Workspace <ChevronRight className="h-3 w-3" /> {selected.label}</p><h1 ref={heading} tabIndex={-1} className="text-3xl font-bold tracking-tight focus:outline-none">{selected.label}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{selected.description}</p></div>
                <Button variant="outline" className="min-h-11 rounded-xl bg-card" asChild><Link href="/exampro">Open exam hall <ArrowUpRight /></Link></Button>
              </div>
              {(['questions','practice','tests','catalogue','study-plans'] as string[]).includes(section)&&<PublishingPipeline key={section} stage={section==='study-plans'?4:section==='tests'?2:section==='catalogue'?3:1}/>}{section==="overview"&&<CommandMetrics onNavigate={navigate}/>}<section id="admin-section" aria-label={selected.label} className="min-w-0">
                {section === 'content-sync' && <ContentSyncWorkspace/>}
                {section === 'jobs' && <AdminJobsManager/>}
                {section === 'study-plans' && <StudyPlanManager/>}
                {section === 'monetization' && <MonetizationTab/>}
                {section === 'overview' && <AdminOverview onNavigate={navigate} />}
                {(section === 'questions'||section === 'practice') && <div className="space-y-5"><div className="flex flex-wrap gap-2"><Button variant={section==='questions'?'default':'outline'} onClick={()=>navigate('questions')}>Database question bank</Button><Button variant={section==='practice'?'default':'outline'} onClick={()=>navigate('practice')}>Practice & IT library</Button></div>{section==='questions'?<QuestionsTab initialTopic={questionTopic} mockId={questionMock} onBackToMocks={()=>navigate('tests',questionMock??'')}/>:<PracticeLibraryTab/>}</div>}
                {(section === 'tests'||section==='catalogue') && <TestsTab key={section+focusedMock} initialView={section==='catalogue'?'live':'all'} initialTestId={focusedMock} onEditQuestions={(topic,testId)=>{setQuestionTopic(topic);setQuestionMock(testId);navigate('questions');}} />}
                {section === 'payments' && <CashfreeSandboxAudit/>}{section === 'qa' && <QaTab/>}
                {section === 'plans' && <PlansTab />}
              </section>
            </div>
    </main>
  );
}
