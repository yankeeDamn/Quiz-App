export type Settings = Record<string, boolean>;
export type StudioNode = { id: string; type: string; x: number; y: number; settings: Settings };
export type StudioEdge = { from: string; to: string };
export type Design = { version: 1; challengeId: string; nodes: StudioNode[]; edges: StudioEdge[] };
export type Component = {
  type: string; group: string; label: string; hint: string; plain: string; like: string; ms: number; cost: number;
  settings?: { key: string; label: string }[];
};
export type Challenge = {
  id: string; title: string; level: string; brief: string;
  requirements: string[]; palette: string[]; rules: string[]; reference: unknown;
};
export type Check = {
  id: string; area: 'Security' | 'Reliability' | 'Quality' | 'Cost'; weight: number;
  critical: boolean; title: string; why: string; fix: string; passed: boolean;
};
export type Review = { checks: Check[]; score: number; blockers: number; verdict: 'empty' | 'blocked' | 'improve' | 'ready' };
export type NextStep = { check: Check | null; missing: string[]; present: string[]; done: number; total: number };
export type Hop = { id: string; label: string; event: string };
export type Failure = { level: 'ok' | 'degraded' | 'outage'; message: string };

export const COMPONENTS: Component[];
export const CHALLENGES: Challenge[];
export const CANVAS: { width: number; height: number; nodeWidth: number; nodeHeight: number };
export const MAX_NODES: number;
export const BY_TYPE: Record<string, Component>;
export function challengeById(id: string): Challenge;
export function emptyDesign(challengeId: string): Design;
export function review(design: Design, challengeId?: string): Review;
export function nextStep(design: Design): NextStep;
export function trace(design: Design): Hop[];
export function simulateFailure(design: Design, nodeId: string): Failure | null;
export function estimate(design: Design): { latencyMs: number; costUnits: number };
export function freeSlot(nodes: StudioNode[]): { x: number; y: number };
export function clampPosition(x: number, y: number): { x: number; y: number };
export function referenceDesign(challengeId: string): Design | null;
export function parseDesign(input: unknown, challengeId?: string): Design | null;
export function toMermaid(design: Design): string;
