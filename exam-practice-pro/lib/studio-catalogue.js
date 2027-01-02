'use strict';
// Components and challenges for the AI Architecture Studio. Plain data so that
// wording can be edited without touching the review engine or the UI.

// ms: rough teaching latency added when a request passes through. cost: relative
// units. Neither is vendor pricing or a benchmark; the UI says so.
const COMPONENTS = [
  { type: 'client', group: 'Entry', label: 'User / client', hint: 'Chat UI or app that sends the request', plain: 'Asks a question', like: 'a customer walking up with a question', ms: 0, cost: 0 },
  { type: 'auth', group: 'Entry', label: 'Identity check', hint: 'Verifies the session and who is asking', plain: 'Checks who you are', like: 'showing your ID card at the door', ms: 20, cost: 1 },
  { type: 'ratelimit', group: 'Entry', label: 'Rate limiter', hint: 'Caps requests and spend per user', plain: 'Stops overuse', like: 'a “one ticket at a time” counter', ms: 5, cost: 1 },
  { type: 'api', group: 'Entry', label: 'API service', hint: 'Backend that receives requests', plain: 'Receives the request', like: 'the front desk that takes your form', ms: 20, cost: 2 },
  { type: 'orchestrator', group: 'Orchestration', label: 'Agent orchestrator', hint: 'Plans steps and calls tools', plain: 'Decides what to do', like: 'a manager who hands out tasks', ms: 40, cost: 3 },
  { type: 'input_guard', group: 'Safety', label: 'Input guardrail', hint: 'Screens prompts and untrusted text', plain: 'Blocks bad input', like: 'the security check at an entrance', ms: 60, cost: 2 },
  { type: 'output_guard', group: 'Safety', label: 'Output guardrail', hint: 'Screens the draft reply', plain: 'Checks the reply', like: 'a proofreader reading a letter before it is sent', ms: 60, cost: 2 },
  { type: 'gateway', group: 'Model', label: 'LLM gateway', hint: 'Timeouts, retries, fallback, quotas', plain: 'Manages AI calls', like: 'a phone switchboard with a backup line', ms: 10, cost: 1,
    settings: [
      { key: 'boundedRetries', label: 'Timeouts and bounded retries' },
      { key: 'fallback', label: 'Fallback model configured' },
    ] },
  { type: 'llm', group: 'Model', label: 'LLM', hint: 'Generates answers or proposes actions', plain: 'Writes the answer', like: 'a well-read writer who can still be wrong', ms: 900, cost: 20 },
  { type: 'cache', group: 'Model', label: 'Response cache', hint: 'Reuses answers to repeated questions', plain: 'Reuses past answers', like: 'a notebook of questions already answered', ms: 10, cost: 1,
    settings: [{ key: 'scoped', label: 'Keyed by user and permissions' }] },
  { type: 'docs', group: 'Knowledge', label: 'Source documents', hint: 'Policies, wikis, manuals', plain: 'The source of truth', like: 'the company rulebook', ms: 0, cost: 0 },
  { type: 'ingest', group: 'Knowledge', label: 'Chunk + embed pipeline', hint: 'Indexes documents offline', plain: 'Prepares documents', like: 'cutting the rulebook into labelled index cards', ms: 0, cost: 2 },
  { type: 'vectordb', group: 'Knowledge', label: 'Vector store', hint: 'Finds relevant chunks', plain: 'Finds matching text', like: 'a librarian who fetches the right card', ms: 60, cost: 3,
    settings: [{ key: 'acl', label: 'Filter results by caller permissions' }] },
  { type: 'reranker', group: 'Knowledge', label: 'Reranker', hint: 'Reorders retrieved chunks', plain: 'Sorts best matches', like: 'putting the most useful cards on top', ms: 120, cost: 3 },
  { type: 'tool', group: 'Actions', label: 'Business tool', hint: 'Orders, refunds, tickets, MCP server', plain: 'Does a real action', like: 'a cashier who can actually issue a refund', ms: 200, cost: 2,
    settings: [
      { key: 'authz', label: 'Checks ownership / permission server-side' },
      { key: 'limits', label: 'Hard caps or allowlist enforced in code' },
      { key: 'idempotent', label: 'Idempotency key on writes' },
    ] },
  { type: 'queue', group: 'Actions', label: 'Queue', hint: 'Holds work for later processing', plain: 'Holds for later', like: 'taking a token and waiting your turn', ms: 10, cost: 1 },
  { type: 'human', group: 'Actions', label: 'Human review', hint: 'Person who approves or takes over', plain: 'A person decides', like: 'calling the shop supervisor', ms: 0, cost: 5 },
  { type: 'state', group: 'Data', label: 'Durable state store', hint: 'Conversations and action records', plain: 'Remembers history', like: 'the order register', ms: 15, cost: 2 },
  { type: 'policy', group: 'Delivery', label: 'Context policy filter', hint: 'Exclusions before anything reaches the model', plain: 'Hides private code', like: 'blacking out secret lines before sharing a page', ms: 15, cost: 1 },
  { type: 'ci', group: 'Delivery', label: 'Tests + security scans', hint: 'Automated checks on generated code', plain: 'Tests the code', like: 'quality control on a factory line', ms: 0, cost: 3 },
  { type: 'release', group: 'Delivery', label: 'Production release', hint: 'Where approved changes ship', plain: 'Goes live', like: 'opening the shop to customers', ms: 0, cost: 0 },
  { type: 'monitor', group: 'Operations', label: 'Traces + metrics', hint: 'Latency, errors, spend, safety', plain: 'Watches for problems', like: 'security cameras and a dashboard', ms: 0, cost: 2 },
  { type: 'evals', group: 'Operations', label: 'Evaluation suite', hint: 'Replays test cases before release', plain: 'Tests answer quality', like: 'a mock exam before the real one', ms: 0, cost: 2 },
];

// Reference designs are written as chains so they stay readable. `grid` places
// each part at [column, row] on the canvas.
function reference(grid, chains, settings) {
  const edges = [];
  for (const chain of chains) {
    for (let i = 1; i < chain.length; i++) edges.push([chain[i - 1], chain[i]]);
  }
  return { grid, edges, settings: settings || {} };
}

const CHALLENGES = [
  {
    id: 'store-support',
    title: 'Store Support Assistant',
    level: 'Advanced',
    brief: 'An online clothing store wants an assistant that answers from its return policy, tracks a signed-in shopper’s orders, refunds small amounts and hands risky cases to a person.',
    requirements: ['48,000 messages a day', 'Answers must cite current policy', 'A shopper only sees their own orders', 'Refunds are capped and never repeated'],
    palette: ['client', 'auth', 'ratelimit', 'api', 'orchestrator', 'input_guard', 'output_guard', 'gateway', 'llm', 'cache', 'docs', 'ingest', 'vectordb', 'reranker', 'tool', 'queue', 'human', 'state', 'monitor', 'evals'],
    rules: ['answerPath', 'identity', 'rateLimit', 'inputGuard', 'outputGuard', 'ragIngest', 'ragRetrieve', 'toolConnected', 'toolAuthz', 'toolLimits', 'toolIdempotent', 'handoff', 'state', 'gateway', 'resilience', 'scopedCache', 'noClientShortcut', 'monitor', 'evals'],
    reference: reference({ client: [0, 0], auth: [1, 0], ratelimit: [2, 0], api: [3, 0], evals: [4, 0], input_guard: [3, 1], output_guard: [4, 1], docs: [0, 2], ingest: [1, 2], vectordb: [2, 2], orchestrator: [3, 2], gateway: [4, 2], llm: [5, 2], queue: [2, 3], state: [3, 3], tool: [4, 3], monitor: [5, 3], human: [2, 4] }, [
      ['client', 'auth', 'ratelimit', 'api', 'input_guard', 'orchestrator', 'gateway', 'llm'],
      ['docs', 'ingest', 'vectordb'],
      ['orchestrator', 'vectordb'],
      ['orchestrator', 'tool'],
      ['orchestrator', 'output_guard'],
      ['orchestrator', 'state'],
      ['orchestrator', 'queue', 'human'],
      ['gateway', 'monitor'],
      ['evals', 'api'],
    ], { gateway: { boundedRetries: true, fallback: true }, tool: { authz: true, limits: true, idempotent: true } }),
  },
  {
    id: 'knowledge-assistant',
    title: 'Internal Knowledge Assistant',
    level: 'Intermediate',
    brief: 'A 2,000-person company wants staff to ask questions across HR, finance and engineering documents. Not everyone may read every document.',
    requirements: ['Answers grounded in company documents', 'No leaks across departments', 'Repeat questions should be cheaper', 'Quality checked before each release'],
    palette: ['client', 'auth', 'ratelimit', 'api', 'orchestrator', 'input_guard', 'output_guard', 'gateway', 'llm', 'cache', 'docs', 'ingest', 'vectordb', 'reranker', 'state', 'monitor', 'evals'],
    rules: ['answerPath', 'identity', 'inputGuard', 'outputGuard', 'ragIngest', 'ragRetrieve', 'retrievalAcl', 'rerank', 'cachePresent', 'scopedCache', 'gateway', 'resilience', 'noClientShortcut', 'monitor', 'evals'],
    reference: reference({ client: [1, 0], auth: [2, 0], api: [3, 0], evals: [4, 0], cache: [2, 1], input_guard: [3, 1], output_guard: [4, 1], docs: [0, 2], ingest: [1, 2], vectordb: [2, 2], orchestrator: [3, 2], gateway: [4, 2], llm: [5, 2], reranker: [2, 3], monitor: [4, 3] }, [
      ['client', 'auth', 'api', 'input_guard', 'orchestrator', 'gateway', 'llm'],
      ['docs', 'ingest', 'vectordb', 'reranker'],
      ['orchestrator', 'vectordb'],
      ['orchestrator', 'cache'],
      ['orchestrator', 'output_guard'],
      ['gateway', 'monitor'],
      ['evals', 'api'],
    ], { gateway: { boundedRetries: true, fallback: true }, vectordb: { acl: true }, cache: { scoped: true } }),
  },
  {
    id: 'governed-coding',
    title: 'Governed AI Coding Workflow',
    level: 'Intermediate',
    brief: 'A platform team is piloting agent-assisted coding across 12 repositories. Restricted code must stay out of prompts and nothing ships without checks. The user here is the developer’s IDE.',
    requirements: ['Excluded content never reaches the model', 'Only reviewed tools, least privilege', 'Tests, scans and a human before release', 'Measured rollout'],
    palette: ['client', 'auth', 'policy', 'orchestrator', 'gateway', 'llm', 'tool', 'ci', 'human', 'release', 'monitor', 'evals'],
    rules: ['codePath', 'contextPolicy', 'toolConnected', 'toolAuthz', 'toolLimits', 'testsGate', 'humanGate', 'noClientShortcut', 'monitor', 'evals'],
    reference: reference({ evals: [1, 0], tool: [2, 0], monitor: [3, 0], client: [0, 1], policy: [1, 1], orchestrator: [2, 1], gateway: [3, 1], llm: [4, 1], release: [2, 2], human: [3, 2], ci: [4, 2] }, [
      ['client', 'policy', 'orchestrator', 'gateway', 'llm', 'ci', 'human', 'release'],
      ['orchestrator', 'tool'],
      ['gateway', 'monitor'],
      ['evals', 'orchestrator'],
    ], { tool: { authz: true, limits: true } }),
  },
  {
    id: 'sandbox',
    title: 'Free design (sandbox)',
    level: 'Any',
    brief: 'Design your own AI system. The review applies general production checks to whatever you build.',
    requirements: ['A user can reach a model', 'Untrusted input is screened', 'Behaviour is observable and tested'],
    palette: COMPONENTS.map((c) => c.type),
    rules: ['answerPath', 'identity', 'inputGuard', 'outputGuard', 'gateway', 'resilience', 'noClientShortcut', 'monitor', 'evals'],
    reference: null,
  },
];

module.exports = { COMPONENTS, CHALLENGES };
