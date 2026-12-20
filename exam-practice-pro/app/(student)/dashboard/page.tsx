'use client';
import {useClientReady} from '@/hooks/use-client-ready';
import {useUserStorage} from '@/components/layout/user-storage-provider';

import { SponsoredSlot } from '@/components/ads/sponsored-slot';
import { ContextualResourceCard } from '@/components/ads/contextual-resource-card';
import { SafeAdSense } from '@/components/ads/safe-adsense';
import { LiveEventBanner } from '@/components/mocks/live-event-banner';
import { EbookResults } from '@/components/certifications/ebook-results';
import { useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import { api } from '@/lib/api';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Trophy,
  Target,
  Flame,
  TrendingUp,
  TrendingDown,
  BookOpen,
  ArrowRight,
} from 'lucide-react';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatsCard } from '@/components/dashboard/stats-card';
import { PerformanceChart } from '@/components/dashboard/performance-chart';
import { RecentQuizzes } from '@/components/dashboard/recent-quizzes';
import { AchievementGrid } from '@/components/dashboard/achievement-badge';
import { LearningIntelligencePanel } from '@/components/dashboard/learning-intelligence-panel';
import { computeLocalIntelligence, type LearningIntelligence } from '@/lib/learning-intelligence';
import { loadDashboardStats, loadQuizHistory, loadAchievements, loadBookmarks } from '@/lib/storage';

type CloudAttempt = {id:string;testId:string;title:string;startedAt:string;submittedAt:string|null;result:{score:number;total:number;percentage:number;passed:boolean}|null};
export default function DashboardPage() {
  const ready=useClientReady(),storage=useUserStorage();
  return ready&&storage.ready ? <DashboardContent key={storage.prefix}/> : (
    <>
      <Header/>
      <main className="container mx-auto flex-1 space-y-6 px-4 py-8" role="status" aria-label="Loading dashboard">
        <div className="ep-skeleton h-9 w-48" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="ep-skeleton h-20 rounded-xl" />
          <div className="ep-skeleton h-20 rounded-xl" />
          <div className="ep-skeleton h-20 rounded-xl" />
          <div className="ep-skeleton h-20 rounded-xl" />
        </div>
        <div className="ep-skeleton h-64 rounded-2xl" />
      </main>
      <Footer/>
    </>
  );
}
function DashboardContent() {
  const {data:session,status} = useSession();
  const [cloud,setCloud] = useState<CloudAttempt[]>([]);
  const [cloudError,setCloudError] = useState('');
  const [cloudIntelligence,setCloudIntelligence] = useState<LearningIntelligence | null>(null);
  const [cloudDone,setCloudDone] = useState(false);
  const cloudLoading = status === 'authenticated' && Boolean(session?.user?.email) && !cloudDone;
  useEffect(()=>{if(status!=='authenticated'||!session?.user?.email)return;
    let active=true;
    void Promise.all([
      api<{attempts:CloudAttempt[]}>('/api/v1/exam-attempts'),
      api<{intelligence:LearningIntelligence}>('/api/v1/exam-attempts/intelligence'),
    ]).then(([attemptsRes, intelRes])=>{if(!active)return;
      if(attemptsRes.success&&attemptsRes.data)setCloud(attemptsRes.data.attempts);
      else setCloudError(attemptsRes.error?.message||'Could not retrieve cloud history');
      if(intelRes.success&&intelRes.data?.intelligence)setCloudIntelligence(intelRes.data.intelligence);
      setCloudDone(true);
    }).catch(()=>{if(active)setCloudDone(true);});
    return()=>{active=false};
  },[status,session?.user?.email]);
  const [stats] = useState(loadDashboardStats);
  const [history] = useState(loadQuizHistory);
  const [achievements] = useState(loadAchievements);
  const [bookmarks] = useState(loadBookmarks);
  const localIntelligence = useMemo(
    () => computeLocalIntelligence(history, stats, bookmarks),
    [history, stats, bookmarks],
  );
  const activeIntelligence =
    cloudIntelligence && (cloudIntelligence.summary.completedAttempts > 0 || cloudIntelligence.summary.unfinishedCount > 0)
      ? cloudIntelligence
      : localIntelligence;
  const intelligenceSource =
    cloudIntelligence && (cloudIntelligence.summary.completedAttempts > 0 || cloudIntelligence.summary.unfinishedCount > 0)
      ? 'cloud'
      : 'local';
  const hasActivity = stats && (stats.totalAttempts > 0 || history.length > 0 || cloud.length > 0);

  return (
    <>
      <Header />
      <main className="flex-1 bg-background dark:bg-background">
        <div className="container mx-auto px-4 py-8">
          {/* Header */}
          <div className="mb-8">
            <p className="ep-eyebrow mb-1">ExamPro workspace</p>
            <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
            <p className="text-muted-foreground mt-1">
              Track your progress, readiness and revision schedule
            </p>
          </div>

          <LearningIntelligencePanel data={activeIntelligence} source={intelligenceSource} />

          <section className="mb-8 rounded-xl border bg-card p-5"><h2 className="text-xl font-bold">Synced exam results</h2>
            <p className="mt-1 text-sm text-muted-foreground">Completed scored ExamPro tests appear here after you sign in with the same verified account on any device. Guest and legacy practice progress stays local to this browser.</p>
            {status !== 'authenticated' || !session?.user?.email ? <p className="mt-3 text-sm"><Link href="/auth/signin?callbackUrl=/dashboard" className="font-semibold text-accent-ink underline underline-offset-4">Sign in to sync results</Link></p> : null}
            {cloudLoading && <div role="status" aria-label="Loading synced results" className="mt-4 space-y-2"><div className="ep-skeleton h-10" /><div className="ep-skeleton h-10" /></div>}
            {cloudError&&<p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{cloudError}</p>}
            {!cloudLoading && cloud.length > 0 && <ul className="mt-3 divide-y">{cloud.map(item=><li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><span><strong>{item.title}</strong><span className="ml-2 text-muted-foreground">{item.submittedAt?'Submitted':'In progress'}</span></span><span className="tabular-nums">{item.result?`${item.result.score}/${item.result.total} (${item.result.percentage}%)`:''} <Link className="ml-2 font-medium text-accent-ink underline underline-offset-4" href={`/dashboard/attempts/${item.id}`}>{item.submittedAt?'Review':'Resume / inspect'}</Link></span></li>)}</ul>}
          </section>
          <EbookResults />
          {!hasActivity ? (
            /* Empty State */
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col items-center justify-center py-12"
            >
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-accent-soft dark:bg-accent-soft/50">
                <BookOpen className="h-10 w-10 text-accent-ink dark:text-accent-ink" />
              </div>
              <h2 className="mt-6 text-xl font-semibold">No activity yet</h2>
              <p className="mt-2 text-center text-muted-foreground max-w-md">
                Start practicing quizzes to see your statistics, track your
                progress, and identify areas for improvement.
              </p>
              <Button
                asChild
                size="lg"
                className="mt-6 bg-primary hover:bg-primary-hover"
              >
                <Link href="/">
                  Start Your First Quiz
                  <ArrowRight className="ml-2 h-5 w-5" />
                </Link>
              </Button>
            </motion.div>
          ) : (
            <>
              {/* Stats Grid */}
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 mb-8">
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0 }}
                >
                  <StatsCard
                    title="Total Attempts"
                    value={stats?.totalAttempts || 0}
                    description="Quizzes completed"
                    icon={Target}
                  />
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 }}
                >
                  <StatsCard
                    title="Average Score"
                    value={`${Math.round(stats?.averageScore || 0)}%`}
                    description="Across all quizzes"
                    icon={Trophy}
                  />
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 }}
                >
                  <StatsCard
                    title="Current Streak"
                    value={`${stats?.streak || 0} days`}
                    description="Keep it going!"
                    icon={Flame}
                  />
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.3 }}
                >
                  <StatsCard
                    title="Last Activity"
                    value={
                      stats?.lastAttemptDate
                        ? new Date(stats.lastAttemptDate).toLocaleDateString(
                            'en-US',
                            { month: 'short', day: 'numeric' }
                          )
                        : 'N/A'
                    }
                    description="Most recent quiz"
                    icon={BookOpen}
                  />
                </motion.div>
              </div>

              {/* Charts and Topics Row */}
              <div className="grid gap-6 lg:grid-cols-3 mb-8">
                {/* Performance Trend */}
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.4 }}
                  className="lg:col-span-2"
                >
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Performance Trend</CardTitle>
                    </CardHeader>
                    <CardContent>
                      {history.length > 0 ? (
                        <PerformanceChart data={history} />
                      ) : (
                        <div className="flex h-[250px] items-center justify-center text-muted-foreground">
                          Complete more quizzes to see your trend
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </motion.div>

                {/* Strengths & Weaknesses */}
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.5 }}
                >
                  <Card className="h-full">
                    <CardHeader>
                      <CardTitle className="text-lg">Topic Analysis</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-6">
                      {stats?.strongestTopic ? (
                        <div className="flex items-start gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-100 dark:bg-green-900/30">
                            <TrendingUp className="h-5 w-5 text-green-600" />
                          </div>
                          <div>
                            <p className="text-sm font-medium text-muted-foreground">
                              Strongest Topic
                            </p>
                            <p className="font-semibold text-green-600">
                              {stats.strongestTopic}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface-2 dark:bg-surface-2">
                            <TrendingUp className="h-5 w-5 text-muted-foreground" />
                          </div>
                          <div>
                            <p className="text-sm font-medium text-muted-foreground">
                              Strongest Topic
                            </p>
                            <p className="text-muted-foreground">
                              Complete more quizzes
                            </p>
                          </div>
                        </div>
                      )}

                      {stats?.weakestTopic && stats.weakestTopic !== stats.strongestTopic ? (
                        <div className="flex items-start gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-red-100 dark:bg-red-900/30">
                            <TrendingDown className="h-5 w-5 text-red-600" />
                          </div>
                          <div>
                            <p className="text-sm font-medium text-muted-foreground">
                              Needs Improvement
                            </p>
                            <p className="font-semibold text-red-600">
                              {stats.weakestTopic}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface-2 dark:bg-surface-2">
                            <TrendingDown className="h-5 w-5 text-muted-foreground" />
                          </div>
                          <div>
                            <p className="text-sm font-medium text-muted-foreground">
                              Needs Improvement
                            </p>
                            <p className="text-muted-foreground">
                              Keep practicing
                            </p>
                          </div>
                        </div>
                      )}

                      <Button
                        asChild
                        variant="outline"
                        className="w-full mt-4"
                      >
                        <Link href="/">
                          Practice More
                          <ArrowRight className="ml-2 h-4 w-4" />
                        </Link>
                      </Button>
                    </CardContent>
                  </Card>
                </motion.div>
              </div>

              {/* Recent Quizzes */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.6 }}
              >
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <CardTitle className="text-lg">Recent Quizzes</CardTitle>
                    {history.length > 5 && (
                      <Button variant="ghost" size="sm">
                        View All
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent>
                    <RecentQuizzes quizzes={history.slice(0, 5)} />
                  </CardContent>
                </Card>
              </motion.div>

              {/* Achievements */}
              {achievements.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.7 }}
                >
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg flex items-center gap-2">
                        <Trophy className="h-5 w-5 text-yellow-500" />
                        Achievements
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <AchievementGrid achievements={achievements} />
                    </CardContent>
                  </Card>
                </motion.div>
              )}
            </>
          )}
        </div>
        <div className="mx-auto max-w-6xl px-4"><LiveEventBanner/>{cloud.some(a=>a.submittedAt)&&<><SponsoredSlot slot="RESULT_SCREEN_OFFER"/><ContextualResourceCard topic={stats?.weakestTopic||cloud.find(a=>a.submittedAt)?.title||''}/><SafeAdSense/></>}</div>
      </main>
      <Footer />
    </>
  );
}
