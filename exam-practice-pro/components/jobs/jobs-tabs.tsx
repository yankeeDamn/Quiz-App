import Link from 'next/link';
import type {JobTrack} from '@/lib/jobs';
export function JobsTabs({track}:{track:JobTrack}){
 return <nav aria-label="Career tracks" className="mb-6 grid grid-cols-2 gap-2 rounded-xl border bg-card p-2">
 {([{id:'govt',label:'Govt Jobs'},{id:'it',label:'IT & Private Jobs'}] as const).map(t=><Link key={t.id} href={'/jobs?tab='+t.id} aria-current={track===t.id?'page':undefined} className={'rounded-lg px-3 py-3 text-center text-sm font-semibold '+(track===t.id?'bg-primary text-primary-foreground':'text-muted-foreground hover:bg-muted')}>{t.label}</Link>)}
 </nav>;
}
