"use client";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { EbookStudio } from "./ebook-studio";
import { ebookApi, ebookAdminApi, type EbookSummary, type EbookTrack } from "@/lib/ebooks";

type Workspace = "ebooks" | "pdfs";
type WorkspaceState = { identity: string; owner: boolean; books: EbookSummary[]; initialBook?: EbookTrack; error?: string };
const library = "/certifications?tab=start-learning";

export function EbookWorkspace({ workspace, slug, create }: { workspace: Workspace; slug?: string; create?: boolean }) {
  const { data: session, status } = useSession();
  const identity = session?.user?.email?.toLowerCase() || "";
  const [state, setState] = useState<WorkspaceState | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (status !== "authenticated" || !identity) return;
    let active = true;
    async function load() {
      try {
        const caps = await ebookApi<{ isOwnerAdmin: boolean }>("/ebooks/capabilities");
        if (!caps.data) throw Error("Unable to verify ebook permissions.");
        const owner = caps.data.isOwnerAdmin === true;
        const result = owner ? await ebookAdminApi<{ ebooks: EbookSummary[] }>("") : await ebookApi<{ ebooks: EbookSummary[] }>("/ebooks");
        if (!result.data) throw Error(result.error?.message || "Unable to load ebook library.");
        const books = owner ? result.data.ebooks : result.data.ebooks.filter(b=>b.permissions?.canEdit);
        if (!owner && !books.length) throw Error("You do not have permission to manage ebooks.");
        let initialBook: EbookTrack | undefined;
        if (slug) {
          if (!/^[a-z0-9][a-z0-9-]{1,59}$/.test(slug) || !books.some(b=>b.slug===slug)) throw Error("Ebook not found or editing is not permitted.");
          const book = await ebookAdminApi<{ ebook: EbookTrack }>("/"+encodeURIComponent(slug));
          if (!book.data?.ebook?.permissions?.canEdit) throw Error(book.error?.message || "Editing is not permitted.");
          initialBook = book.data.ebook;
        }
        if (active) setState({identity,owner,books,initialBook});
      } catch (error) {
        if (active) setState({identity,owner:false,books:[],error:error instanceof Error?error.message:"Workspace unavailable."});
      }
    }
    void load();
    return ()=>{active=false;};
  },[identity,status,slug,retry]);
  if(status==="loading" || (status==="authenticated" && identity && state?.identity!==identity)) return <p role="status" className="p-6">Verifying ebook workspace access…</p>;
  if(status!=="authenticated" || !identity) return <section className="space-y-3 rounded-xl border p-6"><h1 className="text-xl font-bold">Sign in to manage ebooks</h1><p>Only authorized owners and editors may open this workspace.</p><Link className="underline" href={library}>Return to Start Learning</Link></section>;
  if(!state || state.error) return <section className="space-y-3 rounded-xl border p-6"><h1 className="text-xl font-bold">Workspace unavailable</h1><p role="alert">{state?.error}</p><button type="button" onClick={()=>{setState(null);setRetry(v=>v+1);}} className="rounded-lg border px-4 py-2">Retry</button><Link className="ml-4 underline" href={library}>Return to Start Learning</Link></section>;
  return <EbookStudio key={identity+":"+workspace+":"+(slug||"")} identity={identity} owner={state.owner} summaries={state.books} initialBook={state.initialBook} workspace={workspace} createPdfOnOpen={workspace==="pdfs" && create && !slug} onClose={()=>{window.location.assign(library);}} onSaved={()=>{ /* Studio refreshes its inventory after mutations; other tabs refresh on focus. */ }}/>;
}
