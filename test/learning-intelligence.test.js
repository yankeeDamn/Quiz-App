'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  computeLearningIntelligence,
  nextRevisionIntervalDays,
  classifyTopic,
  computeStreakDays,
} = require('../src/services/learning-intelligence');

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-20T12:00:00.000Z');

function makeAttempt({ id, testId = 'mock-1', title = 'SSC Practice', daysAgo = 0, minutes = 20, durationMin = 15, items }) {
  const submittedMs = NOW - daysAgo * DAY;
  const startedMs = submittedMs - durationMin * 60 * 1000;
  const questions = items.map((item, idx) => ({
    id: item.id || `q${idx + 1}`,
    topic: item.topic || 'General',
    topicName: item.topicName || item.topic || 'General',
    question: item.question || `Question ${idx + 1}`,
  }));
  const review = items.map((item, idx) => ({
    id: item.id || `q${idx + 1}`,
    selected: item.skipped ? -1 : item.correct ? 0 : 1,
    correct: Boolean(item.correct),
  }));
  const correct = review.filter((r) => r.selected !== -1 && r.correct).length;
  const incorrect = review.filter((r) => r.selected !== -1 && !r.correct).length;
  const skipped = review.filter((r) => r.selected === -1).length;
  const percentage = questions.length ? Math.round((100 * correct) / questions.length) : 0;
  return {
    id,
    test_id: testId,
    snapshot: { name: title, minutes, questions },
    result: { score: correct, total: questions.length, percentage, correct, incorrect, skipped, review },
    started_at: new Date(startedMs).toISOString(),
    submitted_at: new Date(submittedMs).toISOString(),
  };
}

test('empty attempts report insufficient data and zero fabricated metrics', () => {
  const out = computeLearningIntelligence({ attempts: [], bookmarksCount: 3, nowMs: NOW });
  assert.equal(out.summary.completedAttempts, 0);
  assert.equal(out.summary.bookmarksCount, 3);
  assert.equal(out.summary.overallAccuracy, null);
  assert.equal(out.readiness.status, 'insufficient_data');
  assert.equal(out.readiness.score, null);
  assert.equal(out.trend.direction, 'insufficient_data');
  assert.equal(out.timeManagement.status, 'insufficient_data');
  assert.equal(out.revisionQueue.length, 0);
  assert.equal(out.engagement.streakDays, 0);
});

test('single attempt unlocks no readiness score until minimum thresholds are met', () => {
  const a1 = makeAttempt({
    id: 'a1',
    daysAgo: 1,
    items: Array.from({ length: 10 }, (_, i) => ({ topic: 'Polity', correct: i < 8 })),
  });
  const out = computeLearningIntelligence({ attempts: [a1], nowMs: NOW });
  assert.equal(out.summary.completedAttempts, 1);
  assert.equal(out.readiness.status, 'insufficient_data');
  assert.equal(out.readiness.score, null);
  assert.equal(out.strongTopics.length, 1);
  assert.equal(out.strongTopics[0].name, 'Polity');
});

test('multi-attempt analysis computes weak/strong topics, trend, readiness, pacing and revision queue', () => {
  const attempts = [
    makeAttempt({
      id: 'a1',
      daysAgo: 5,
      minutes: 20,
      durationMin: 18,
      items: [
        ...Array.from({ length: 5 }, (_, i) => ({ id: `q-alg-${i}`, topic: 'Algebra', correct: i < 1 })),
        ...Array.from({ length: 5 }, (_, i) => ({ id: `q-pol-${i}`, topic: 'Polity', correct: i < 4 })),
      ],
    }),
    makeAttempt({
      id: 'a2',
      daysAgo: 2,
      minutes: 20,
      durationMin: 17,
      items: [
        ...Array.from({ length: 5 }, (_, i) => ({ id: `q-alg-${i}`, topic: 'Algebra', correct: i < 2 })),
        ...Array.from({ length: 5 }, (_, i) => ({ id: `q-pol-${i}`, topic: 'Polity', correct: true })),
      ],
    }),
    makeAttempt({
      id: 'a3',
      daysAgo: 1,
      minutes: 20,
      durationMin: 16,
      items: [
        ...Array.from({ length: 5 }, (_, i) => ({ id: `q-geo-${i}`, topic: 'Geography', correct: i < 4 })),
        ...Array.from({ length: 5 }, (_, i) => ({ id: `q-sci-${i}`, topic: 'Science', correct: i < 4 })),
      ],
    }),
    makeAttempt({
      id: 'a4',
      daysAgo: 0,
      minutes: 20,
      durationMin: 16,
      items: [
        ...Array.from({ length: 5 }, (_, i) => ({ id: `q-geo-${i}`, topic: 'Geography', correct: true })),
        ...Array.from({ length: 5 }, (_, i) => ({ id: `q-sci-${i}`, topic: 'Science', correct: i < 4 })),
      ],
    }),
    {
      id: 'in-prog-1',
      test_id: 'ssc-full',
      snapshot: { name: 'SSC Full Mock' },
      started_at: new Date(NOW - 30 * 60 * 1000).toISOString(),
      submitted_at: null,
    },
  ];

  const out = computeLearningIntelligence({ attempts, bookmarksCount: 2, nowMs: NOW });
  assert.equal(out.summary.completedAttempts, 4);
  assert.equal(out.summary.unfinishedCount, 1);
  assert.equal(out.unfinishedAttempts[0].resumeUrl, '/dashboard/attempts/in-prog-1');
  assert.equal(out.weakTopics[0].name, 'Algebra');
  assert.equal(out.weakTopics[0].accuracy, 30);
  assert.ok(out.strongTopics.some((t) => t.name === 'Polity'));
  assert.equal(out.trend.direction, 'improving');
  assert.ok(out.readiness.score !== null && out.readiness.score >= 55);
  assert.equal(out.readiness.factors.length, 4);
  assert.equal(out.timeManagement.status, 'balanced');
  assert.equal(out.engagement.streakDays, 3);
  assert.ok(out.revisionQueue.length > 0);
  assert.ok(out.revisionQueue.some((item) => item.missCount === 2));
});

test('spaced-repetition intervals and topic classification edge cases', () => {
  assert.equal(classifyTopic(4, 20), 'insufficient_data');
  assert.equal(classifyTopic(5, 80), 'strong');
  assert.equal(classifyTopic(5, 60), 'steady');
  assert.equal(classifyTopic(5, 40), 'weak');
  assert.equal(nextRevisionIntervalDays(3, NOW - 10 * DAY, NOW), 1);
  assert.equal(nextRevisionIntervalDays(2, NOW - 2 * DAY, NOW), 2);
  assert.equal(nextRevisionIntervalDays(1, NOW - 4 * DAY, NOW), 7);
  assert.equal(nextRevisionIntervalDays(1, NOW - 9 * DAY, NOW), 14);
  assert.equal(computeStreakDays(new Set(['2026-12-20', '2026-12-19', '2026-12-17']), NOW), 2);
});
