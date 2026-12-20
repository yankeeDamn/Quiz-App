'use strict';

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_ATTEMPTS_FOR_READINESS = 2;
const MIN_QUESTIONS_FOR_READINESS = 15;
const MIN_TOPIC_ATTEMPTS = 5;

function toMs(value) {
  if (!value) return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
}

function localDayKey(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function round(n, digits = 0) {
  const factor = 10 ** digits;
  return Math.round(n * factor) / factor;
}

/**
 * Deterministic, explainable spaced-repetition interval (Leitner-inspired).
 * Higher repeat misses shorten the interval; older clean items schedule further out.
 */
function nextRevisionIntervalDays(missCount, lastMissedMs, nowMs) {
  const ageDays = Math.max(0, Math.floor((nowMs - lastMissedMs) / DAY_MS));
  if (missCount >= 3) return 1;
  if (missCount === 2) return 2;
  if (ageDays >= 7) return 14;
  if (ageDays >= 3) return 7;
  return 3;
}

function classifyTopic(attempted, accuracy) {
  if (attempted < MIN_TOPIC_ATTEMPTS || accuracy === null) return 'insufficient_data';
  if (accuracy >= 75) return 'strong';
  if (accuracy >= 50) return 'steady';
  return 'weak';
}

function computeStreakDays(dayKeysSet, nowMs) {
  if (!dayKeysSet.size) return 0;
  const todayKey = localDayKey(nowMs);
  const yesterdayKey = localDayKey(nowMs - DAY_MS);
  let cursorMs = dayKeysSet.has(todayKey)
    ? Date.parse(todayKey + 'T00:00:00.000Z')
    : dayKeysSet.has(yesterdayKey)
      ? Date.parse(yesterdayKey + 'T00:00:00.000Z')
      : null;
  if (cursorMs === null) return 0;
  let streak = 0;
  while (dayKeysSet.has(localDayKey(cursorMs))) {
    streak++;
    cursorMs -= DAY_MS;
  }
  return streak;
}

function buildTopicSuggestions(weakTopics, skippedRate, pacingStatus) {
  const recommendations = [];
  if (weakTopics.length > 0) {
    const top = weakTopics[0];
    recommendations.push({
      id: 'weak-topic-practice',
      type: 'practice',
      title: `Strengthen ${top.name}`,
      reason: `Accuracy is ${top.accuracy}% across ${top.attempted} attempted questions (${top.incorrect} incorrect).`,
      actionLabel: 'Practice topic mocks',
      href: `/india-mocks?search=${encodeURIComponent(top.name)}`,
      priority: 'high',
    });
  }
  if (skippedRate >= 25) {
    recommendations.push({
      id: 'reduce-skips',
      type: 'study-plan',
      title: 'Build core coverage before timing pressure',
      reason: `You skipped ${Math.round(skippedRate)}% of questions across submitted tests.`,
      actionLabel: 'Open Study Plans',
      href: '/study-plans',
      priority: 'medium',
    });
  }
  if (pacingStatus === 'rushed') {
    recommendations.push({
      id: 'slow-down-pacing',
      type: 'strategy',
      title: 'Spend more time verifying answers',
      reason: 'You are finishing tests noticeably faster than the allotted pace with avoidable mistakes.',
      actionLabel: 'Review saved questions',
      href: '/bookmarks',
      priority: 'medium',
    });
  } else if (pacingStatus === 'slow') {
    recommendations.push({
      id: 'timed-sprints',
      type: 'practice',
      title: 'Practice short timed sprints',
      reason: 'Average time per question is close to or above the target exam pace.',
      actionLabel: 'Browse timed tests',
      href: '/india-mocks',
      priority: 'medium',
    });
  }
  recommendations.push({
    id: 'concept-reading',
    type: 'ebook',
    title: 'Reinforce concepts with guided reading',
    reason: 'Review concise chapter notes and concept checks between timed mock tests.',
    actionLabel: 'Open IT Ebooks & Notes',
    href: '/certifications?tab=start-learning',
    priority: 'low',
  });
  return recommendations.slice(0, 4);
}

/**
 * Pure rule-based learning intelligence engine.
 * Computes strictly from verified attempt records — zero fabricated metrics or external AI calls.
 */
function computeLearningIntelligence({ attempts = [], bookmarksCount = 0, nowMs = Date.now() } = {}) {
  const safeAttempts = Array.isArray(attempts) ? attempts : [];
  const submitted = [];
  const unfinishedAttempts = [];

  for (const row of safeAttempts) {
    if (!row || !row.id) continue;
    const title = String(row.snapshot?.name || row.title || row.test_id || 'Mock test');
    const submittedMs = toMs(row.submitted_at || row.submittedAt);
    const startedMs = toMs(row.started_at || row.startedAt);
    if (submittedMs !== null && row.result && typeof row.result === 'object') {
      submitted.push({
        id: String(row.id),
        testId: String(row.test_id || row.testId || ''),
        title,
        snapshot: row.snapshot || null,
        result: row.result,
        startedMs,
        submittedMs,
      });
    } else if (submittedMs === null) {
      unfinishedAttempts.push({
        id: String(row.id),
        testId: String(row.test_id || row.testId || ''),
        title,
        startedAt: startedMs ? new Date(startedMs).toISOString() : null,
        resumeUrl: `/dashboard/attempts/${row.id}`,
      });
    }
  }

  submitted.sort((a, b) => a.submittedMs - b.submittedMs);

  const topicMap = new Map();
  const missMap = new Map();
  const activeDayKeys = new Set();
  const trend = [];

  let totalQuestions = 0;
  let totalAttempted = 0;
  let totalCorrect = 0;
  let totalIncorrect = 0;
  let totalSkipped = 0;
  let totalElapsedSec = 0;
  let totalAllowedSec = 0;

  let weekAttempts = 0;
  let weekAttemptedQ = 0;
  let weekCorrectQ = 0;
  const weekActiveDays = new Set();
  let prevWeekAttempts = 0;
  let prevWeekCorrect = 0;
  let prevWeekAttempted = 0;

  const weekStartMs = nowMs - 7 * DAY_MS;
  const prevWeekStartMs = nowMs - 14 * DAY_MS;

  for (const a of submitted) {
    const dayKey = localDayKey(a.submittedMs);
    activeDayKeys.add(dayKey);

    const review = Array.isArray(a.result.review) ? a.result.review : [];
    const questions = Array.isArray(a.snapshot?.questions) ? a.snapshot.questions : [];
    const qById = new Map(questions.map((q) => [q.id, q]));

    let attQ = 0;
    let corrQ = 0;
    let incQ = 0;
    let skipQ = 0;

    if (review.length > 0) {
      for (const item of review) {
        const q = qById.get(item.id);
        const topicName = String(q?.topicName || q?.topic || 'General').trim() || 'General';
        const topicKey = topicName.toLowerCase();
        const entry = topicMap.get(topicKey) || {
          topicId: String(q?.topic || topicKey),
          name: topicName,
          total: 0,
          attempted: 0,
          correct: 0,
          incorrect: 0,
          skipped: 0,
        };
        const selected = Number(item.selected);
        const skipped = !Number.isInteger(selected) || selected === -1;
        entry.total++;
        if (skipped) {
          entry.skipped++;
          skipQ++;
        } else {
          entry.attempted++;
          attQ++;
          if (item.correct === true) {
            entry.correct++;
            corrQ++;
          } else {
            entry.incorrect++;
            incQ++;
            if (q && q.question) {
              const missKey = `${a.testId}:${q.id}`;
              const prev = missMap.get(missKey);
              if (prev) {
                prev.missCount++;
                prev.lastMissedMs = Math.max(prev.lastMissedMs, a.submittedMs);
                prev.attemptId = a.id;
              } else {
                missMap.set(missKey, {
                  key: missKey,
                  questionId: String(q.id),
                  testId: a.testId,
                  attemptId: a.id,
                  title: a.title,
                  topic: topicName,
                  question: String(q.question).slice(0, 260),
                  missCount: 1,
                  lastMissedMs: a.submittedMs,
                });
              }
            }
          }
        }
        topicMap.set(topicKey, entry);
      }
    } else {
      corrQ = Math.max(0, Number(a.result.correct) || 0);
      incQ = Math.max(0, Number(a.result.incorrect) || 0);
      skipQ = Math.max(0, Number(a.result.skipped) || 0);
      attQ = corrQ + incQ;
    }

    const qCount = questions.length || attQ + skipQ || Number(a.result.total) || 0;
    totalQuestions += qCount;
    totalAttempted += attQ;
    totalCorrect += corrQ;
    totalIncorrect += incQ;
    totalSkipped += skipQ;

    const elapsedSec =
      a.startedMs !== null && a.submittedMs >= a.startedMs
        ? Math.min(4 * 3600, Math.round((a.submittedMs - a.startedMs) / 1000))
        : 0;
    const allowedMinutes = Number(a.snapshot?.minutes);
    if (elapsedSec > 0 && Number.isFinite(allowedMinutes) && allowedMinutes > 0 && qCount > 0) {
      totalElapsedSec += elapsedSec;
      totalAllowedSec += Math.round(allowedMinutes * 60);
    }

    const pct = clamp(Number(a.result.percentage) || 0, 0, 100);
    const acc = attQ > 0 ? round((100 * corrQ) / attQ) : null;
    trend.push({
      attemptId: a.id,
      title: a.title,
      date: new Date(a.submittedMs).toISOString(),
      percentage: round(pct, 1),
      accuracy: acc,
      attempted: attQ,
      total: qCount,
    });

    if (a.submittedMs >= weekStartMs) {
      weekAttempts++;
      weekAttemptedQ += attQ;
      weekCorrectQ += corrQ;
      weekActiveDays.add(dayKey);
    } else if (a.submittedMs >= prevWeekStartMs) {
      prevWeekAttempts++;
      prevWeekAttempted += attQ;
      prevWeekCorrect += corrQ;
    }
  }

  const topics = Array.from(topicMap.values())
    .map((t) => {
      const accuracy = t.attempted > 0 ? round((100 * t.correct) / t.attempted) : null;
      return {
        ...t,
        accuracy,
        mastery: classifyTopic(t.attempted, accuracy),
      };
    })
    .sort((a, b) => (a.accuracy ?? -1) - (b.accuracy ?? -1) || b.incorrect - a.incorrect);

  const weakTopics = topics.filter((t) => t.mastery === 'weak').slice(0, 5);
  const strongTopics = topics
    .filter((t) => t.mastery === 'strong')
    .sort((a, b) => (b.accuracy ?? 0) - (a.accuracy ?? 0) || b.attempted - a.attempted)
    .slice(0, 5);

  let trendDirection = 'insufficient_data';
  let trendDelta = null;
  if (trend.length >= 4) {
    const mid = Math.floor(trend.length / 2);
    const firstAvg = trend.slice(0, mid).reduce((s, x) => s + x.percentage, 0) / mid;
    const recentAvg = trend.slice(mid).reduce((s, x) => s + x.percentage, 0) / (trend.length - mid);
    trendDelta = round(recentAvg - firstAvg, 1);
    trendDirection = trendDelta >= 5 ? 'improving' : trendDelta <= -5 ? 'declining' : 'steady';
  }

  const overallAccuracy = totalAttempted > 0 ? round((100 * totalCorrect) / totalAttempted) : null;
  const skippedRate = totalQuestions > 0 ? round((100 * totalSkipped) / totalQuestions) : 0;

  let pacingStatus = 'insufficient_data';
  let avgSecondsPerQuestion = null;
  let allowedSecondsPerQuestion = null;
  if (submitted.length > 0 && totalAttempted >= 10 && totalElapsedSec > 0 && totalAllowedSec > 0) {
    avgSecondsPerQuestion = round(totalElapsedSec / totalAttempted, 1);
    allowedSecondsPerQuestion = round(totalAllowedSec / Math.max(1, totalQuestions), 1);
    const ratio = avgSecondsPerQuestion / allowedSecondsPerQuestion;
    if (ratio < 0.5 && (overallAccuracy ?? 0) < 75) pacingStatus = 'rushed';
    else if (ratio > 1.1) pacingStatus = 'slow';
    else pacingStatus = 'balanced';
  }

  // Explainable exam-readiness score with strict insufficient-data guard.
  let readiness;
  if (submitted.length < MIN_ATTEMPTS_FOR_READINESS || totalAttempted < MIN_QUESTIONS_FOR_READINESS) {
    readiness = {
      status: 'insufficient_data',
      score: null,
      completedAttempts: submitted.length,
      attemptedQuestions: totalAttempted,
      requiredAttempts: MIN_ATTEMPTS_FOR_READINESS,
      requiredQuestions: MIN_QUESTIONS_FOR_READINESS,
      factors: [],
      explanation: `Complete at least ${MIN_ATTEMPTS_FOR_READINESS} scored tests and ${MIN_QUESTIONS_FOR_READINESS} attempted questions to unlock an explainable readiness estimate.`,
    };
  } else {
    const recentWindow = trend.slice(-5);
    const recentPctAvg = recentWindow.reduce((s, x) => s + x.percentage, 0) / recentWindow.length;
    const accuracyComponent = overallAccuracy ?? 0;
    const completionRatio = totalQuestions > 0 ? (100 * totalAttempted) / totalQuestions : 0;
    const distinctTopics = topics.filter((t) => t.attempted >= MIN_TOPIC_ATTEMPTS).length;
    const coverageComponent = clamp(distinctTopics * 25, 0, 100);
    const variance =
      recentWindow.reduce((s, x) => s + (x.percentage - recentPctAvg) ** 2, 0) /
      recentWindow.length;
    const consistencyComponent = clamp(100 - Math.sqrt(variance) * 1.5, 0, 100);
    const score = round(
      accuracyComponent * 0.5 +
        consistencyComponent * 0.25 +
        completionRatio * 0.15 +
        coverageComponent * 0.1
    );
    readiness = {
      status: score >= 75 ? 'exam_ready' : score >= 55 ? 'building' : 'early_stage',
      score: clamp(score, 0, 100),
      completedAttempts: submitted.length,
      attemptedQuestions: totalAttempted,
      requiredAttempts: MIN_ATTEMPTS_FOR_READINESS,
      requiredQuestions: MIN_QUESTIONS_FOR_READINESS,
      factors: [
        { label: 'Overall accuracy', weight: 50, value: round(accuracyComponent) },
        { label: 'Score consistency', weight: 25, value: round(consistencyComponent) },
        { label: 'Attempt completion', weight: 15, value: round(completionRatio) },
        { label: 'Topic coverage', weight: 10, value: round(coverageComponent) },
      ],
      explanation:
        'Calculated transparently from your submitted test history using accuracy (50%), consistency across recent tests (25%), completion rate (15%) and topic coverage (10%).',
    };
  }

  const revisionQueue = Array.from(missMap.values())
    .map((item) => {
      const intervalDays = nextRevisionIntervalDays(item.missCount, item.lastMissedMs, nowMs);
      const nextReviewAt = new Date(item.lastMissedMs + intervalDays * DAY_MS).toISOString();
      return {
        key: item.key,
        questionId: item.questionId,
        testId: item.testId,
        attemptId: item.attemptId,
        title: item.title,
        topic: item.topic,
        question: item.question,
        missCount: item.missCount,
        intervalDays,
        due: item.lastMissedMs + intervalDays * DAY_MS <= nowMs,
        nextReviewAt,
        reviewUrl: `/dashboard/attempts/${item.attemptId}`,
      };
    })
    .sort((a, b) => Number(b.due) - Number(a.due) || b.missCount - a.missCount)
    .slice(0, 25);

  const streakDays = computeStreakDays(activeDayKeys, nowMs);
  const weekAccuracy = weekAttemptedQ > 0 ? round((100 * weekCorrectQ) / weekAttemptedQ) : null;
  const prevWeekAccuracy =
    prevWeekAttempted > 0 ? round((100 * prevWeekCorrect) / prevWeekAttempted) : null;

  const dailyObjectives = [];
  if (unfinishedAttempts.length > 0) {
    dailyObjectives.push({
      id: 'resume-unfinished',
      label: `Resume "${unfinishedAttempts[0].title}"`,
      detail: 'Finish your in-progress attempt before it expires.',
      href: unfinishedAttempts[0].resumeUrl,
      done: false,
    });
  }
  const dueRevisionCount = revisionQueue.filter((item) => item.due).length;
  dailyObjectives.push({
    id: 'revision-goal',
    label:
      dueRevisionCount > 0
        ? `Revise ${Math.min(5, dueRevisionCount)} missed question${dueRevisionCount === 1 ? '' : 's'}`
        : 'Bookmark tricky questions as you practice',
    detail:
      dueRevisionCount > 0
        ? 'Spaced repetition brings missed items back before you forget them.'
        : 'No missed items are due for review right now.',
    href: dueRevisionCount > 0 ? revisionQueue[0].reviewUrl : '/bookmarks',
    done: dueRevisionCount === 0 && submitted.length > 0,
  });
  dailyObjectives.push({
    id: 'practice-goal',
    label: weakTopics.length
      ? `Complete 1 practice set on ${weakTopics[0].name}`
      : 'Complete 1 timed mock or daily challenge',
    detail: weakTopics.length
      ? `Current accuracy: ${weakTopics[0].accuracy}% across ${weakTopics[0].attempted} questions.`
      : 'Consistent short sessions build exam stamina.',
    href: weakTopics.length
      ? `/india-mocks?search=${encodeURIComponent(weakTopics[0].name)}`
      : '/india-mocks',
    done: activeDayKeys.has(localDayKey(nowMs)),
  });

  let motivationalFeedback;
  if (submitted.length === 0) {
    motivationalFeedback =
      'Take your first scored mock test to unlock real accuracy trends, weak-topic guidance and spaced-repetition revision.';
  } else if (trendDirection === 'improving') {
    motivationalFeedback = `Your recent scores are up ${trendDelta} points compared with earlier attempts. Keep revising missed questions to lock in those gains.`;
  } else if (weakTopics.length > 0) {
    motivationalFeedback = `Focus your next session on ${weakTopics[0].name} (${weakTopics[0].accuracy}% accuracy). Fixing your weakest area usually yields the fastest score gain.`;
  } else if (streakDays >= 3) {
    motivationalFeedback = `Strong consistency — ${streakDays} active days in a row. Add a timed test to keep momentum.`;
  } else {
    motivationalFeedback =
      'Steady progress across your submitted tests. Keep alternating timed practice with concise concept review.';
  }

  return {
    generatedAt: new Date(nowMs).toISOString(),
    methodology:
      'Rule-based insights computed solely from your verified submitted exam attempts. No paid AI models, peer rankings or estimated metrics are fabricated.',
    summary: {
      completedAttempts: submitted.length,
      unfinishedCount: unfinishedAttempts.length,
      totalQuestions,
      totalAttempted,
      totalCorrect,
      totalIncorrect,
      totalSkipped,
      overallAccuracy,
      skippedRate,
      bookmarksCount: Math.max(0, Number(bookmarksCount) || 0),
    },
    readiness,
    topics,
    weakTopics,
    strongTopics,
    trend: {
      direction: trendDirection,
      deltaPoints: trendDelta,
      points: trend.slice(-12),
    },
    timeManagement: {
      status: pacingStatus,
      avgSecondsPerQuestion,
      allowedSecondsPerQuestion,
      note: 'Derived from total elapsed time per attempt divided by attempted questions (per-question timers are not stored).',
    },
    recommendations: buildTopicSuggestions(weakTopics, skippedRate, pacingStatus),
    dailyObjectives,
    revisionQueue,
    unfinishedAttempts,
    engagement: {
      streakDays,
      weeklySummary: {
        attempts: weekAttempts,
        attemptedQuestions: weekAttemptedQ,
        accuracy: weekAccuracy,
        activeDays: weekActiveDays.size,
        previousWeekAttempts: prevWeekAttempts,
        accuracyDelta:
          weekAccuracy !== null && prevWeekAccuracy !== null
            ? round(weekAccuracy - prevWeekAccuracy)
            : null,
      },
      motivationalFeedback,
    },
  };
}

module.exports = {
  computeLearningIntelligence,
  nextRevisionIntervalDays,
  classifyTopic,
  computeStreakDays,
  MIN_ATTEMPTS_FOR_READINESS,
  MIN_QUESTIONS_FOR_READINESS,
  MIN_TOPIC_ATTEMPTS,
};
