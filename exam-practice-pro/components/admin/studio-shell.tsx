'use client';

import { Suspense, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useSession, signOut } from 'next-auth/react';
import { ArrowUpRight, BookOpen, CreditCard, FileQuestion, GraduationCap, LayoutDashboard, LoaderCircle, Menu, PanelLeftClose, PanelLeftOpen, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { admin, type Call } from '@/lib/admin';
import { clearTokenCache } from '@/lib/api';

function leaveWorkspace(){clearTokenCache();void signOut({callbackUrl:'/'});}

const items = [
  { href:'/admin?section=jobs', section:'jobs', label:'Jobs Manager', icon:FileQuestion },
  { href:'/admin', section:'overview', label:'Overview & Launch Checklist', icon:LayoutDashboard },
  { href:'/admin/questions', section:'questions', label:'Question Bank & Bulk Import', icon:FileQuestion },
  { href:'/admin/mocks', section:'tests', label:'Mock Tests & Exam Builder', icon:GraduationCap },
  { href:'/admin/study-plans', section:'study-plans', label:'Study Plans & Daily Tasks', icon:GraduationCap },
  { href:'/admin/ebooks', section:'ebooks', label:'Ebooks & Chapter Studio', icon:BookOpen },
  { href:'/admin/content-sync', section:'content-sync', label:process.env.NEXT_PUBLIC_APP_ENV==='production'?'Incoming Releases & Audit History':'Content Sync & Publishing Center', icon:RefreshCw },
  { href:'/admin/monetization', section:'monetization', label:'Users, Subscriptions & Cashfree Orders', icon:CreditCard },
  { href:'/admin?section=plans', section:'plans', label:'User Plans & Manual Grants', icon:Users },
  { href:'/admin?section=payments', section:'payments', label:'Cashfree Payment Audit', icon:CreditCard },
  { href:'/admin?section=qa', section:'qa', label:'Beta Learners & QA', icon:ShieldCheck },
] as const;

function Navigation({collapsed=false,onNavigate}:{collapsed?:boolean;onNavigate?:()=>void}) {
  const pathname=usePathname(), search=useSearchParams();
  const query=search.get('section');
  const section=query==='catalogue'?'tests':query==='practice'?'questions':query;
  return <nav aria-label="Admin sections" className="grid gap-1">
    {items.map(item=>{
      const active=section ? item.section===section : pathname===item.href || (item.href!=='/admin'&&!item.href.includes('?')&&pathname.startsWith(item.href+'/'));
      return <Link key={item.href} href={item.href} onClick={onNavigate} aria-current={active?'page':undefined} aria-label={item.label} title={collapsed?item.label:undefined} className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${active?'bg-accent-soft text-foreground':'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
        <item.icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true"/>{!collapsed&&<span>{item.label}</span>}
      </Link>;
    })}
    {!collapsed&&<div className="mt-4 grid gap-3 border-t pt-4 px-3 text-sm text-muted-foreground">
      {process.env.NEXT_PUBLIC_INSTITUTES_ENABLED==='true'&&<Link href="/admin/institutes" onClick={onNavigate}>Institute applications</Link>}
      <Link href="/admin/design-system" onClick={onNavigate}>Design system</Link>
      <Link href="/jobs" onClick={onNavigate}>Jobs</Link>
    </div>}
  </nav>;
}

function Workspace({children,account}:{children:ReactNode;account:string}) {
  const [collapsed,setCollapsed]=useState(false),[mobileOpen,setMobileOpen]=useState(false),[guide,setGuide]=useState(false);
  const environment=process.env.NEXT_PUBLIC_APP_ENV|| (process.env.NODE_ENV==='development'?'local':'not configured');
  return <div className={`ep-admin grid min-h-dvh w-full min-w-0 flex-1 bg-background ${collapsed?'lg:grid-cols-[76px_minmax(0,1fr)]':'lg:grid-cols-[240px_minmax(0,1fr)]'}`}>
    <aside className="sticky top-0 hidden h-dvh min-w-0 self-start overflow-y-auto border-r bg-card lg:block">
      <div className="space-y-5 p-4">
        <Button variant="ghost" size="icon" aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} aria-expanded={!collapsed} onClick={()=>setCollapsed(v=>!v)}>{collapsed?<PanelLeftOpen/>:<PanelLeftClose/>}</Button>
        {!collapsed&&<div className="px-3"><p className="text-xs font-bold uppercase tracking-widest text-accent-ink">ExamPro</p><p className="text-lg font-bold">Admin Studio</p></div>}
        <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading sections…</p>}><Navigation collapsed={collapsed}/></Suspense>
        {!collapsed&&<div className="rounded-xl border p-3 text-xs"><p className="font-semibold">Verified administrator</p><p className="mt-1 break-all text-muted-foreground">{account}</p></div>}
      </div>
    </aside>
    <div className="min-w-0">
      <header className="sticky top-0 z-30 flex flex-wrap items-center gap-2 border-b bg-card px-4 py-3 sm:px-6">
        <Button variant="outline" className="lg:hidden" onClick={()=>setMobileOpen(true)}><Menu/> Sections</Button>
        <span className="text-sm font-semibold">Admin Studio</span>
        <span className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground">Environment: {environment}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild><Link href="/" target="_blank" rel="noopener noreferrer">Preview Student View <ArrowUpRight/></Link></Button>
          <Button variant="outline" size="sm" aria-expanded={guide} aria-controls="admin-workflow-guide" onClick={()=>setGuide(v=>!v)}>Workflow Guide</Button>
          <Button variant="ghost" size="sm" onClick={leaveWorkspace}>Sign out</Button>
        </div>
      </header>
      {guide&&<section id="admin-workflow-guide" aria-label="Workflow Guide" className="mx-4 mt-4 rounded-xl border bg-card p-4 text-sm sm:mx-6"><p className="font-semibold">Content publishing workflow</p><p className="mt-2 text-muted-foreground">Review questions, configure mock sections, verify catalogue readiness, then attach eligible practice to a study plan. Publication requires the existing review and access checks.</p><Button variant="link" asChild><Link href="/admin">Open workspace overview</Link></Button></section>}
      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto"><DialogTitle>Workspace sections</DialogTitle><DialogDescription>Open an administration screen.</DialogDescription><Suspense fallback={<p>Loading sections…</p>}><Navigation onNavigate={()=>setMobileOpen(false)}/></Suspense></DialogContent>
      </Dialog>
      {children}
    </div>
  </div>;
}

// Unmount the authorization check on logout or identity change so an old approval can never be reused.
export function AdminStudioShell({children}:{children:ReactNode}) {
  const {data:session,status}=useSession(), account=session?.user?.email;
  if(status==='authenticated'&&account)return <AccountGate key={account} account={account}>{children}</AccountGate>;
  return <GateNotice state={status==='loading'?'loading':'signin'}/>;
}

function AccountGate({account,children}:{account:string;children:ReactNode}) {
  const [check,setCheck]=useState<Call<unknown>|null>(null),[retry,setRetry]=useState(0);
  useEffect(()=>{
    let cancelled=false;
    void admin('/me').then(result=>{if(!cancelled)setCheck(result);});
    return ()=>{cancelled=true;};
  },[account,retry]);
  if(check?.ok)return <Workspace account={account}>{children}</Workspace>;
  if(!check)return <GateNotice state="loading"/>;
  if(check.status===401)return <GateNotice state="signin"/>;
  return <GateNotice state="error" account={account} message={check.status===403&&/not an admin/i.test(check.message)?'This account does not have admin access.':check.message} onRetry={()=>{setCheck(null);setRetry(v=>v+1);}}/>;
}

function GateNotice({state,account,message,onRetry}:{state:'loading'|'signin'|'error';account?:string;message?:string;onRetry?:()=>void}) {
  const pathname=usePathname();
  return <main className="mx-auto w-full max-w-xl flex-1 px-4 py-16 sm:py-24"><div className="rounded-3xl border bg-card p-8 shadow-sm">
    <ShieldCheck className="mb-5 h-10 w-10 text-accent-ink" aria-hidden="true"/>
    <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">ExamPro workspace</p>
    <h1 className="mt-2 text-2xl font-bold">{state==='error'?'Workspace unavailable':'Owner administration'}</h1>
    {state==='signin'?<><p className="mt-4 text-sm text-muted-foreground">Sign in with your authorized Google or GitHub account to manage ExamPro.</p><Button className="mt-6" asChild><Link href={`/auth/signin?callbackUrl=${encodeURIComponent(pathname)}`}>Sign in to workspace</Link></Button></>:state==='error'?<div role="alert" className="mt-5 space-y-3 text-sm"><p>{message}</p><p className="break-words text-muted-foreground">Signed in as {account}</p><Button variant="outline" onClick={onRetry}>Try again</Button><Button variant="ghost" onClick={leaveWorkspace}>Sign out</Button></div>:<p className="mt-5 flex items-center gap-2 text-sm text-muted-foreground" role="status"><LoaderCircle className="h-4 w-4 animate-spin"/> Checking your account…</p>}
  </div></main>;
}
