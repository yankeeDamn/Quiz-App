import type { Metadata } from "next";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { EbookWorkspace } from "@/components/certifications/ebook-workspace";

export const metadata: Metadata = { title: "Ebook Management | ExamPro", robots: {index:false,follow:false} };

export default async function Page({searchParams}:{searchParams:Promise<{ebook?:string;create?:string}>}) {
  const query = await searchParams;
  return <><Header/><main className="mx-auto w-full max-w-[100rem] min-w-0 flex-1 px-3 py-4 sm:px-6 sm:py-8"><EbookWorkspace workspace="ebooks" slug={typeof query.ebook==="string"?query.ebook:undefined} create={query.create==="1"}/></main><Footer/></>;
}
