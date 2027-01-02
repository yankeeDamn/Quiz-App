'use strict';
// Rule-based architecture review. An arrow A -> B means "A calls or sends data
// to B"; replies travel back along the same arrow, so they are not drawn.
// CommonJS, like api-origin.js, so the root Node test suite can load it directly.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { COMPONENTS, CHALLENGES } = require('./studio-catalogue');

const BY_TYPE = Object.fromEntries(COMPONENTS.map((c) => [c.type, c]));
const MAX_NODES = 40;
const MAX_EDGES = 120;
const CANVAS = { width: 1200, height: 760, nodeWidth: 168, nodeHeight: 76 };

const challengeById = (id) => CHALLENGES.find((c) => c.id === id) || CHALLENGES[0];
const emptyDesign = (challengeId) => ({ version: 1, challengeId, nodes: [], edges: [] });

// ── Graph helpers ────────────────────────────────────────
function graph(design) {
  const byId = new Map(design.nodes.map((n) => [n.id, n]));
  const out = new Map(design.nodes.map((n) => [n.id, []]));
  for (const e of design.edges) if (out.has(e.from) && byId.has(e.to)) out.get(e.from).push(e.to);
  const of = (type) => design.nodes.filter((n) => n.type === type);

  // Breadth-first walk from every node of fromType. `blocked` removes nodes.
  function walk(fromType, blocked = () => false) {
    const seen = new Set();
    const order = [];
    const queue = of(fromType).filter((n) => !blocked(n)).map((n) => n.id);
    queue.forEach((id) => seen.add(id));
    while (queue.length) {
      const id = queue.shift();
      order.push(id);
      for (const next of out.get(id)) {
        if (seen.has(next) || blocked(byId.get(next))) continue;
        seen.add(next);
        queue.push(next);
      }
    }
    return order;
  }

  const reaches = (from, to, blocked) => walk(from, blocked).some((id) => byId.get(id).type === to);
  const edge = (from, to) =>
    design.edges.some((e) => byId.get(e.from)?.type === from && byId.get(e.to)?.type === to);
  const linked = (a, b) => edge(a, b) || edge(b, a);
  // True only if `to` is reachable AND every route to it passes through `gate`.
  const gated = (from, to, gate) => reaches(from, to) && !reaches(from, to, (n) => n.type === gate);
  // A setting only counts on a part the request can reach, and on every copy.
  const live = new Set(walk('client'));
  const setting = (type, key) => of(type).some((n) => live.has(n.id)) && of(type).every((n) => n.settings?.[key] === true);

  return { byId, of, walk, reaches, edge, linked, gated, setting, has: (t) => of(t).length > 0 };
}

// ── Rules ────────────────────────────────────────────────
// `critical` rules block the "ready" verdict regardless of score.
const RULES = {
  answerPath: { area: 'Reliability', weight: 3, critical: true, needs: ['client', 'llm'],
    title: 'A request can travel from the user to the model',
    why: 'Without a connected request path the design cannot answer anything.',
    fix: 'Add a User and an LLM, then connect them through your services with arrows.',
    pass: (g) => g.reaches('client', 'llm') },
  codePath: { area: 'Reliability', weight: 3, critical: true, needs: ['client', 'llm', 'release'],
    title: 'A change can travel from the IDE to production',
    why: 'The workflow has to show how generated code actually ships.',
    fix: 'Connect User → … → LLM → … → Production release.',
    pass: (g) => g.reaches('client', 'llm') && g.reaches('llm', 'release') },
  identity: { area: 'Security', weight: 3, critical: true, needs: ['auth'],
    title: 'Identity is verified before the model or data is reached',
    why: 'Anything reachable without an identity check is reachable by anyone.',
    fix: 'Put an Identity check on every route from the User to the model, vector store, cache, state store and tools.',
    pass: (g) => g.gated('client', 'llm', 'auth') &&
      ['vectordb', 'tool', 'state', 'cache'].every((t) => !g.reaches('client', t, (n) => n.type === 'auth')) },
  rateLimit: { area: 'Cost', weight: 1, needs: ['ratelimit'],
    title: 'Traffic is rate limited before it costs money',
    why: 'One script can otherwise exhaust quotas and budget.',
    fix: 'Place a Rate limiter on the path between the User and the model.',
    pass: (g) => g.gated('client', 'llm', 'ratelimit') },
  inputGuard: { area: 'Security', weight: 2, critical: true, needs: ['input_guard'],
    title: 'User input is screened before it reaches the model',
    why: 'Prompt injection arrives as ordinary text.',
    fix: 'Route every path from the User to the model through an Input guardrail.',
    pass: (g) => g.gated('client', 'llm', 'input_guard') },
  outputGuard: { area: 'Security', weight: 2, needs: ['output_guard'],
    title: 'Draft replies are screened',
    why: 'Models can echo private data or unsafe content.',
    fix: 'Connect the orchestrator, gateway or LLM to an Output guardrail.',
    pass: (g) => ['orchestrator', 'gateway', 'llm', 'api'].some((t) => g.edge(t, 'output_guard')) },
  ragIngest: { area: 'Quality', weight: 2, needs: ['docs', 'ingest', 'vectordb'],
    title: 'Documents are indexed into the vector store',
    why: 'Retrieval only works if current documents are chunked and embedded.',
    fix: 'Connect Source documents → Chunk + embed pipeline → Vector store.',
    pass: (g) => g.edge('docs', 'ingest') && g.edge('ingest', 'vectordb') },
  ragRetrieve: { area: 'Quality', weight: 3, critical: true, needs: ['vectordb'],
    title: 'Answers retrieve evidence at request time',
    why: 'Without retrieval the model answers from memory and can invent policy.',
    fix: 'Let the orchestrator or API call the Vector store on the request path.',
    pass: (g) => g.reaches('client', 'vectordb') },
  retrievalAcl: { area: 'Security', weight: 3, critical: true, needs: ['vectordb'],
    title: 'Retrieval respects the caller’s permissions',
    why: 'A shared index returns restricted text to anyone unless results are filtered.',
    fix: 'Select the Vector store and turn on permission filtering.',
    pass: (g) => g.setting('vectordb', 'acl') },
  rerank: { area: 'Quality', weight: 1, needs: ['reranker'],
    title: 'Retrieved chunks are reranked',
    why: 'A second pass usually improves which evidence reaches the model.',
    fix: 'Add a Reranker and connect it to the Vector store or orchestrator.',
    pass: (g) => g.linked('vectordb', 'reranker') || g.linked('orchestrator', 'reranker') },
  cachePresent: { area: 'Cost', weight: 1, needs: ['cache'],
    title: 'Repeat questions can be served from a cache',
    why: 'Caching cuts cost and latency for common questions.',
    fix: 'Add a Response cache on the request path.',
    pass: (g) => g.reaches('client', 'cache') },
  scopedCache: { area: 'Security', weight: 2, critical: true, needs: ['cache'], appliesTo: (g) => g.has('cache'),
    title: 'Cached answers are scoped to the caller',
    why: 'An unscoped cache can hand one person another person’s answer.',
    fix: 'Select the cache and key it by user and permissions.',
    pass: (g) => g.setting('cache', 'scoped') },
  toolConnected: { area: 'Reliability', weight: 2, needs: ['tool'],
    title: 'The agent can call its tool',
    why: 'Orders, refunds and repository actions need a real, narrow tool.',
    fix: 'Connect the orchestrator to a Business tool.',
    pass: (g) => g.reaches('client', 'tool') },
  toolAuthz: { area: 'Security', weight: 3, critical: true, needs: ['tool'],
    title: 'Tools check permission themselves',
    why: 'The model may propose an action; it must never grant itself access.',
    fix: 'Select each tool and turn on server-side permission checks.',
    pass: (g) => g.setting('tool', 'authz') },
  toolLimits: { area: 'Security', weight: 2, needs: ['tool'],
    title: 'Tool limits are enforced in code',
    why: 'Caps and allowlists in a prompt can be talked around.',
    fix: 'Select each tool and turn on hard caps or allowlists.',
    pass: (g) => g.setting('tool', 'limits') },
  toolIdempotent: { area: 'Reliability', weight: 2, critical: true, needs: ['tool'],
    title: 'Retried writes do not repeat the action',
    why: 'A timed-out refund that is retried can pay twice.',
    fix: 'Select the tool and turn on idempotency keys.',
    pass: (g) => g.setting('tool', 'idempotent') },
  handoff: { area: 'Reliability', weight: 2, needs: ['human'],
    title: 'Risky cases can reach a person',
    why: 'Some requests should not be decided by a model.',
    fix: 'Connect the orchestrator to Human review, directly or through a Queue.',
    pass: (g) => g.reaches('client', 'human') },
  state: { area: 'Reliability', weight: 2, needs: ['state'],
    title: 'Conversations and actions are stored durably',
    why: 'In-memory state is lost on restart, along with what was already done.',
    fix: 'Connect the orchestrator or API to a Durable state store.',
    pass: (g) => g.reaches('client', 'state') },
  gateway: { area: 'Reliability', weight: 2, needs: ['gateway'],
    title: 'Model calls go through a gateway',
    why: 'One place for timeouts, retries, quotas and spend tracking.',
    fix: 'Place an LLM gateway in front of every LLM.',
    pass: (g) => g.gated('client', 'llm', 'gateway') },
  resilience: { area: 'Reliability', weight: 2, needs: ['gateway'],
    title: 'The gateway survives a slow or failing model',
    why: 'Unbounded retries create retry storms; no fallback means an outage.',
    fix: 'Select the gateway and turn on bounded retries and a fallback model.',
    pass: (g) => g.setting('gateway', 'boundedRetries') && g.setting('gateway', 'fallback') },
  contextPolicy: { area: 'Security', weight: 3, critical: true, needs: ['policy'],
    title: 'Context is filtered before it reaches the model',
    why: 'Exclusions only help if nothing can go around them.',
    fix: 'Route every path from the IDE to the model through the Context policy filter.',
    pass: (g) => g.gated('client', 'llm', 'policy') },
  testsGate: { area: 'Quality', weight: 3, critical: true, needs: ['ci'],
    title: 'Every release passes tests and security scans',
    why: 'Generated code is untrusted until checked.',
    fix: 'Make Tests + security scans sit on every route from the LLM to Production release.',
    pass: (g) => g.gated('client', 'release', 'ci') && g.gated('llm', 'release', 'ci') },
  humanGate: { area: 'Security', weight: 3, critical: true, needs: ['human'],
    title: 'Every release has human approval',
    why: 'An agent reporting success is not evidence of correctness.',
    fix: 'Make Human review sit on every route from the LLM to Production release.',
    pass: (g) => g.gated('client', 'release', 'human') && g.gated('llm', 'release', 'human') },
  noClientShortcut: { area: 'Security', weight: 2, critical: true, needs: [],
    title: 'The client never calls the model or data stores directly',
    why: 'Keys and permissions cannot be protected in the browser or IDE.',
    fix: 'Remove arrows that go straight from the User to a model, vector store, cache, state store or tool.',
    appliesTo: (g) => g.has('client') && g.walk('client').length > 1,
    pass: (g) => ['llm', 'gateway', 'vectordb', 'cache', 'state', 'tool'].every((t) => !g.edge('client', t)) },
  monitor: { area: 'Quality', weight: 2, needs: ['monitor'],
    title: 'Requests are traced and measured',
    why: 'Healthy servers do not guarantee good answers.',
    fix: 'Send traces from the orchestrator or API to Traces + metrics.',
    pass: (g) => ['api', 'orchestrator', 'gateway', 'llm'].some((t) => g.linked(t, 'monitor')) },
  evals: { area: 'Quality', weight: 2, needs: ['evals'],
    title: 'Changes are evaluated before release',
    why: 'Prompt and model changes can silently lower quality.',
    fix: 'Add an Evaluation suite and connect it to the system it tests.',
    pass: (g) => ['api', 'orchestrator', 'gateway', 'llm', 'ci'].some((t) => g.linked('evals', t)) },
};

// A rule with no `appliesTo` is always scored, so an empty canvas scores zero.
function review(design, challengeId = design.challengeId) {
  const challenge = challengeById(challengeId);
  const g = graph(design);
  const checks = challenge.rules
    .filter((id) => !RULES[id].appliesTo || RULES[id].appliesTo(g))
    .map((id) => {
      const { area, weight, title, why, fix, critical, pass } = RULES[id];
      return { id, area, weight, title, why, fix, critical: Boolean(critical), passed: Boolean(pass(g)) };
    });
  const total = checks.reduce((sum, c) => sum + c.weight, 0);
  const earned = checks.reduce((sum, c) => sum + (c.passed ? c.weight : 0), 0);
  const score = total ? Math.round((earned / total) * 100) : 0;
  const blockers = checks.filter((c) => c.critical && !c.passed).length;
  const verdict = !design.nodes.length ? 'empty'
    : blockers ? 'blocked'
    : score === 100 ? 'ready' : 'improve';
  return { checks, score, blockers, verdict };
}

// ── Beginner guide ───────────────────────────────────────
// The first unmet goal, in the order the challenge lists them, which is also a
// sensible order to build in. `missing` are parts not yet on the board.
function nextStep(design) {
  const { checks } = review(design);
  const order = challengeById(design.challengeId).rules;
  const check = order.map((id) => checks.find((c) => c.id === id)).find((c) => c && !c.passed);
  const done = checks.filter((c) => c.passed).length;
  if (!check) return { check: null, missing: [], present: [], done, total: checks.length };
  const needs = RULES[check.id].needs;
  return {
    check,
    missing: needs.filter((type) => !design.nodes.some((n) => n.type === type)),
    present: design.nodes.filter((n) => needs.includes(n.type)).map((n) => n.id),
    done,
    total: checks.length,
  };
}

// ── Request trace ────────────────────────────────────────
const EVENTS = {
  client: 'Someone asks a question.',
  auth: 'We check who is asking.',
  ratelimit: 'We make sure nobody is sending too many requests.',
  api: 'The front desk receives the request.',
  orchestrator: 'The coordinator decides which steps are needed.',
  input_guard: 'The message is checked for tricks or harmful content.',
  output_guard: 'The draft reply is checked before anyone sees it.',
  gateway: 'The call to the AI is sent, with a time limit and a backup.',
  llm: 'The AI model writes an answer or suggests an action.',
  cache: 'We look for an answer that was given before.',
  vectordb: 'We look up the text that best matches the question.',
  reranker: 'The most useful matches move to the top.',
  tool: 'A real action runs, after its own permission checks.',
  queue: 'The case waits in line.',
  human: 'A person checks it or takes over.',
  state: 'What happened is written down.',
  policy: 'Private content is removed first.',
  ci: 'Tests and security scans run on the code.',
  release: 'The approved change goes live.',
  monitor: 'Speed, errors and cost are recorded.',
};

// When one part calls several, show them in the order a request usually needs
// them: evidence before the model, actions and records after it.
const CALL_ORDER = ['auth', 'ratelimit', 'api', 'input_guard', 'policy', 'orchestrator', 'cache', 'vectordb', 'reranker',
  'gateway', 'llm', 'tool', 'ci', 'output_guard', 'queue', 'human', 'release', 'state', 'monitor'];
const rank = (type) => (CALL_ORDER.includes(type) ? CALL_ORDER.indexOf(type) : CALL_ORDER.length);

function traceOrder(g, design) {
  const seen = new Set();
  const visit = (id) => {
    if (seen.has(id)) return;
    seen.add(id);
    design.edges.filter((e) => e.from === id && g.byId.has(e.to))
      .map((e) => e.to)
      .sort((a, b) => rank(g.byId.get(a).type) - rank(g.byId.get(b).type))
      .forEach(visit);
  };
  g.of('client').forEach((n) => visit(n.id));
  return [...seen];
}

function trace(design) {
  const g = graph(design);
  return traceOrder(g, design).map((id) => {
    const node = g.byId.get(id);
    return { id, label: BY_TYPE[node.type].label, event: EVENTS[node.type] || 'The request passes through.' };
  });
}

// ── Failure drill ────────────────────────────────────────
// Losing these leaves the model callable, but the system is not healthy.
const SIDE_EFFECTS = {
  vectordb: 'answers lose their evidence, so it should say it cannot answer or hand off',
  reranker: 'weaker evidence may reach the model',
  output_guard: 'replies are unscreened, so hold them or hand off',
  tool: 'actions such as order lookups or refunds stop working',
  state: 'conversations and action records cannot be saved, so writes should pause',
  queue: 'cases waiting for follow-up cannot be parked',
  human: 'risky cases have nowhere to go',
  monitor: 'requests continue, but you are blind to errors and spend',
};
function simulateFailure(design, nodeId) {
  const node = design.nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  const g = graph(design);
  const label = BY_TYPE[node.type].label;
  const without = (n) => n.id === nodeId;
  if (!g.walk('client').includes(nodeId)) {
    return { level: 'ok', message: `${label} fails: no request goes through it, so live traffic is unaffected.` };
  }
  if (!g.reaches('client', 'llm')) {
    return { level: 'outage', message: 'There is no working path to a model yet, so connect one before testing failures.' };
  }
  if (node.type === 'llm' && g.setting('gateway', 'fallback') && g.gated('client', 'llm', 'gateway')) {
    return { level: 'ok', message: `${label} fails: the gateway switches to its fallback model.` };
  }
  if (g.reaches('client', 'llm', without)) {
    if (SIDE_EFFECTS[node.type]) return { level: 'degraded', message: `${label} fails: ${SIDE_EFFECTS[node.type]}.` };
    const lost = g.walk('client').length - g.walk('client', without).length - 1;
    return lost > 0
      ? { level: 'degraded', message: `${label} fails: answers still flow, but ${lost} downstream component(s) become unreachable.` }
      : { level: 'ok', message: `${label} fails: requests can still reach a model.` };
  }
  if (g.reaches('client', 'human', without)) {
    return { level: 'degraded', message: `${label} fails: no model answers, but requests can still reach a person.` };
  }
  return { level: 'outage', message: `${label} fails: no request can be answered. It is a single point of failure.` };
}

// ── Latency and cost (teaching estimates) ────────────────
function estimate(design) {
  const g = graph(design);
  const path = g.walk('client').map((id) => BY_TYPE[g.byId.get(id).type]);
  return {
    latencyMs: path.reduce((sum, c) => sum + c.ms, 0),
    costUnits: design.nodes.reduce((sum, n) => sum + BY_TYPE[n.type].cost, 0),
  };
}

// ── Editing, reference designs and import/export ─────────
function freeSlot(nodes) {
  const stepX = CANVAS.nodeWidth + 28;
  const stepY = CANVAS.nodeHeight + 40;
  for (let y = 24; y <= CANVAS.height - CANVAS.nodeHeight; y += stepY) {
    for (let x = 24; x <= CANVAS.width - CANVAS.nodeWidth; x += stepX) {
      if (!nodes.some((n) => Math.abs(n.x - x) < CANVAS.nodeWidth && Math.abs(n.y - y) < CANVAS.nodeHeight)) return { x, y };
    }
  }
  return { x: 24, y: 24 };
}

const clamp = (value, max) => Math.min(Math.max(Math.round(value), 0), max);
const clampPosition = (x, y) => ({
  x: clamp(x, CANVAS.width - CANVAS.nodeWidth),
  y: clamp(y, CANVAS.height - CANVAS.nodeHeight),
});

function referenceDesign(challengeId) {
  const challenge = challengeById(challengeId);
  if (!challenge.reference) return null;
  const { grid, edges, settings } = challenge.reference;
  const nodes = Object.entries(grid).map(([type, [column, row]]) => ({
    id: type, type, ...clampPosition(16 + column * 200, 24 + row * 112), settings: { ...(settings[type] || {}) },
  }));
  return { version: 1, challengeId: challenge.id, nodes, edges: edges.map(([from, to]) => ({ from, to })) };
}

// Imported and stored JSON is untrusted: keep only known types and fields.
function parseDesign(input, challengeId) {
  let data = input;
  if (typeof input === 'string') {
    try { data = JSON.parse(input); } catch { return null; }
  }
  if (!data || data.version !== 1 || !Array.isArray(data.nodes) || !Array.isArray(data.edges)) return null;
  if (data.nodes.length > MAX_NODES || data.edges.length > MAX_EDGES) return null;
  const ids = new Set();
  const nodes = [];
  for (const n of data.nodes) {
    if (!n || typeof n.id !== 'string' || ids.has(n.id) || !Object.hasOwn(BY_TYPE, n.type)) return null;
    if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) return null;
    ids.add(n.id);
    const settings = {};
    for (const { key } of BY_TYPE[n.type].settings || []) if (n.settings?.[key] === true) settings[key] = true;
    nodes.push({ id: n.id, type: n.type, ...clampPosition(n.x, n.y), settings });
  }
  const seen = new Set();
  const edges = [];
  for (const e of data.edges) {
    if (!e || !ids.has(e.from) || !ids.has(e.to) || e.from === e.to) return null;
    const key = JSON.stringify([e.from, e.to]);
    if (!seen.has(key)) edges.push({ from: e.from, to: e.to });
    seen.add(key);
  }
  return { version: 1, challengeId: challengeById(challengeId || data.challengeId).id, nodes, edges };
}

function toMermaid(design) {
  const name = new Map(design.nodes.map((n, i) => [n.id, 'n' + i]));
  return [
    'flowchart LR',
    ...design.nodes.map((n) => `  ${name.get(n.id)}["${BY_TYPE[n.type].label}"]`),
    ...design.edges.map((e) => `  ${name.get(e.from)} --> ${name.get(e.to)}`),
  ].join('\n');
}

module.exports = {
  COMPONENTS, CHALLENGES, CANVAS, MAX_NODES, BY_TYPE,
  challengeById, emptyDesign, review, nextStep, trace, simulateFailure, estimate,
  freeSlot, clampPosition, referenceDesign, parseDesign, toMermaid,
};
