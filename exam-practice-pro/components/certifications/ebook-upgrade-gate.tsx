"use client";

import Link from "next/link";
import { CheckoutButton } from "@/components/payments/micro-passes";

export function EbookUpgradeGate({
  previewPages = 2,
  compact = false,
  previewChapters,
  pdfOnly = false,
  chaptersOnly = false,
}: {
  previewPages?: number;
  compact?: boolean;
  previewChapters?: number;
  pdfOnly?: boolean;
  chaptersOnly?: boolean;
}) {
  return (
    <section
      className={`rounded-2xl border border-border bg-gradient-to-br from-surface-1 to-white p-5 text-foreground shadow-sm dark:border-border dark:from-surface-1/50 dark:to-surface-2 dark:text-white ${compact ? "my-4" : "my-6"}`}
      role="region"
      aria-label="Unlock full ebook"
    >
      <p className="text-xs font-bold uppercase tracking-widest text-accent-ink dark:text-accent-ink">
        Free preview complete
      </p>
      <h2 className="mt-2 text-xl font-bold">
        Continue reading with the IT ebook pass or Pro.
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {pdfOnly ? <>Read the first {previewPages} PDF pages free. Unlock the full PDF with verified access.</> :
          chaptersOnly ? <>Read the first {previewChapters ?? 2} chapters free. Remaining chapters and the final assessment require verified access.</> :
          <>Read the first {previewChapters ?? 2} chapters and {previewPages} PDF pages free. Unlock the remaining chapters, PDF and assessment with verified access.</>}
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <CheckoutButton code="IT_EBOOK_PACK_99" />
        <Link
          href="/pricing"
          className="inline-flex min-h-11 items-center rounded-xl border px-4 text-sm font-semibold"
        >
          Compare Pro plans
        </Link>
      </div>
    </section>
  );
}
