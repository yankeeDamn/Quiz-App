import GovernmentJobsPage from '@/components/government-jobs/government-jobs-page';
import {Header} from '@/components/layout/header';
import {Footer} from '@/components/layout/footer';
import {JobsTabs} from '@/components/jobs/jobs-tabs';
import {JobsListings} from '@/components/jobs/listings';
export const metadata={title:'Jobs | ExamPro',description:'Government recruitment notices and IT career opportunities.'};
export default async function Page({searchParams}:{searchParams:Promise<{tab?:string|string[]}>}){
 const params=await searchParams;
 if(params.tab!=='it')return <GovernmentJobsPage/>;
 return <><Header/><main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8"><JobsTabs track="it"/><section className="rounded-2xl border bg-card p-6 sm:p-10"><p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">ExamPro career desk</p><h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-5xl">Career &amp; Recruitment Hub — Govt &amp; IT Jobs</h1><p className="mt-3 text-muted-foreground">Find technology and private-sector roles and prepare for your next career step.</p></section><JobsListings track="it"/><p className="mt-6 rounded-xl border p-4 text-sm text-muted-foreground">ExamPro is not a recruiter or employer. Listings may change, expire, or be restricted by location. We do not collect applications or guarantee employment. Confirm details and apply at the attributed source or official company portal. Job listings are free to browse.</p></main><Footer/></>;
}
