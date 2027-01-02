import type {Metadata} from 'next';
import Link from 'next/link';
import {Header} from '@/components/layout/header';
import {Footer} from '@/components/layout/footer';
import {ScenarioList} from '@/components/scenarios/scenario-list';
export const metadata:Metadata={title:'GH-300 Hands-on Scenarios',description:'Interactive GitHub Copilot architecture and governance decision scenarios.'};
export default function ScenariosPage(){return <><Header/><main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10"><p className="text-sm font-semibold text-accent-ink">GH-300 · GitHub Copilot</p><h1 className="mt-2 text-3xl font-bold">Hands-on System Design Scenarios</h1><p className="mt-3 max-w-2xl text-muted-foreground">Practice enterprise decisions around privacy, content exclusions, Copilot governance, agent workflows and code validation.</p><p className="mt-4"><Link href="/system-design/studio" className="font-semibold text-accent-ink underline underline-offset-4">Design your own AI system in the Architecture Studio →</Link></p><div className="mt-8"><ScenarioList/></div></main><Footer/></>}