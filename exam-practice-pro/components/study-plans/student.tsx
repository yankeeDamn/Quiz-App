"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { ArrowRight, BookOpen, CalendarDays, CheckCircle2, ChevronDown, Clock3, Download, ExternalLink, FileText, GraduationCap, ListChecks, LockKeyhole, Play, RotateCcw, Sparkles, Target } from "lucide-react";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { Button } from "@/components/ui/button";
import {
  study,
  type StudyPlan,
  type StudyCatalogue,
  type StudyTrack,
  type StudyDay,
  type StudyQuestion,
} from "@/lib/study-plans";
import { admin } from "@/lib/admin";
const card = "min-w-0 rounded-2xl border border-border/80 bg-card p-4 shadow-sm sm:p-6";

// Only format literal HTTPS links in existing author-supplied text. Never render
// HTML or grant access to protected assets through this presentation helper.
function LearningText({ value, className = "" }: { value: string; className?: string }) {
  return <p className={"whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed " + className}>
    {value.split(/(https:\/\/[^\s<>"']+)/g).map((part, i) => {
      if (i % 2 === 0) return part;
      const match = part.match(/^(.*?)([.,;:!?\])]+)?$/);
      const candidate = match?.[1] || part;
      const suffix = match?.[2] || "";
      try {
        const url = new URL(candidate);
        if (url.protocol !== "https:" || url.username || url.password) return part;
        return <span key={i}><a href={url.href} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs font-semibold text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"><ExternalLink size={13} className="shrink-0" /><span className="min-w-0 break-all">Open resource · {url.hostname}</span><span className="sr-only"> (opens in a new tab)</span></a>{suffix}</span>;
      } catch { return part; }
    })}
  </p>;
}
const taskStyle = (kind: string) => {
  switch (kind) {
    case "reading": return { label: "Guided reading", Icon: BookOpen };
    case "pdf": return { label: "PDF resource", Icon: FileText };
    case "revision": return { label: "Revision", Icon: RotateCcw };
    case "mock": return { label: "Mock test", Icon: Target };
    case "quiz": return { label: "Practice quiz", Icon: ListChecks };
    case "pyq": return { label: "Previous-year questions", Icon: ListChecks };
    case "guidance": return { label: "Guidance", Icon: Sparkles };
    default: return { label: kind, Icon: BookOpen };
  }
};
function ExamBadge({ name }: { name: string }) {
  // Text badge, not a third-party logo; no network or brand asset dependency.
  const code = name.match(/\b(?:[A-Z]{2,5}-\d{2,4}|[A-Z]{2,5}-[A-Z]\d{2,4})\b/i)?.[0]?.toUpperCase();
  return <span className="flex h-14 min-w-14 shrink-0 items-center justify-center rounded-2xl border border-sky-500/30 bg-sky-500/10 px-2 text-sm font-bold text-sky-700 dark:text-sky-300" aria-hidden="true">{code || <GraduationCap size={27} />}</span>;
}
function PlanHero({ plan, preview }: { plan: StudyPlan; preview: boolean }) {
  const taskCount = plan.days?.length ? plan.days.reduce((sum, d) => sum + d.tasks, 0) : plan.modules ?? 0;
  const stats = [{ label: "Duration", value: plan.duration + " days", Icon: CalendarDays }, { label: "Daily time", value: plan.daily_minutes + " min", Icon: Clock3 }, { label: "Learning tasks", value: String(taskCount), Icon: ListChecks }];
  return <section className="relative overflow-hidden rounded-3xl border border-sky-500/20 bg-gradient-to-br from-sky-50 via-card to-card p-5 shadow-sm dark:from-sky-950/35 dark:via-card dark:to-card sm:p-8">
    <div className="flex min-w-0 flex-wrap items-center gap-3">
      <ExamBadge name={plan.name} />
      <div className="min-w-0 flex-1"><p className="ep-eyebrow">ExamPro · Structured preparation</p><p className="mt-1 break-words text-sm font-semibold text-muted-foreground">{plan.name}</p></div>
      <span className="rounded-full border border-border bg-background px-3 py-1.5 text-xs font-semibold">{plan.access_policy === "pro" ? "Pro plan" : "Free plan"}</span>
    </div>
    <h1 className="mt-5 break-words text-2xl font-bold tracking-tight sm:text-4xl">{plan.title}</h1>
    {plan.description && <LearningText value={plan.description} className="mt-3 max-w-3xl text-sm text-muted-foreground sm:text-base" />}
    <div className="mt-5 flex flex-wrap gap-2 text-xs font-medium">
      {plan.syllabus_version && <span className="rounded-full bg-muted px-3 py-1.5">Syllabus · {plan.syllabus_version}</span>}
      <span className="rounded-full bg-muted px-3 py-1.5">{preview ? "Administrator preview" : plan.access ? "Access available" : "Free preview"}</span>
      <span className="rounded-full bg-muted px-3 py-1.5">{preview ? "Progress not recorded" : plan.progress ? plan.progress.percentage + "% complete" : "Not started"}</span>
    </div>
    <dl className="mt-6 grid grid-cols-1 gap-2 min-[360px]:grid-cols-3 sm:gap-3">
      {stats.map(({ label, value, Icon }) => <div key={label} className="min-w-0 rounded-xl border border-border/80 bg-background/75 p-3 sm:p-4"><dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon size={15} className="shrink-0" />{label}</dt><dd className="mt-1 text-lg font-bold tabular-nums sm:text-2xl">{value}</dd></div>)}
    </dl>
  </section>;
}
function Roadmap({ plan, link, preview }: { plan: StudyPlan; link: (n?: number) => string; preview: boolean }) {
  const next = plan.days.find(d => !plan.progress?.completedDays.includes(d.day) && (plan.access || d.previews > 0))?.day;
  return <section aria-labelledby="roadmap-heading" className="space-y-3">
    <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="ep-eyebrow">Step by step</p><h2 id="roadmap-heading" className="mt-1 text-2xl font-bold">Your learning roadmap</h2><p className="mt-1 text-sm text-muted-foreground">Expand a day to review its goals, then open the day to see the available tasks.</p></div><span className="text-xs font-medium text-muted-foreground">{plan.days.length} scheduled days</span></div>
    {plan.days.length === 0 && <p className={card}>No days are scheduled yet.</p>}
    {plan.days.map(d => {
      const done = !!plan.progress?.completedDays.includes(d.day);
      const locked = !plan.access && d.previews === 0;
      return <details key={d.day} className="group min-w-0 rounded-2xl border bg-card shadow-sm open:border-sky-500/40">
        <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:p-4 [&::-webkit-details-marker]:hidden">
          <span className={"flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-base font-bold tabular-nums " + (done ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "border-border bg-muted")}>{done ? <CheckCircle2 size={22} /> : d.day}</span>
          <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><strong>Day {d.day}</strong>{done && <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Completed</span>}{!done && !preview && d.day === next && !locked && <span className="rounded-full bg-sky-500/10 px-2 py-0.5 text-xs font-semibold text-sky-700 dark:text-sky-300">Next up</span>}{locked && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><LockKeyhole size={12}/> Pro</span>}</span><span className="mt-1 block text-xs text-muted-foreground">{d.tasks} tasks{d.previews > 0 ? " · " + d.previews + " free preview tasks" : ""}</span></span>
          <ChevronDown size={18} className="shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t px-4 pb-4 pt-3 sm:px-5">
          {d.objectives && <LearningText value={d.objectives} className="mb-3 text-sm text-muted-foreground" />}
          {locked ? <p className="mb-3 text-sm text-muted-foreground">This day is available with Pro access.</p> : null}
          <Button size="sm" variant={locked ? "outline" : "default"} asChild><Link href={link(d.day)}>{locked ? "View day access" : preview ? "Preview day" : done ? "Review day" : "Open day"} {d.day}<ArrowRight size={15} /></Link></Button>
        </div>
      </details>;
    })}
  </section>;
}
export function StudyPage({
  slug,
  day,
  previewId,
}: {
  slug?: string;
  day?: number;
  previewId?: string;
}) {
  const { data: session, status } = useSession();
  return (
    <>
      {!previewId && <Header />}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:py-12">
        <StudyContent
          key={`${session?.user?.email || status}:${slug}:${day}:${previewId}`}
          slug={slug}
          day={day}
          previewId={previewId}
        />
      </main>
      {!previewId && <Footer />}
    </>
  );
}
function StudyContent({
  slug,
  day,
  previewId,
}: {
  slug?: string;
  day?: number;
  previewId?: string;
}) {
  const [catalogue, setCatalogue] = useState<StudyCatalogue | null>(null);
  const [plan, setPlan] = useState<StudyPlan | null>(null),
    [daily, setDaily] = useState<StudyDay | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0),
    [start, setStart] = useState(() => new Date().toLocaleDateString("en-CA"));
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        setError("");
        if (previewId) {
          const r = await admin<StudyPlan>(
            `/study-plans/plans/${previewId}/preview`,
          );
          if (!r.ok) throw Error(r.message);
          if (!cancelled) setPlan(r.data);
          if (day) {
            const d = await admin<StudyDay>(
              `/study-plans/plans/${previewId}/preview/day/${day}`,
            );
            if (!d.ok) throw Error(d.message);
            if (!cancelled) setDaily(d.data);
          }
        } else if (slug) {
          const p = await study<StudyPlan>("/" + slug);
          if (!cancelled) setPlan(p);
          if (day) {
            const d = await study<StudyDay>(`/${slug}/day/${day}`);
            if (!cancelled) setDaily(d);
          }
        } else {
          const c = await study<StudyCatalogue>("");
          if (!cancelled) setCatalogue(c);
        }
      } catch (e) {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "Unable to load");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [slug, day, version, previewId]);
  async function mutate(path: string, method: string, body: unknown) {
    setBusy(true);
    setError("");
    try {
      await study(path, method, body);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save");
    } finally {
      setBusy(false);
    }
  }
  const link = (n?: number) =>
    previewId
      ? `/admin/study-plans/preview/${previewId}${n ? `?day=${n}` : ""}`
      : `/study-plans/${slug}${n ? `/day/${n}` : ""}`;
  return (
    <div className="space-y-7">
      {!plan && <div>
        <p className="ep-eyebrow mb-2">
          ExamPro · Structured preparation
        </p>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          {plan?.title || "Study Plans"}
        </h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          {plan?.description ||
            "Build a steady routine with syllabus topics, guided practice and revision. Your progress stays with your account."}
        </p>
      </div>}
      {previewId && (
        <p className="rounded-xl border border-amber-400/40 bg-amber-50 p-4 text-sm text-amber-950 dark:bg-amber-950/25 dark:text-amber-200">
          Administrator preview · This does not publish content or record
          student progress.
        </p>
      )}
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-300 bg-red-50/60 p-4 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
          <p className="flex-1">{error}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setError("");
              setVersion((v) => v + 1);
            }}
          >
            Retry
          </Button>
          <Link className="font-semibold underline underline-offset-4" href="/auth/signin">Sign in</Link>
        </div>
      )}
      {loading && (
        <div role="status" aria-label="Loading study plans" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="ep-skeleton h-44 rounded-2xl" />
          <div className="ep-skeleton h-44 rounded-2xl" />
          <div className="ep-skeleton h-44 rounded-2xl" />
        </div>
      )}
      {catalogue && <StudyCatalogueView catalogue={catalogue} />}
      {plan && (
        <>
          <nav className="flex gap-4 text-sm">
            <Link href="/study-plans" className="underline">
              All study plans
            </Link>
            {day && (
              <Link href={link()} className="underline">
                Plan overview
              </Link>
            )}
          </nav>
          <PlanHero plan={plan} preview={!!previewId} />
          {previewId && !day && plan.days.length > 0 && <Button asChild><Link href={link(plan.days[0].day)}><Play size={16} /> Preview first study day</Link></Button>}
          {!plan.access && (
            <div className={card}>
              <LockKeyhole className="mb-2 text-accent-ink" />
              <h2 className="font-bold">Continue your preparation with Pro</h2>
              <p className="my-2 text-sm">
                Explore the selected free tasks. Full guidance and progress
                tracking require an active Pro subscription.
              </p>
              <Button asChild>
                <Link href="/pricing">View Pro subscriptions</Link>
              </Button>
            </div>
          )}
          {!previewId && plan.access && !plan.progress && (
            <div className={card}>
              <h2 className="mb-3 text-lg font-bold">Start learning</h2>
              <p className="mb-3 text-sm text-muted-foreground">Choose your start date to save progress to your account.</p>
              <label className="mb-3 flex flex-wrap items-center gap-2 text-sm sm:mr-4 sm:inline-flex">
                Start date{" "}
                <input
                  className="max-w-full rounded-lg border bg-background p-2"
                  type="date"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </label>
              <Button
                disabled={busy}
                onClick={() =>
                  mutate(`/${slug}/enroll`, "POST", { start_date: start })
                }
              >
                <Play size={16} /> Start Learning
              </Button>
              <p className="mt-3 text-sm text-muted-foreground">
                Missed a day? Resume whenever you are ready. Later days stay
                available.
              </p>
            </div>
          )}
          {plan.progress && (
            <section className={card} aria-label="Your progress">
              <div className="flex justify-between">
                <h2 className="font-bold">Your progress</h2>
                <strong>{plan.progress.percentage}%</strong>
              </div>
              <progress
                aria-label="Required task completion" className="my-3 h-3 w-full accent-sky-600"
                max={100}
                value={plan.progress.percentage}
              />
              <p className="text-sm">
                {plan.progress.completed} required tasks completed ·{" "}
                {plan.progress.pending} pending ·{" "}
                {plan.progress.completedDays.length} days completed
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                Started{" "}
                {String(plan.progress.enrollment.start_date).slice(0, 10)} ·
                Current day {plan.progress.enrollment.current_day}
              </p>
              {!day && (
                <Button className="mt-4" asChild>
                  <Link
                    href={link(
                      plan.days.find(
                        (d) => !plan.progress?.completedDays.includes(d.day),
                      )?.day || 1,
                    )}
                  >
                    <Play size={16} /> {plan.progress.percentage === 100 ? "Review study plan" : "Resume Learning"}
                  </Link>
                </Button>
              )}
              {!!plan.progress.results.length && (
                <p className="mt-3 text-sm">
                  {plan.progress.results.length} linked mock results recorded.{" "}
                  <Link className="underline" href="/dashboard">
                    View results
                  </Link>
                </p>
              )}
            </section>
          )}
          {!day && (
            <>
              <section className={card}>
                <p className="ep-eyebrow">Study goals</p>
                <h2 className="mt-1 text-xl font-bold">Subjects &amp; weekly goals</h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  {plan.subjects.map((s, i) => <span key={i} className="rounded-lg border bg-muted/50 px-3 py-2 text-sm">{typeof s === "string" ? s : s.name}</span>)}
                  {!plan.subjects.length && <p className="text-sm text-muted-foreground">See daily tasks for the published subject breakdown.</p>}
                </div>
                {plan.weekly_goals && <LearningText value={plan.weekly_goals} className="mt-4 text-sm" />}
                {plan.completion_criteria && <div className="mt-4 rounded-xl border bg-muted/30 p-3"><h3 className="text-sm font-semibold">Completion criteria</h3><LearningText value={plan.completion_criteria} className="mt-1 text-sm text-muted-foreground" /></div>}
                {!!plan.milestones?.length && <details className="mt-4 rounded-xl border p-3"><summary className="cursor-pointer text-sm font-semibold">Revision &amp; assessment milestones ({plan.milestones.length})</summary><ul className="mt-3 space-y-2">{plan.milestones.map((m, i) => <li key={i} className="flex items-start gap-2 text-sm"><span className="shrink-0 rounded bg-muted px-2 py-1 text-xs">Day {m.day}</span><Link href={link(m.day)} className="min-w-0 break-words py-1 underline-offset-4 hover:underline">{m.title}</Link></li>)}</ul></details>}
              </section>
              <Roadmap plan={plan} link={link} preview={!!previewId} />
            </>
          )}
          {daily && (
            <section className="space-y-4">
              <div className="rounded-2xl border bg-card p-4 sm:p-5"><p className="ep-eyebrow">Daily learning</p><h2 className="mt-1 text-2xl font-bold">Day {daily.day} of {plan.duration}</h2><LearningText value={daily.objectives} className="mt-2 text-sm text-muted-foreground" /><p className="mt-3 text-xs font-semibold text-muted-foreground">{daily.tasks.length} available tasks · {daily.tasks.reduce((sum,t) => sum+t.minutes,0)} min</p></div>
              {!daily.tasks.length && (
                <p className={card}>
                  This day requires Pro access. Choose another day with a free
                  preview or view subscriptions.
                </p>
              )}
              {daily.tasks.map((t, i) => {
                const { label, Icon } = taskStyle(t.kind);
                const done = !!plan.progress?.completions.some(c => c.task_id === t.id);
                return <article key={t.id} className={card}>
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/10 text-sky-700 dark:text-sky-300"><Icon size={20}/></span>
                    <div className="min-w-0 flex-1"><p className="mb-1 flex flex-wrap gap-x-2 text-xs font-semibold text-muted-foreground"><span>Task {i + 1} · {label}</span><span>{t.minutes} min · {t.required ? "Required" : "Optional"}</span>{done && <span className="text-emerald-700 dark:text-emerald-300">Completed</span>}</p><h3 className="break-words text-lg font-bold">{t.title}</h3></div>
                  </div>
                  <LearningText value={t.description} className="my-4 text-sm" />
                  {t.resource && previewId && (
                    <p className="my-3 rounded-lg border p-3 text-sm">Linked resource: {t.resource.title} · Preview only; student download is not enabled here.</p>
                  )}
                  {t.resource && !previewId && (
                    <div className="my-4 flex flex-wrap gap-3 text-sm">
                      <a
                        className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 font-medium hover:bg-muted [overflow-wrap:anywhere]"
                        href={`/api/study-plans/${slug}/tasks/${t.id}/resource`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <BookOpen size={16} className="shrink-0" /> Read: {t.resource.title}
                      </a>
                      <a
                        className="inline-flex min-h-11 items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 font-medium hover:bg-muted"
                        href={`/api/study-plans/${slug}/tasks/${t.id}/resource?download=1`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Download size={16} /> Download permitted PDF
                      </a>
                    </div>
                  )}
                  {t.mock_id && previewId && (
                    <p className="my-3 rounded-lg border p-3 text-sm">Linked mock: {t.mock_id} · Preview only; availability is checked before publication.</p>
                  )}
                  {t.mock_id && !previewId && (
                    <Link
                      className="my-3 inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold hover:bg-muted"
                      href={`/india-mocks/${encodeURIComponent(t.mock_id)}?${new URLSearchParams({studyPlan:slug||'',studyTask:t.id,studyDay:String(daily.day)}).toString()}`}
                    >
                      <Target size={16} /> Open assigned mock / quiz
                    </Link>
                  )}
                  {t.kind==='quiz'&&!t.mock_id&&t.questions.length>0?<TopicDrill key={t.id} questions={t.questions} slug={slug||''} taskId={t.id} preview={!!previewId} canComplete={!!plan.progress&&plan.access} onComplete={()=>setVersion(v=>v+1)}/>:t.questions.map((q) => (
                    <Question
                      key={q.id}
                      q={q}
                      path={`/${slug}/tasks/${t.id}/questions/${q.id}/answer`}
                      preview={!!previewId}
                    />
                  ))}
                  {!previewId && plan.progress && plan.access && (t.mock_id||(t.kind==="quiz"&&t.questions.length>0))&&<p className="mt-4 text-sm font-semibold" role="status">{plan.progress.completions.some(c=>c.task_id===t.id)?"Task completed":"Submit the assigned practice to complete this task."}</p>}
                  {!previewId && plan.progress && plan.access && !t.mock_id && !(t.kind==="quiz"&&t.questions.length>0) && (
                    <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border bg-muted/30 p-3 text-sm font-semibold">
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={plan.progress.completions.some(
                          (c) => c.task_id === t.id,
                        )}
                        onChange={(e) =>
                          mutate(`/${slug}/tasks/${t.id}/complete`, "PUT", {
                            completed: e.target.checked,
                          })
                        }
                      />
                      Mark task complete
                    </label>
                  )}
                </article>;
              })}
              <nav className="flex flex-wrap justify-between gap-3">
                {day && day > 1 ? (
                  <Button variant="outline" asChild>
                    <Link href={link(day - 1)}>Previous day</Link>
                  </Button>
                ) : (
                  <span />
                )}
                {day && day < plan.duration && (
                  <Button asChild>
                    <Link href={link(day + 1)}>Next day</Link>
                  </Button>
                )}
              </nav>
            </section>
          )}
        </>
      )}
    </div>
  );
}
function Question({
  q,
  path,
  preview,
  onAnswered,
}: {
  q: StudyQuestion;
  path: string;
  preview: boolean;
  onAnswered?:(answer:number)=>void;
}) {
  const [answer, setAnswer] = useState<number | null>(null),
    [result, setResult] = useState<{
      correct: boolean;
      answer: number;
      explanation: string;
    } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <fieldset className="my-4 rounded-xl border p-4">
      <legend className="px-2 text-sm font-semibold">Practice question</legend>
      <p className="mb-3">{q.question}</p>
      {q.options.map((o, i) => (
        <label key={i} className="flex min-h-10 items-center gap-3 text-sm">
          <input
            type="radio"
            name={q.id}
            checked={answer === i}
            onChange={() => {
              setAnswer(i);
              setResult(null);
            }}
          />
          {o}
        </label>
      ))}
      <Button
        className="mt-3"
        disabled={preview || answer === null || busy}
        onClick={async () => {
          setBusy(true);
          try {
            setResult(await study(path, "POST", { answer }));
            if(answer!==null)onAnswered?.(answer);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Unable to check answer");
          } finally {
            setBusy(false);
          }
        }}
      >
        Check answer
      </Button>
      {result && (
        <p className="mt-3 text-sm" role="status">
          {result.correct
            ? "Correct."
            : `Correct answer: ${q.options[result.answer]}.`}{" "}
          {result.explanation}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}

const catalogueTracks: { id: StudyTrack; title: string; description: string }[] = [
  { id: "government-exams", title: "Government Exams", description: "Structured preparation for competitive and recruitment examinations." },
  { id: "it-certifications", title: "IT Certifications", description: "Build job-ready skills in cloud, endpoint administration, AI-assisted development, project management and information security." },
];

function StudyCatalogueView({ catalogue }: { catalogue: StudyCatalogue }) {
  const [track, setTrack] = useState<StudyTrack>("government-exams");
  const matches = (item: { track?: StudyTrack }, id: StudyTrack) =>
    (item.track || "government-exams") === id;
  const plans = catalogue.plans.filter((p) => matches(p, track));
  const upcoming = catalogue.upcoming.filter((p) => matches(p, track));
  const selected = catalogueTracks.find((item) => item.id === track)!;
  return (
    <div className="space-y-6">
      <nav aria-label="Study plan categories" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {catalogueTracks.map((item) => {
          const count = catalogue.plans.filter((p) => matches(p, item.id)).length +
            catalogue.upcoming.filter((p) => matches(p, item.id)).length;
          return (
            <button key={item.id} type="button" aria-pressed={track === item.id}
              onClick={() => setTrack(item.id)}
              className={"rounded-xl border p-4 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring " +
                (track === item.id ? "border-accent-ink bg-primary text-primary-foreground shadow-sm" : "bg-card hover:border-accent-ink")}>
              <span className="block text-lg font-bold">{item.title}</span>
              <span className="mt-1 block text-sm">{count} {count === 1 ? "programme" : "programmes"}</span>
            </button>
          );
        })}
      </nav>
      <section aria-labelledby="study-track-heading" className="space-y-4">
        <div>
          <h2 id="study-track-heading" className="text-2xl font-bold">{selected.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{selected.description}</p>
        </div>
        {plans.length + upcoming.length === 0 ? (
          <p className={card}>No programmes are available in this category yet.</p>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
          {plans.map((p) => (
            <article key={p.id} className={card}>
              <div className="mb-4 flex items-center justify-between gap-2"><ExamBadge name={p.name}/><span className="rounded-full border bg-muted px-3 py-1 text-xs font-semibold">{p.access_policy === "pro" ? "Pro plan" : "Free plan"}</span></div>
              <p className="text-sm text-muted-foreground">{p.name}</p>
              <h3 className="mt-1 break-words text-xl font-bold">{p.title}</h3>
              <LearningText value={p.description} className="my-3 text-sm text-muted-foreground" />
              <div className="flex flex-wrap gap-2 text-xs font-medium"><span className="rounded-lg bg-muted px-2 py-2">{p.duration} days</span><span className="rounded-lg bg-muted px-2 py-2">{p.modules ?? 0} published tasks</span><span className="rounded-lg bg-muted px-2 py-2">{p.daily_minutes} min/day</span></div>
              <p className="my-2 text-sm text-muted-foreground">
                {p.subjects
                  .map((s) => (typeof s === "string" ? s : s.name))
                  .join(" · ")}
              </p>
              <p className="mb-4 text-sm">
                {p.preview ? "Free preview available" : "No free preview"} ·{" "}
                {p.access_policy === "pro" ? "Pro required" : "Free plan"}
              </p>
              <Button asChild>
                <Link href={"/study-plans/" + p.slug}>Open plan</Link>
              </Button>
              {!p.access && (
                <Link className="ml-4 text-sm underline" href="/pricing">
                  View Pro plans
                </Link>
              )}
            </article>
          ))}
          {upcoming.map((p) => (
            <article key={p.id} className={card}>
              <p className="mb-4 inline-block rounded-full bg-muted px-3 py-1 text-xs font-semibold">
                Upcoming
              </p>
              {p.provider && <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{p.provider}</p>}
              <h3 className="text-xl font-bold">{p.name}</h3>
              <p className="mt-3 text-sm text-muted-foreground">
                {p.description}
              </p>
              <p className="mt-4 text-sm">
                Duration, subjects and free preview will be announced after
                content review.
              </p>
            </article>
          ))}

          </div>
        )}
      </section>
    </div>
  );
}

function TopicDrill({questions,slug,taskId,preview,canComplete,onComplete}:{questions:StudyQuestion[];slug:string;taskId:string;preview:boolean;canComplete:boolean;onComplete:()=>void}){
 const [answers,setAnswers]=useState<Record<string,number>>({}),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 return <section className="space-y-2" aria-label="Topic drill">{questions.map(q=><Question key={q.id} q={q} path={`/${slug}/tasks/${taskId}/questions/${q.id}/answer`} preview={preview} onAnswered={answer=>setAnswers(old=>({...old,[q.id]:answer}))}/>)}{!preview&&canComplete&&<Button disabled={busy||questions.some(q=>answers[q.id]===undefined)} onClick={async()=>{setBusy(true);setMessage('');try{await study(`/${slug}/tasks/${taskId}/complete`,'PUT',{completed:true,answers});setMessage('Topic drill submitted and task completed.');onComplete();}catch(e){setMessage(e instanceof Error?e.message:'Unable to save completion');}finally{setBusy(false);}}}>Submit topic drill</Button>}{message&&<p role="status">{message}</p>}</section>;
}
