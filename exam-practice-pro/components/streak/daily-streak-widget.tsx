'use client';
import {useClientReady} from '@/hooks/use-client-ready';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Flame, Clock3, Share2, ShieldCheck, Trophy, X, Zap, Check, ArrowRight } from 'lucide-react';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { calculateCompletion, getDailyQuestions, getLocalDateKey, loadStreakState, saveStreakState, type DailyStreakState } from '@/lib/daily-streak';
import { useExamLanguage } from '@/components/exampro/exam-language';

const COPY = {
  en: { title: 'Daily 5-Question Rapid Challenge', subtitle: 'Polity · Quant · Science · Reasoning · Computer & AI', play: "Play today's 5 questions", done: 'Completed today', next: 'Next question', finish: 'Finish challenge', close: 'Close', streak: 'day streak', best: 'Best', start: 'Start your daily learning habit', share: 'Challenge friends on WhatsApp', explanation: 'Explanation', score: 'Your score', timer: '90-second challenge', already: 'You have completed today’s challenge. Come back tomorrow to keep your streak going.' },
  hi: { title: 'रोज़ाना 5 प्रश्न चुनौती', subtitle: 'राजव्यवस्था · गणित · विज्ञान · तर्क · कंप्यूटर और AI', play: 'आज के 5 प्रश्न खेलें', done: 'आज पूरा हुआ', next: 'अगला प्रश्न', finish: 'चुनौती पूरी करें', close: 'बंद करें', streak: 'दिन की स्ट्रीक', best: 'सर्वश्रेष्ठ', start: 'रोज़ सीखने की आदत शुरू करें', share: 'WhatsApp पर दोस्तों को चुनौती दें', explanation: 'व्याख्या', score: 'आपका स्कोर', timer: '90 सेकंड की चुनौती', already: 'आज की चुनौती पूरी हो गई। स्ट्रीक जारी रखने के लिए कल वापस आएँ।' },
  bn: { title: 'দৈনিক ৫-প্রশ্নের চ্যালেঞ্জ', subtitle: 'সংবিধান · গণিত · বিজ্ঞান · যুক্তি · কম্পিউটার ও AI', play: 'আজকের ৫টি প্রশ্ন খেলুন', done: 'আজ সম্পূর্ণ', next: 'পরের প্রশ্ন', finish: 'চ্যালেঞ্জ শেষ করুন', close: 'বন্ধ করুন', streak: 'দিনের স্ট্রিক', best: 'সেরা', start: 'প্রতিদিন শেখার অভ্যাস শুরু করুন', share: 'WhatsApp-এ বন্ধুদের চ্যালেঞ্জ করুন', explanation: 'ব্যাখ্যা', score: 'আপনার স্কোর', timer: '৯০ সেকেন্ডের চ্যালেঞ্জ', already: 'আজকের চ্যালেঞ্জ সম্পূর্ণ। স্ট্রিক বজায় রাখতে আগামীকাল ফিরে আসুন।' },
} as const;

export function DailyStreakWidget() { const ready=useClientReady(); return ready ? <DailyStreakContent/> : null; }
function DailyStreakContent() {
  // Shared with the header + homepage switchers so every language control stays in sync.
  const { language, change: setLanguage } = useExamLanguage();
  const [state, setState] = useState<DailyStreakState>(loadStreakState);
  const [open, setOpen] = useState(false);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);
  const pendingAnswer = useRef<number | null>(null);
  const launchButton = useRef<HTMLButtonElement>(null);
  const completedToday = state.lastCompletedDate === getLocalDateKey();

  useEffect(() => () => {
    if (pendingAnswer.current !== null) window.clearTimeout(pendingAnswer.current);
  }, []);
  const questions = useMemo(() => getDailyQuestions(getLocalDateKey()), []);
  const copy = COPY[language];
  const question = questions[questionIndex];

  useEffect(() => {
    if (!open || finished || startedAt === null) return;
    const timer = window.setInterval(() => setSeconds(Math.min(90, Math.floor((Date.now() - startedAt) / 1000))), 250);
    return () => window.clearInterval(timer);
  }, [open, finished, startedAt]);

  const start = () => {
    if (completedToday) return;
    setQuestionIndex(0); setAnswers([]); setSelected(null); setSeconds(0); setStartedAt(Date.now()); setFinished(false); setOpen(true);
  };

  const close = () => {
    if (pendingAnswer.current !== null) window.clearTimeout(pendingAnswer.current);
    pendingAnswer.current = null;
    setOpen(false);
  };

  const choose = (index: number) => {
    if (selected !== null || pendingAnswer.current !== null) return;
    setSelected(index);
    const nextAnswers = [...answers, index];
    setAnswers(nextAnswers);
    pendingAnswer.current = window.setTimeout(() => {
      pendingAnswer.current = null;
      if (questionIndex === 4) {
        const score = nextAnswers.reduce((total, answer, i) => total + (answer === questions[i].correctIndex ? 1 : 0), 0);
        const elapsed = Math.min(90, Math.max(1, Math.floor((Date.now() - (startedAt ?? Date.now())) / 1000)));
        const next = calculateCompletion(state, score, elapsed, nextAnswers);
        saveStreakState(next); setState(next); setSeconds(elapsed); setFinished(true);
      } else { setQuestionIndex((i) => i + 1); setSelected(null); }
    }, 850);
  };

  const share = () => {
    const emojiGrid = questions.map((q, i) => answers[i] === q.correctIndex ? '🟩' : '🟥').join('');
    const message = `🔥 Day ${state.currentStreak} streak on ExamPro! I scored ${state.todayScore}/5 in ${state.todayTimeSeconds}s (${emojiGrid}). Can you beat me? ${window.location.origin}/?daily=1`;
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <Dialog open={open} onOpenChange={(next) => next ? start() : close()}>
      <section id="daily-streak" className="container mx-auto px-4 py-4 sm:py-6" aria-labelledby="daily-streak-title">
        <div className="relative overflow-hidden rounded-2xl border-2 border-orange-400/70 bg-gradient-to-br from-amber-50 via-orange-50 to-rose-50 shadow-lg shadow-orange-500/20 ring-1 ring-orange-300/40 dark:border-orange-400/60 dark:from-[#3b1d08] dark:via-[#2b1530] dark:to-[#10223a] dark:shadow-[0_0_36px_-6px_rgba(251,146,60,0.55)] dark:ring-orange-400/20">
          <div className="grid min-w-0 gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
            <div className="flex min-w-0 items-start gap-3 sm:items-center">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-orange-400/40 bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-md shadow-orange-500/30 sm:h-14 sm:w-14"><Flame aria-hidden="true" className="h-6 w-6 sm:h-7 sm:w-7"/></span>
              <div className="min-w-0">
                <p className="mb-1 text-xs font-bold text-orange-700 dark:text-amber-300 sm:text-sm">{state.currentStreak} {copy.streak} <span aria-hidden="true">·</span> {copy.best}: {state.bestStreak}d</p>
                <h2 id="daily-streak-title" className="text-base font-bold tracking-tight text-foreground sm:text-xl">{copy.title}</h2>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">{copy.subtitle}</p>
              </div>
            </div>
            <div className="flex min-w-0 flex-wrap items-stretch gap-2 sm:flex-nowrap">
              <label className="sr-only" htmlFor="daily-language">Challenge language</label>
              <select id="daily-language" value={language} onChange={(e) => setLanguage(e.target.value as 'en' | 'hi' | 'bn')} className="min-h-11 shrink-0 rounded-xl border border-orange-300/70 bg-background px-3 text-sm font-semibold text-foreground dark:border-orange-400/40 dark:[color-scheme:dark]"><option value="en">EN</option><option value="hi">हिं</option><option value="bn">বাং</option></select>
              <DialogTrigger disabled={completedToday} render={<button ref={launchButton} type="button" disabled={completedToday} className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 px-3 py-2.5 text-center text-sm font-bold leading-snug text-white shadow-lg shadow-orange-500/40 transition hover:scale-[1.02] hover:brightness-110 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 disabled:cursor-not-allowed disabled:from-emerald-600 disabled:via-emerald-600 disabled:to-emerald-700 disabled:shadow-none disabled:hover:scale-100 sm:px-5"/>}>
                {completedToday?<Check aria-hidden="true" className="h-4 w-4 shrink-0"/>:<Zap aria-hidden="true" className="h-4 w-4 shrink-0"/>}
                <span>{completedToday?copy.done:copy.play}</span>{!completedToday&&<ArrowRight aria-hidden="true" className="hidden h-4 w-4 shrink-0 sm:block"/>}
              </DialogTrigger>
            </div>
          </div>
          <div className="grid gap-3 border-t border-orange-300/50 bg-orange-500/5 px-4 py-3 dark:border-orange-400/20 dark:bg-black/20 sm:px-5 md:grid-cols-[auto_1fr_auto] md:items-center">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground sm:text-sm"><Clock3 aria-hidden="true" className="h-4 w-4"/>{copy.timer}</div>
            <div className="grid max-w-[17rem] grid-cols-7 gap-1.5 md:justify-self-center" aria-label="Last seven days activity">
              {Array.from({length:7},(_,i)=>{const date=new Date();date.setDate(date.getDate()-(6-i));const key=getLocalDateKey(date);const done=state.completedDates.includes(key);return <span key={key} title={key} aria-label={key+(done?' completed':' not completed')} className={`flex aspect-square w-full min-w-0 items-center justify-center rounded-lg border text-xs font-semibold sm:h-8 sm:w-8 ${done?'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300':'border-border bg-background/70 text-muted-foreground'} ${i===6?'ring-2 ring-orange-500/70':''}`}>{done?'✓':['S','M','T','W','T','F','S'][date.getDay()]}</span>;})}
            </div>
            <p className="text-xs text-muted-foreground md:text-right">{state.todayScore!==null?`${copy.score}: ${state.todayScore}/5 · ${state.todayTimeSeconds}s`:copy.start}</p>
          </div>
        </div>
      </section>
      <DialogContent showCloseButton={false} finalFocus={launchButton} className="!grid max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-[calc(100%-1.5rem)] gap-0 overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card p-0 text-foreground shadow-2xl sm:w-full sm:max-w-2xl">
        <div className="flex min-w-0 items-start justify-between gap-3 border-b border-border bg-muted/20 p-4 sm:px-6">
          <div className="min-w-0">
            <p className="mb-1 text-xs font-semibold text-orange-700 dark:text-amber-300">{copy.timer}</p>
            <DialogTitle className="text-base font-bold leading-snug sm:text-lg">{copy.title}</DialogTitle>
            <DialogDescription className="sr-only">{copy.subtitle}</DialogDescription>
          </div>
          <DialogClose render={<button type="button" aria-label={copy.close} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground hover:bg-muted focus-visible:outline-ring"/>}><X aria-hidden="true" className="h-5 w-5"/></DialogClose>
        </div>
        <div className="min-w-0 p-4 sm:p-6">
          {finished ? <div className="space-y-4 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-orange-500/30 bg-orange-500/10"><Trophy aria-hidden="true" className="h-8 w-8 text-orange-700 dark:text-amber-300"/></div>
            <h3 className="text-2xl font-bold">{state.currentStreak} {copy.streak}!</h3>
            <p className="text-muted-foreground">{copy.score}</p>
            <p className="text-4xl font-extrabold tabular-nums">{state.todayScore}<span className="text-xl text-muted-foreground">/5</span></p>
            <p className="text-sm text-muted-foreground">{state.todayTimeSeconds}s · {copy.best}: {state.bestStreak}d</p>
            <p className="text-2xl" aria-label={`${state.todayScore} correct out of 5`}>{questions.map((q,i)=>answers[i]===q.correctIndex?'🟩':'🟥').join('')}</p>
            <button type="button" onClick={share} className="inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"><Share2 aria-hidden="true" className="h-4 w-4 shrink-0"/>{copy.share}</button>
            <p className="text-xs text-muted-foreground"><ShieldCheck aria-hidden="true" className="mr-1 inline h-4 w-4"/>Progress is saved on this device.</p>
            <DialogClose render={<button type="button" className="mx-auto block min-h-11 rounded-xl border border-border px-5 text-sm font-semibold hover:bg-muted"/>}>{copy.close}</DialogClose>
          </div> : <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm">
              <p className="font-semibold" aria-live="polite">Q{Math.min(questionIndex+1,5)} / 5 · {question.topic}</p>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-3 py-1.5 font-medium tabular-nums"><Clock3 aria-hidden="true" className="h-4 w-4"/>{seconds}/90s</span>
            </div>
            <div className="mb-5 grid grid-cols-5 gap-1.5" aria-hidden="true">{questions.map((q,i)=><span key={q.id} className={`h-1.5 rounded-full ${i<=questionIndex?'bg-orange-500':'bg-muted'}`}/>)}</div>
            <h3 className="break-words text-lg font-bold leading-relaxed sm:text-xl">{question.question[language]}</h3>
            <div className="mt-4 grid gap-2 sm:grid-cols-2" role="group" aria-label="Answer choices">
              {question.options[language].map((option,index)=><button key={index} type="button" disabled={selected!==null} onClick={()=>choose(index)} className={`flex min-h-12 min-w-0 items-center gap-3 rounded-xl border p-3 text-left text-sm font-medium transition-colors focus-visible:outline-ring ${selected===index?index===question.correctIndex?'border-emerald-500 bg-emerald-50 dark:bg-emerald-950':'border-rose-500 bg-rose-50 dark:bg-rose-950':'border-border bg-background hover:border-accent-ink hover:bg-accent-soft'}`}><span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-xs font-bold">{['A','B','C','D'][index]}</span><span className="min-w-0 break-words">{option}</span></button>)}
            </div>
            {selected!==null&&<p role="status" className="mt-4 rounded-xl border border-border bg-muted p-3 text-sm leading-relaxed"><strong>{copy.explanation}:</strong> {question.explanation[language]}</p>}
          </>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
