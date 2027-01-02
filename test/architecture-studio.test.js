'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const studio = require('../exam-practice-pro/lib/studio-engine');

const build = (types, pairs, settings = {}, challengeId = 'store-support') => ({
  version: 1,
  challengeId,
  nodes: types.map((type, i) => ({ id: type, type, x: i * 10, y: 0, settings: settings[type] || {} })),
  edges: pairs.map(([from, to]) => ({ from, to })),
});
const check = (design, id) => studio.review(design).checks.find((c) => c.id === id);

test('every challenge reference design scores 100 and passes its own import validation', () => {
  for (const challenge of studio.CHALLENGES.filter((c) => c.reference)) {
    const design = studio.referenceDesign(challenge.id);
    const result = studio.review(design);
    assert.deepEqual(result.checks.filter((c) => !c.passed).map((c) => c.id), [], challenge.id);
    assert.equal(result.score, 100);
    assert.equal(result.verdict, 'ready');
    assert.deepEqual(studio.parseDesign(JSON.stringify(design)), design);
    for (const node of design.nodes) assert(challenge.palette.includes(node.type), `${challenge.id}: ${node.type}`);
    for (const [i, a] of design.nodes.entries()) {
      for (const b of design.nodes.slice(i + 1)) {
        assert(Math.abs(a.x - b.x) >= studio.CANVAS.nodeWidth || Math.abs(a.y - b.y) >= studio.CANVAS.nodeHeight, `${challenge.id}: ${a.type} overlaps ${b.type}`);
      }
    }
  }
});

test('an empty canvas earns nothing', () => {
  for (const challenge of studio.CHALLENGES) {
    const result = studio.review(studio.emptyDesign(challenge.id));
    assert.equal(result.score, 0, challenge.id);
    assert.equal(result.verdict, 'empty');
  }
});

test('a bypass around a control fails it even when the control is connected', () => {
  const pairs = [['client', 'auth'], ['auth', 'input_guard'], ['input_guard', 'llm']];
  const design = build(['client', 'auth', 'input_guard', 'llm'], pairs);
  assert.equal(check(design, 'identity').passed, true);
  assert.equal(check(design, 'inputGuard').passed, true);
  design.edges.push({ from: 'client', to: 'llm' });
  assert.equal(check(design, 'identity').passed, false);
  assert.equal(check(design, 'inputGuard').passed, false);
  assert.equal(check(design, 'noClientShortcut').passed, false);
  assert.equal(studio.review(design).verdict, 'blocked');
});

test('a tool behind no identity check fails identity even when the model path is gated', () => {
  const design = build(['client', 'auth', 'llm', 'api', 'tool'],
    [['client', 'auth'], ['auth', 'llm'], ['client', 'api'], ['api', 'tool']]);
  assert.equal(check(design, 'identity').passed, false);
});

test('every instance of a tool needs its settings', () => {
  const design = build(['client', 'tool'], [['client', 'tool']], { tool: { authz: true } });
  assert.equal(check(design, 'toolAuthz').passed, true);
  design.nodes.push({ id: 'tool-2', type: 'tool', x: 0, y: 100, settings: {} });
  assert.equal(check(design, 'toolAuthz').passed, false);
});

test('tests and approval must come after the model, not before it', () => {
  const design = build(['client', 'ci', 'llm', 'human', 'release'],
    [['client', 'ci'], ['ci', 'llm'], ['llm', 'human'], ['human', 'release']], {}, 'governed-coding');
  assert.equal(check(design, 'testsGate').passed, false);
  assert.equal(check(design, 'humanGate').passed, true);
});

test('stored data needs identity, and unconnected parts earn no setting points', () => {
  const design = build(['client', 'auth', 'llm', 'api', 'state'],
    [['client', 'auth'], ['auth', 'llm'], ['client', 'api'], ['api', 'state']]);
  assert.equal(check(design, 'identity').passed, false);
  assert.equal(check(build(['gateway'], [], { gateway: { boundedRetries: true, fallback: true } }), 'resilience').passed, false);
});

test('losing a supporting part is reported as degraded, not healthy', () => {
  const full = studio.referenceDesign('store-support');
  for (const id of ['vectordb', 'output_guard', 'state', 'tool']) assert.equal(studio.simulateFailure(full, id).level, 'degraded', id);
  assert.equal(studio.simulateFailure(full, 'docs').level, 'ok');
});

test('the beginner guide walks from an empty board to a finished design', () => {
  const empty = studio.nextStep(studio.emptyDesign('store-support'));
  assert.equal(empty.check.id, 'answerPath');
  assert.deepEqual(empty.missing, ['client', 'llm']);
  const joined = studio.nextStep(build(['client', 'llm'], [['client', 'llm']]));
  assert.equal(joined.check.id, 'identity');
  assert.deepEqual(joined.missing, ['auth']);
  const done = studio.nextStep(studio.referenceDesign('store-support'));
  assert.equal(done.check, null);
  assert.equal(done.done, done.total);
});

test('every component has beginner wording that fits on its card', () => {
  for (const c of studio.COMPONENTS) {
    assert(c.plain && c.plain.length <= 22, c.type);
    assert(c.like, c.type);
  }
});

test('trace follows arrows from the client and terminates on cycles', () => {
  const design = build(['client', 'api', 'llm', 'docs'], [['client', 'api'], ['api', 'llm'], ['llm', 'api']]);
  assert.deepEqual(studio.trace(design).map((hop) => hop.id), ['client', 'api', 'llm']);
});

test('trace retrieves evidence before calling the model, whatever order arrows were drawn', () => {
  const design = build(['client', 'orchestrator', 'gateway', 'llm', 'vectordb', 'reranker'],
    [['client', 'orchestrator'], ['orchestrator', 'gateway'], ['gateway', 'llm'], ['orchestrator', 'vectordb'], ['vectordb', 'reranker']]);
  assert.deepEqual(studio.trace(design).map((hop) => hop.id), ['client', 'orchestrator', 'vectordb', 'reranker', 'gateway', 'llm']);
});

test('failure drill distinguishes outage, fallback and human handoff', () => {
  const plain = build(['client', 'api', 'llm'], [['client', 'api'], ['api', 'llm']]);
  assert.equal(studio.simulateFailure(plain, 'api').level, 'outage');
  const full = studio.referenceDesign('store-support');
  assert.equal(studio.simulateFailure(full, 'llm').level, 'ok');
  assert.equal(studio.simulateFailure(full, 'gateway').level, 'degraded');
  assert.equal(studio.simulateFailure(full, 'api').level, 'outage');
  assert.equal(studio.simulateFailure(full, 'missing'), null);
});

test('imports reject unknown, dangling and oversized input and strip extra fields', () => {
  const good = build(['client', 'llm'], [['client', 'llm'], ['client', 'llm']]);
  good.nodes[0].settings = { injected: true };
  good.nodes[0].x = 99999;
  const parsed = studio.parseDesign(good);
  assert.equal(parsed.edges.length, 1);
  assert.deepEqual(parsed.nodes[0].settings, {});
  assert.equal(parsed.nodes[0].x, studio.CANVAS.width - studio.CANVAS.nodeWidth);
  for (const type of ['nope', '__proto__', 'constructor']) {
    assert.equal(studio.parseDesign({ ...good, nodes: [{ id: 'a', type, x: 0, y: 0 }], edges: [] }), null, type);
  }
  assert.equal(studio.parseDesign({ ...good, edges: [{ from: 'client', to: 'ghost' }] }), null);
  assert.equal(studio.parseDesign({ ...good, nodes: Array.from({ length: studio.MAX_NODES + 1 }, (_, i) => ({ id: 'n' + i, type: 'llm', x: 0, y: 0 })), edges: [] }), null);
  assert.equal(studio.parseDesign('not json'), null);
  assert.equal(studio.parseDesign(null), null);
});

test('mermaid export names nodes safely', () => {
  const text = studio.toMermaid(build(['client', 'llm'], [['client', 'llm']]));
  assert.equal(text, 'flowchart LR\n  n0["User / client"]\n  n1["LLM"]\n  n0 --> n1');
});
