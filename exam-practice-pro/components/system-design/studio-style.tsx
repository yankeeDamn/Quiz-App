import {
 Activity,ClipboardCheck,Database,EyeOff,FileText,Fingerprint,FlaskConical,Gauge,Layers,ListOrdered,Rocket,Router,
 Scissors,Search,Server,ShieldAlert,ShieldCheck,Sparkles,User,UserCheck,Workflow,Wrench,Zap,type LucideIcon,
} from 'lucide-react';

const ICONS:Record<string,LucideIcon>={
 client:User,auth:Fingerprint,ratelimit:Gauge,api:Server,orchestrator:Workflow,input_guard:ShieldAlert,output_guard:ShieldCheck,
 gateway:Router,llm:Sparkles,cache:Zap,docs:FileText,ingest:Scissors,vectordb:Search,reranker:ListOrdered,tool:Wrench,queue:Layers,
 human:UserCheck,state:Database,policy:EyeOff,ci:FlaskConical,release:Rocket,monitor:Activity,evals:ClipboardCheck,
};

/** Everyday names for the component groups. */
export const GROUP_NAMES:Record<string,string>={
 Entry:'Front door',Orchestration:'Coordinator',Safety:'Safety guards',Model:'AI brain',Knowledge:'Library',
 Actions:'Actions and people',Data:'Memory',Delivery:'Shipping',Operations:'Watch and test',
};

/** Coloured icon tile. The colour comes from the nearest `data-group`. */
export function PartIcon({type,className='h-8 w-8'}:{type:string;className?:string}){
 const Icon=ICONS[type]??Server;
 return <span aria-hidden="true" className={'grid shrink-0 place-items-center rounded-lg bg-[var(--g)] text-card '+className}><Icon className="h-[55%] w-[55%]"/></span>;
}
