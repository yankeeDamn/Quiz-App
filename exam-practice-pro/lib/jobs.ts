export type JobTrack = 'govt' | 'it';
export type JobStatus = 'published' | 'draft' | 'expired';
export interface JobListing {
 id:string; track:JobTrack; title:string; organization:string; category:string; location:string;
 isRemote?:boolean; vacanciesOrSalary:string; eligibilityOrSkills:string[]; summary:string;
 deadlineDate?:string; applyUrl:string; sourceName:string; prepLink?:string; prepLabel?:string;
 isFeatured:boolean; status:JobStatus; postedAt:string;
}
export interface SyncResult {provider:string;state:string;imported:number;succeeded_at?:string;attempted_at?:string}
export interface JobInventory {jobs:JobListing[];sync:{providers:string[];results:SyncResult[]}}
export const govtFilters=['All','SSC','Banking','Railways','UPSC / PSC','Closing Soon'];
export const itFilters=['All','Python & AI','Java & Backend','Cloud & DevOps','Remote','India / Hybrid'];
export const indiaToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function closingSoon(date?:string) {
 if(!date)return false;
 const days=(Date.parse(date)-Date.parse(indiaToday()))/86400000;
 return days>=0&&days<7;
}
export function matchesJob(job:JobListing,track:JobTrack,search:string,filter:string){
 if(job.track!==track||job.status!=='published'||(job.deadlineDate&&job.deadlineDate<indiaToday()))return false;
 if(search&&!([job.title,job.organization,job.location,job.category,...job.eligibilityOrSkills].join(' ').toLowerCase().includes(search.trim().toLowerCase())))return false;
 if(filter==='All')return true;
 if(filter==='Closing Soon')return closingSoon(job.deadlineDate);
 if(filter==='Remote')return job.isRemote===true;
 if(filter==='India / Hybrid')return /india|hybrid|bengaluru|bangalore|mumbai|delhi|hyderabad|pune|kolkata|chennai|gurugram|noida/i.test(job.location);
 if(filter==='UPSC / PSC')return /upsc|psc/i.test(job.category);
 return job.category===filter;
}
export const fallbackPortals=[
 {name:'Jobicy remote jobs',url:'https://jobicy.com/jobs'},
 {name:'National Career Service (India)',url:'https://www.ncs.gov.in/'},
];
export function safeApplyUrl(value:string){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port?u.href:null;}catch{return null;}}
export function safePrepLink(value?:string){return value&&/^\/(?:india-mocks|certifications|study-plans)(?:\/[a-z0-9-]+)*\/?(?:\?tab=start-learning)?$/.test(value)?value:undefined;}
