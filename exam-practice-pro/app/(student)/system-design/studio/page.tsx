import type {Metadata} from 'next';
import {Header} from '@/components/layout/header';
import {Footer} from '@/components/layout/footer';
import {ArchitectureStudio} from '@/components/system-design/architecture-studio';
export const metadata:Metadata={title:'AI Architecture Studio',description:'Design an AI system, trace a request through it, test failures and get an instant architecture review.'};
export default function StudioPage(){return <><Header/><main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8"><p className="text-sm font-semibold text-accent-ink">Hands-on AI system design</p><h1 className="mt-2 text-3xl font-bold sm:text-4xl">AI Architecture Studio</h1><p className="mt-3 max-w-2xl text-muted-foreground">Build the system yourself, trace a request through it, break a component and see what the review says. Your designs are saved in this browser.</p><ArchitectureStudio/></main><Footer/></>}
