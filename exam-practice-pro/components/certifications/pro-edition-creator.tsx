"use client";
import {useState} from "react";
import {Crown, LoaderCircle} from "lucide-react";
import {ebookAdminApi, type EbookTrack} from "@/lib/ebooks";
import {ebookFieldClass as input} from "./ebook-admin-ui";

export function ProEditionCreator({book,disabled,onBusyChange,onCreated}:{
 book:EbookTrack;disabled:boolean;onBusyChange:(busy:boolean)=>void;
 onCreated:(book:EbookTrack,message:string)=>void;
}){
 const [open,setOpen]=useState(false),[saving,setSaving]=useState(false);
 const [slug,setSlug]=useState(book.slug.slice(0,56).replace(/-+$/,"")+"-pro");
 const [title,setTitle]=useState(book.title.slice(0,166)+" — Pro Edition");
 const [pages,setPages]=useState(2),[download,setDownload]=useState(false),[copyPdf,setCopyPdf]=useState(true);
 const [ack,setAck]=useState(false),[error,setError]=useState("");
 async function create(){
  if(disabled||saving||!ack)return;
  setSaving(true);onBusyChange(true);setError("");
  try{
   const result=await ebookAdminApi<{ebook:EbookTrack;pdfCopied:boolean;publicPdfOmitted:boolean}>(
    "/"+encodeURIComponent(book.slug)+"/pro-edition",
    {method:"POST",body:{slug,title,sourceRevision:book.revision,freePreviewPages:pages,allowFullPdfDownload:download,copyUploadedPdf:copyPdf,acknowledged:true}},
   );
   if(!result.data){setError(result.error?.message||"Could not create the Pro edition. Check inventory before retrying if the result is unknown.");return;}
   const {ebook,pdfCopied,publicPdfOmitted}=result.data;
   onCreated(ebook,"Private Pro edition created. "+(pdfCopied?"Protected PDF copied and preview regenerated. ":publicPdfOmitted?"Source PDF link omitted; upload a protected PDF if needed. ":"No PDF copied. ")+"Review and add premium content before publishing.");
  }catch(e){setError(e instanceof Error?e.message:"Creation failed. Check inventory before retrying.");}
  finally{setSaving(false);onBusyChange(false);}
 }
 return <section className="space-y-3 rounded-2xl border border-border bg-card p-4" aria-label="Convert bundled ebook to Pro edition">
  <div className="flex flex-wrap items-center justify-between gap-3">
   <div><h3 className="flex items-center gap-2 font-bold"><Crown className="h-5 w-5"/> Convert to Pro Edition</h3><p className="text-sm text-muted-foreground">Create a separate premium draft; the original stays Free.</p></div>
   {!open&&<button type="button" disabled={disabled||saving} onClick={()=>setOpen(true)} className="min-h-11 rounded-xl bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50">Convert to Pro Edition</button>}
  </div>
  {disabled&&!saving&&<p className="text-xs text-muted-foreground">Save any unsaved source edits first.</p>}
  {open&&<div className="space-y-3">
   <p className="text-sm text-muted-foreground">Copies saved chapters, concept checks and final assessment. Previously public content is still public in the original; add genuinely new premium material. Public PDF links and linked test IDs are not copied. No student access grants, purchases or progress are copied.</p>
   <fieldset disabled={disabled||saving} className="grid gap-3 sm:grid-cols-2">
    <label className="grid gap-1 text-sm">New edition title<input className={input} value={title} maxLength={180} onChange={e=>setTitle(e.target.value)}/></label>
    <label className="grid gap-1 text-sm">New unique slug<input className={input} value={slug} maxLength={60} onChange={e=>setSlug(e.target.value)}/></label>
    <label className="grid gap-1 text-sm">Free PDF preview pages<input className={input} type="number" min={1} max={20} value={pages} onChange={e=>setPages(Number(e.target.value))}/></label>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={download} onChange={e=>setDownload(e.target.checked)}/> Allow authorized full PDF downloads</label>
    <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={copyPdf} onChange={e=>setCopyPdf(e.target.checked)}/> Copy uploaded PDF if present (regenerate protected preview)</label>
    <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/> I have rights to reuse this material and understand this creates a private draft, not a publication.</label>
   </fieldset>
   <div className="flex flex-wrap gap-2">
    <button type="button" disabled={disabled||saving||!ack||!Number.isInteger(pages)||pages<1||pages>20||title.trim().length<3||!/^[a-z0-9][a-z0-9-]{1,59}$/.test(slug)||slug===book.slug} onClick={()=>void create()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50">{saving&&<LoaderCircle className="h-4 w-4 animate-spin"/>}Create private Pro draft</button>
    <button type="button" disabled={saving} onClick={()=>setOpen(false)} className="min-h-11 rounded-xl border px-4 text-sm">Cancel</button>
   </div>
  </div>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </section>;
}
