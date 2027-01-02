import type {Metadata} from 'next';
import {Header} from '@/components/layout/header';
import {Footer} from '@/components/layout/footer';
import {ScenarioSimulator} from '@/components/scenarios/scenario-simulator';
export const metadata:Metadata={title:'Interactive GH-300 Scenario',description:'Build and evaluate a GitHub Copilot enterprise decision.'};
export default async function ScenarioDetailPage({params}:{params:Promise<{slug:string}>}){const {slug}=await params;return <><Header/><ScenarioSimulator slug={slug}/><Footer/></>}