import { getStoragePrefix } from '@/components/layout/user-storage-provider';
import type { Bookmark, DashboardStats, QuizResult } from '@/lib/types';

export type MasteryTier = 'strong' | 'steady' | 'weak' | 'insufficient_data';

export interface IntelligenceTopic {
  topicId: string;
  name: string;
  total: number;
  attempted: number;
  correct: number;
  incorrect: number;
  skipped: number;
  accuracy: number | null;
  mastery: MasteryTier;
}

export interface ReadinessFactor {
  label: string;
  weight: number;
  value: number;
}

export interface RevisionItem {
  key: string;
  questionId: string;
  testId: string;
  attemptId: string;
  title: string;
  topic: string;
  question: string;
  missCount: number;
  intervalDays: number;
  due: boolean;
  nextReviewAt: string;
  reviewUrl: string;
}

export interface LearningIntelligence {
  generatedAt: string;
  methodology: string;
  summary: {
    completedAttempts: number;
    unfinishedCount: number;
    totalQuestions: number;
    totalAttempted: number;
    totalCorrect: number;
    totalIncorrect: number;
    totalSkipped: number;
    overallAccuracy: number | null;
    skippedRate: number;
    bookmarksCount: number;
  };
  readiness: {
    status: 'insufficient_data' | 'early_stage' | 'building' | 'exam_ready';
    score: number | null;
    completedAttempts: number;
    attemptedQuestions: number;
    requiredAttempts: number;
    requiredQuestions: number;
    factors: ReadinessFactor[];
    explanation: string;
  };
  topics: IntelligenceTopic[];
  weakTopics: IntelligenceTopic[];
  strongTopics: IntelligenceTopic[];
  trend: {
    direction: 'improving' | 'declining' | 'steady' | 'insufficient_data';
    deltaPoints: number | null;
    points: Array<{
      attemptId: string;
      title: string;
      date: string;
      percentage: number;
      accuracy: number | null;
      attempted: number;
      total: number;
    }>;
  };
  timeManagement: {
    status: 'rushed' | 'balanced' | 'slow' | 'insufficient_data';
    avgSecondsPerQuestion: number | null;
    allowedSecondsPerQuestion: number | null;
    note: string;
  };
  recommendations: Array<{
    id: string;
    type: 'practice' | 'study-plan' | 'strategy' | 'ebook';
    title: string;
    reason: string;
    actionLabel: string;
    href: string;
    priority: 'high' | 'medium' | 'low';
  }>;
  dailyObjectives: Array<{
    id: string;
    label: string;
    detail: string;
    href: string;
    done: boolean;
  }>;
  revisionQueue: RevisionItem[];
  unfinishedAttempts: Array<{
    id: string;
    testId: string;
    title: string;
    startedAt: string | null;
    resumeUrl: string;
  }>;
  engagement: {
    streakDays: number;
    weeklySummary: {
      attempts: number;
      attemptedQuestions: number;
      accuracy: number | null;
      activeDays: number;
      previousWeekAttempts: number;
      accuracyDelta: number | null;
    };
    motivationalFeedback: string;
  };
}

export type RevisionRating = 'again' | 'good' | 'mastered';

export interface RevisionScheduleEntry {
  rating: RevisionRating;
  intervalDays: number;
  reviewedAt: string;
  nextReviewAt: string;
}

const RATING_INTERVAL_DAYS: Record<RevisionRating, number> = {
  again: 1,
  good: 3,
  mastered: 7,
};

function revisionStorageKey(): string {
  return `${getStoragePrefix()}epp_revision_schedule_v1`;
}

export function readRevisionSchedule(): Record<string, RevisionScheduleEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(revisionStorageKey());
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, RevisionScheduleEntry>) : {};
  } catch {
    return {};
  }
}

export function saveRevisionRating(key: string, rating: RevisionRating): Record<string, RevisionScheduleEntry> {
  const intervalDays = RATING_INTERVAL_DAYS[rating];
  const now = Date.now();
  const next: Record<string, RevisionScheduleEntry> = {
    ...readRevisionSchedule(),
    [key]: {
      rating,
      intervalDays,
      reviewedAt: new Date(now).toISOString(),
      nextReviewAt: new Date(now + intervalDays * 86400000).toISOString(),
    },
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(revisionStorageKey(), JSON.stringify(next));
    } catch {
      /* browser storage disabled or full */
    }
  }
  return next;
}

function classifyTopicLocal(attempted: number, accuracy: number | null): MasteryTier {
  if (attempted < 5 || accuracy === null) return 'insufficient_data';
  if (accuracy >= 75) return 'strong';
  if (accuracy >= 50) return 'steady';
  return 'weak';
}

/**
 * Computes rule-based intelligence strictly from local browser quiz history
 * when a learner is browsing as a guest or has local practice attempts only.
 */
export function computeLocalIntelligence(
  history: QuizResult[],
  stats: DashboardStats,
  bookmarks: Bookmark[],
  nowMs = Date.now(),
): LearningIntelligence {
  const ordered = [...history].sort((a, b) => a.completedAt - b.completedAt);
  const topics: IntelligenceTopic[] = Object.entries(stats.topicStats || {})
    .map(([name, entry]) => {
      const total = Math.max(0, entry.total || 0);
      const correct = Math.max(0, entry.correct || 0);
      const incorrect = Math.max(0, total - correct);
      const accuracy = total > 0 ? Math.round((100 * correct) / total) : null;
      return {
        topicId: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        name,
        total,
        attempted: total,
        correct,
        incorrect,
        skipped: 0,
        accuracy,
        mastery: classifyTopicLocal(total, accuracy),
      };
    })
    .sort((a, b) => (a.accuracy ?? -1) - (b.accuracy ?? -1));

  const weakTopics = topics.filter((t) => t.mastery === 'weak').slice(0, 5);
  const strongTopics = topics
    .filter((t) => t.mastery === 'strong')
    .sort((a, b) => (b.accuracy ?? 0) - (a.accuracy ?? 0))
    .slice(0, 5);

  const totalQuestions = ordered.reduce((s, r) => s + (r.totalQuestions || 0), 0);
  const totalCorrect = ordered.reduce((s, r) => s + (r.correct || 0), 0);
  const totalIncorrect = ordered.reduce((s, r) => s + (r.incorrect || 0), 0);
  const totalSkipped = ordered.reduce((s, r) => s + (r.skipped || 0), 0);
  const totalAttempted = totalCorrect + totalIncorrect;
  const overallAccuracy = totalAttempted > 0 ? Math.round((100 * totalCorrect) / totalAttempted) : null;
  const skippedRate = totalQuestions > 0 ? Math.round((100 * totalSkipped) / totalQuestions) : 0;

  let trendDirection: LearningIntelligence['trend']['direction'] = 'insufficient_data';
  let trendDelta: number | null = null;
  if (ordered.length >= 4) {
    const mid = Math.floor(ordered.length / 2);
    const firstAvg = ordered.slice(0, mid).reduce((s, x) => s + x.percentage, 0) / mid;
    const recentAvg = ordered.slice(mid).reduce((s, x) => s + x.percentage, 0) / (ordered.length - mid);
    trendDelta = Math.round((recentAvg - firstAvg) * 10) / 10;
    trendDirection = trendDelta >= 5 ? 'improving' : trendDelta <= -5 ? 'declining' : 'steady';
  }

  const weekStart = nowMs - 7 * 86400000;
  const prevStart = nowMs - 14 * 86400000;
  const weekItems = ordered.filter((r) => r.completedAt >= weekStart);
  const prevWeekItems = ordered.filter((r) => r.completedAt >= prevStart && r.completedAt < weekStart);
  const weekAtt = weekItems.reduce((s, r) => s + r.correct + r.incorrect, 0);
  const weekCorr = weekItems.reduce((s, r) => s + r.correct, 0);
  const prevAtt = prevWeekItems.reduce((s, r) => s + r.correct + r.incorrect, 0);
  const prevCorr = prevWeekItems.reduce((s, r) => s + r.correct, 0);
  const weekAcc = weekAtt > 0 ? Math.round((100 * weekCorr) / weekAtt) : null;
  const prevAcc = prevAtt > 0 ? Math.round((100 * prevCorr) / prevAtt) : null;
  const activeDays = new Set(weekItems.map((r) => new Date(r.completedAt).toISOString().slice(0, 10))).size;

  const readiness =
    ordered.length < 2 || totalAttempted < 15
      ? {
          status: 'insufficient_data' as const,
          score: null,
          completedAttempts: ordered.length,
          attemptedQuestions: totalAttempted,
          requiredAttempts: 2,
          requiredQuestions: 15,
          factors: [],
          explanation:
            'Complete at least 2 quizzes and 15 attempted questions to unlock your explainable readiness estimate.',
        }
      : (() => {
          const recent = ordered.slice(-5);
          const avg = recent.reduce((s, x) => s + x.percentage, 0) / recent.length;
          const variance = recent.reduce((s, x) => s + (x.percentage - avg) ** 2, 0) / recent.length;
          const consistency = Math.max(0, Math.min(100, Math.round(100 - Math.sqrt(variance) * 1.5)));
          const completion = totalQuestions > 0 ? Math.round((100 * totalAttempted) / totalQuestions) : 0;
          const coverage = Math.min(100, topics.filter((t) => t.attempted >= 5).length * 25);
          const acc = overallAccuracy ?? 0;
          const score = Math.round(acc * 0.5 + consistency * 0.25 + completion * 0.15 + coverage * 0.1);
          return {
            status: (score >= 75 ? 'exam_ready' : score >= 55 ? 'building' : 'early_stage') as
              | 'exam_ready'
              | 'building'
              | 'early_stage',
            score,
            completedAttempts: ordered.length,
            attemptedQuestions: totalAttempted,
            requiredAttempts: 2,
            requiredQuestions: 15,
            factors: [
              { label: 'Overall accuracy', weight: 50, value: acc },
              { label: 'Score consistency', weight: 25, value: consistency },
              { label: 'Attempt completion', weight: 15, value: completion },
              { label: 'Topic coverage', weight: 10, value: coverage },
            ],
            explanation:
              'Calculated from local quiz history using accuracy (50%), score consistency (25%), completion rate (15%) and topic coverage (10%).',
          };
        })();

  const recommendations: LearningIntelligence['recommendations'] = [];
  if (weakTopics.length > 0) {
    recommendations.push({
      id: 'local-weak',
      type: 'practice',
      title: `Strengthen ${weakTopics[0].name}`,
      reason: `Accuracy is ${weakTopics[0].accuracy}% across ${weakTopics[0].attempted} attempted questions.`,
      actionLabel: 'Practice topic mocks',
      href: `/india-mocks?search=${encodeURIComponent(weakTopics[0].name)}`,
      priority: 'high',
    });
  }
  recommendations.push({
    id: 'local-study',
    type: 'study-plan',
    title: 'Follow a structured Study Plan',
    reason: 'Consistent daily targets keep revision balanced across subjects.',
    actionLabel: 'Explore Study Plans',
    href: '/study-plans',
    priority: 'medium',
  });
  recommendations.push({
    id: 'local-ebooks',
    type: 'ebook',
    title: 'Review concepts in IT Ebooks & Notes',
    reason: 'Strengthen fundamentals with concept checks before timed mocks.',
    actionLabel: 'Open Ebook library',
    href: '/certifications?tab=start-learning',
    priority: 'low',
  });

  return {
    generatedAt: new Date(nowMs).toISOString(),
    methodology:
      'Rule-based insights computed from your practice results stored in this browser. Sign in to sync server-graded mock attempts across devices.',
    summary: {
      completedAttempts: ordered.length,
      unfinishedCount: 0,
      totalQuestions,
      totalAttempted,
      totalCorrect,
      totalIncorrect,
      totalSkipped,
      overallAccuracy,
      skippedRate,
      bookmarksCount: bookmarks.length,
    },
    readiness,
    topics,
    weakTopics,
    strongTopics,
    trend: {
      direction: trendDirection,
      deltaPoints: trendDelta,
      points: ordered.slice(-12).map((r) => ({
        attemptId: r.id,
        title: r.quizTitle,
        date: new Date(r.completedAt).toISOString(),
        percentage: Math.round(r.percentage * 10) / 10,
        accuracy: r.correct + r.incorrect > 0 ? Math.round((100 * r.correct) / (r.correct + r.incorrect)) : null,
        attempted: r.correct + r.incorrect,
        total: r.totalQuestions,
      })),
    },
    timeManagement: {
      status: 'insufficient_data',
      avgSecondsPerQuestion: null,
      allowedSecondsPerQuestion: null,
      note: 'Timed pacing insights unlock from server-graded mock tests.',
    },
    recommendations,
    dailyObjectives: [
      {
        id: 'local-bookmarks',
        label: bookmarks.length > 0 ? `Review ${Math.min(5, bookmarks.length)} bookmarked question${bookmarks.length === 1 ? '' : 's'}` : 'Bookmark tough questions during quizzes',
        detail: 'Save tricky items to revisit them with spaced repetition.',
        href: '/bookmarks',
        done: false,
      },
      {
        id: 'local-mock',
        label: 'Complete 1 timed mock test or daily challenge',
        detail: 'Build real exam pacing and negative-marking awareness.',
        href: '/india-mocks',
        done: weekItems.some((r) => new Date(r.completedAt).toISOString().slice(0, 10) === new Date(nowMs).toISOString().slice(0, 10)),
      },
    ],
    revisionQueue: [],
    unfinishedAttempts: [],
    engagement: {
      streakDays: stats.streak || 0,
      weeklySummary: {
        attempts: weekItems.length,
        attemptedQuestions: weekAtt,
        accuracy: weekAcc,
        activeDays,
        previousWeekAttempts: prevWeekItems.length,
        accuracyDelta: weekAcc !== null && prevAcc !== null ? weekAcc - prevAcc : null,
      },
      motivationalFeedback:
        ordered.length === 0
          ? 'Start your first practice quiz or timed mock test to unlock personalised readiness insights.'
          : weakTopics.length > 0
            ? `Your fastest gain right now is ${weakTopics[0].name} (${weakTopics[0].accuracy}% accuracy).`
            : 'Steady progress. Keep combining timed tests with focused revision.',
    },
  };
}
