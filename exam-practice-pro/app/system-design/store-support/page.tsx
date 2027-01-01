import type {Metadata} from 'next';
import {Header} from '@/components/layout/header';
import {Footer} from '@/components/layout/footer';
import {StoreSupportLab} from '@/components/system-design/store-support-lab';
export const metadata:Metadata={title:'Store Support Assistant · AI System Design Lab',description:'Interactive Agentic RAG lab covering policy retrieval, order access, safe refunds, handoff and evaluation.'};
export default function StoreSupportPage(){return <><Header/><StoreSupportLab/><Footer/></>}
