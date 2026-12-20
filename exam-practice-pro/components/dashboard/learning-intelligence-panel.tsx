'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookmarkCheck,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock3,
  PlayCircle,
  RotateCcw,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  readRevisionSchedule,
  saveRevisionRating,
  type LearningIntelligence,
  type MasteryTier,
  type RevisionRating,
  type RevisionScheduleEntry,
} from '@/lib/learning-intelligence';

type RevisionTab = 'revise' | 'bookmarked' | 'unfinished';

const MASTERY_LABEL: Record<MasteryTier, { label: string; className: string }> = {
  strong: { label: 'Strong', className: 'text-emerald-700 dark:text-emerald-400' },
  steady: { label: 'Steady', className: 'text-sky-700 dark:text-sky-400' },
  weak: { label: 'Needs focus', className: 'text-red-700 dark:text-red-400' },
  insufficient_data: { label: 'Gathering data', className: 'text-muted-foreground' },
};

const READINESS_LABEL: Record<LearningIntelligence['readiness']['status'], string> = {
  insufficient_data: 'Needs more data',
  early_stage: 'Building foundation',
  building: 'Progressing well',
  exam_ready: 'Exam ready',
};

export function LearningIntelligencePanel({
  data,
  source,
}: {
  data: LearningIntelligence;
  source: 'cloud' | 'local';
}) {
  const [tab, setTab] = useState<RevisionTab>(
    data.unfinishedAttempts.length > 0 ? 'unfinished' : data.revisionQueue.length > 0 ? 'revise' : 'bookmarked',
  );
  const [schedule, setSchedule] = useState<Record<string, RevisionScheduleEntry>>(readRevisionSchedule);

  const dueCount = useMemo(() => {
    const referenceMs = Date.parse(data.generatedAt);
    return data.revisionQueue.filter((item) => {
      const entry = schedule[item.key];
      if (!entry) return item.due;
      return Date.parse(entry.nextReviewAt) <= referenceMs;
    }).length;
  }, [data.generatedAt, data.revisionQueue, schedule]);

  const handleRate = (key: string, rating: RevisionRating) => {
    setSchedule(saveRevisionRating(key, rating));
  };

  return (
    <section className="mb-8 space-y-6" aria-labelledby="intelligence-heading">
      {/* Quick Actions */}
      <nav aria-label="Learning quick actions" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { href: '/india-mocks', label: 'Start a mock test', detail: 'Timed practice sets', icon: Target },
          { href: '/study-plans', label: 'Study Plans', detail: 'Daily structured routine', icon: CalendarClock },
          { href: '/certifications?tab=start-learning', label: 'IT Ebooks & Notes', detail: 'Guided concept tracks', icon: BookOpen },
          { href: '/bookmarks', label: 'Saved questions', detail: `${data.summary.bookmarksCount} bookmarked`, icon: BookmarkCheck },
        ].map(({ href, label, detail, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="ep-card flex items-center gap-3 p-4 hover:border-accent-ink/60 focus-visible:outline-2"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-ink">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-foreground">{label}</span>
              <span className="block truncate text-xs text-muted-foreground">{detail}</span>
            </span>
          </Link>
        ))}
      </nav>

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="ep-eyebrow">ExamPro Learning Intelligence · {source === 'cloud' ? 'Synced account data' : 'This browser'}</p>
          <h2 id="intelligence-heading" className="mt-1 text-2xl font-bold tracking-tight">
            Readiness, focus areas &amp; revision
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{data.engagement.motivationalFeedback}</p>
        </div>
        <p className="text-xs text-muted-foreground">Rule-based · Calculated only from verified attempts</p>
      </div>

      {/* Readiness + Weekly Summary */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <CardTitle className="text-lg">Explainable Exam Readiness</CardTitle>
              <span className="text-xs font-medium text-muted-foreground">
                {READINESS_LABEL[data.readiness.status]}
              </span>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {data.readiness.status === 'insufficient_data' || data.readiness.score === null ? (
              <div className="space-y-3 rounded-xl bg-muted/40 p-4">
                <p className="text-sm font-medium text-foreground">{data.readiness.explanation}</p>
                <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
                  <div className="tabular-nums">
                    Scored tests: <strong className="text-foreground">{data.readiness.completedAttempts}</strong> / {data.readiness.requiredAttempts}
                  </div>
                  <div className="tabular-nums">
                    Attempted questions: <strong className="text-foreground">{data.readiness.attemptedQuestions}</strong> / {data.readiness.requiredQuestions}
                  </div>
                </div>
                <Button asChild size="sm" variant="outline">
                  <Link href="/india-mocks">
                    Take a practice test <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-baseline gap-3">
                  <span className="text-4xl font-extrabold tracking-tight tabular-nums text-accent-ink">
                    {data.readiness.score}
                  </span>
                  <span className="text-sm text-muted-foreground">out of 100</span>
                  {data.trend.direction !== 'insufficient_data' && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                      {data.trend.direction === 'improving' ? (
                        <TrendingUp className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      ) : data.trend.direction === 'declining' ? (
                        <TrendingDown className="h-3.5 w-3.5 text-red-600 dark:text-red-400" aria-hidden="true" />
                      ) : null}
                      {data.trend.direction === 'improving'
                        ? `Up ${data.trend.deltaPoints} pts`
                        : data.trend.direction === 'declining'
                          ? `Down ${Math.abs(data.trend.deltaPoints ?? 0)} pts`
                          : 'Steady trend'}
                    </span>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {data.readiness.factors.map((factor) => (
                    <div key={factor.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">
                          {factor.label} ({factor.weight}%)
                        </span>
                        <span className="font-semibold tabular-nums text-foreground">{factor.value}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-3">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-500"
                          style={{ width: `${Math.max(4, Math.min(100, factor.value))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">{data.readiness.explanation}</p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Last 7 days</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4 tabular-nums">
              <div>
                <p className="text-2xl font-bold">{data.engagement.weeklySummary.attempts}</p>
                <p className="text-xs text-muted-foreground">Tests finished</p>
              </div>
              <div>
                <p className="text-2xl font-bold">
                  {data.engagement.weeklySummary.accuracy !== null ? `${data.engagement.weeklySummary.accuracy}%` : '—'}
                </p>
                <p className="text-xs text-muted-foreground">Accuracy</p>
              </div>
              <div>
                <p className="text-2xl font-bold">{data.engagement.weeklySummary.activeDays}</p>
                <p className="text-xs text-muted-foreground">Active days</p>
              </div>
              <div>
                <p className="text-2xl font-bold">{data.engagement.streakDays}d</p>
                <p className="text-xs text-muted-foreground">Current streak</p>
              </div>
            </div>
            <div className="border-t border-border pt-3 text-xs text-muted-foreground">
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <Clock3 className="h-3.5 w-3.5 text-accent-ink" aria-hidden="true" />
                Pacing:{' '}
                <span>
                  {data.timeManagement.status === 'insufficient_data'
                    ? 'Gathering data'
                    : data.timeManagement.status === 'balanced'
                      ? 'Balanced'
                      : data.timeManagement.status === 'rushed'
                        ? 'Fast — check carefully'
                        : 'Take timed sprints'}
                </span>
              </div>
              {data.timeManagement.avgSecondsPerQuestion !== null && (
                <p className="mt-1 tabular-nums">
                  {data.timeManagement.avgSecondsPerQuestion}s / question avg (target ~{data.timeManagement.allowedSecondsPerQuestion}s)
                </p>
              )}
              <p className="mt-1">{data.timeManagement.note}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Topic Mastery + Daily Objectives / Recommendations */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Topic mastery</CardTitle>
          </CardHeader>
          <CardContent>
            {data.topics.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Topic-level accuracy appears once you complete a scored test with topic tags.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {data.topics.slice(0, 6).map((topic) => {
                  const meta = MASTERY_LABEL[topic.mastery];
                  return (
                    <li key={topic.topicId} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-foreground">{topic.name}</p>
                        <p className="text-xs tabular-nums text-muted-foreground">
                          {topic.correct}/{topic.attempted} correct · {meta.label}
                        </p>
                      </div>
                      <span className={`font-mono text-sm font-semibold tabular-nums ${meta.className}`}>
                        {topic.accuracy !== null ? `${topic.accuracy}%` : '—'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Recommended next steps</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="space-y-3">
              {data.dailyObjectives.map((obj) => (
                <li key={obj.id} className="flex items-start gap-3 text-sm">
                  <CheckCircle2
                    className={`mt-0.5 h-4 w-4 shrink-0 ${obj.done ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <Link href={obj.href} className="font-medium text-foreground underline-offset-4 hover:text-accent-ink hover:underline">
                      {obj.label}
                    </Link>
                    <p className="text-xs text-muted-foreground">{obj.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="space-y-2 border-t border-border pt-3">
              {data.recommendations.slice(0, 2).map((rec) => (
                <div key={rec.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-foreground">{rec.title}</span>
                    <span className="text-muted-foreground"> — {rec.reason}</span>
                  </div>
                  <Link href={rec.href} className="shrink-0 font-semibold text-accent-ink underline-offset-4 hover:underline">
                    {rec.actionLabel} →
                  </Link>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Smart Revision Centre */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg">Smart Revision Centre</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">
                Spaced-repetition queue from your missed questions, saved bookmarks and unfinished attempts.
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-muted p-1" role="tablist" aria-label="Revision views">
              {(
                [
                  ['revise', `Revise (${dueCount})`],
                  ['bookmarked', `Bookmarked (${data.summary.bookmarksCount})`],
                  ['unfinished', `Resume (${data.unfinishedAttempts.length})`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    tab === id
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {tab === 'revise' &&
            (data.revisionQueue.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <RotateCcw className="mb-3 h-8 w-8 text-muted-foreground" aria-hidden="true" />
                <p className="text-sm font-medium">No missed questions queued yet</p>
                <p className="mt-1 max-w-md text-xs text-muted-foreground">
                  Incorrect questions from synced mock tests appear here automatically with spaced-repetition intervals.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {data.revisionQueue.slice(0, 8).map((item) => {
                  const saved = schedule[item.key];
                  return (
                    <li key={item.key} className="space-y-2 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-foreground">{item.question}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {item.topic} · {item.title} · Missed {item.missCount}×
                            {saved ? ` · Next review in ${saved.intervalDays}d (${saved.rating})` : ` · Interval ${item.intervalDays}d`}
                          </p>
                        </div>
                        <Link
                          href={item.reviewUrl}
                          className="shrink-0 text-xs font-semibold text-accent-ink underline-offset-4 hover:underline"
                        >
                          Open explanation
                        </Link>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button size="sm" variant="outline" onClick={() => handleRate(item.key, 'again')}>
                          Again (1d)
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => handleRate(item.key, 'good')}>
                          Good (3d)
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleRate(item.key, 'mastered')}>
                          Mastered (7d)
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ))}

          {tab === 'bookmarked' && (
            <div className="flex flex-wrap items-center justify-between gap-3 py-4">
              <p className="text-sm text-muted-foreground">
                You have <strong className="tabular-nums text-foreground">{data.summary.bookmarksCount}</strong> saved{' '}
                {data.summary.bookmarksCount === 1 ? 'question' : 'questions'} ready for quick review.
              </p>
              <Button asChild variant="outline" size="sm">
                <Link href="/bookmarks">
                  Open bookmarks <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          )}

          {tab === 'unfinished' &&
            (data.unfinishedAttempts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <PlayCircle className="mb-3 h-8 w-8 text-muted-foreground" aria-hidden="true" />
                <p className="text-sm font-medium">No unfinished attempts</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  In-progress mock tests will appear here so you can pick up right where you left off.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {data.unfinishedAttempts.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-medium text-foreground">{item.title}</p>
                      {item.startedAt && (
                        <p className="text-xs text-muted-foreground">
                          Started {new Date(item.startedAt).toLocaleString()}
                        </p>
                      )}
                    </div>
                    <Button asChild size="sm">
                      <Link href={item.resumeUrl}>Resume test</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            ))}
        </CardContent>
      </Card>
    </section>
  );
}
