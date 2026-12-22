// The data of the UI and the pure logic of the timeline: the span tree and the
// time scale (`add-review-trace-server` design, Decision 7). No DOM here, so
// `node:test` can test it.

export interface TextRef {
  $text: number;
  length: number;
}

export type AttrValue = string | number | boolean | null | AttrValue[] | TextRef;
export type Attrs = Record<string, AttrValue>;

export interface Run {
  traceId: string;
  state: 'running' | 'done' | 'error' | string;
  projectId: string | null;
  mrIid: string | null;
  headSha: string | null;
  model: string | null;
  toolVersion: string | null;
  startedAt: number | null;
  endedAt: number | null;
  durationMs: number | null;
  findings: number | null;
  inputTokens: number;
  outputTokens: number;
  costTotal: number;
  lastSeenAt: number;
}

export interface SpanEvent {
  name: string;
  timeNs: string;
  attrs: Attrs;
}

export interface Span {
  spanId: string;
  parentId: string | null;
  name: string;
  startNs: string;
  endNs: string;
  status: 'ok' | 'error' | 'unset' | string;
  statusMessage: string | null;
  attrs: Attrs;
  events: SpanEvent[];
}

export interface TreeNode {
  span: Span;
  depth: number;
  children: TreeNode[];
}

export function isTextRef(value: unknown): value is TextRef {
  return typeof value === 'object' && value !== null && typeof (value as TextRef).$text === 'number';
}

/** Nanoseconds as a decimal string to milliseconds, with the fraction kept. */
export function nsToMs(ns: string): number {
  const value = BigInt(ns);
  return Number(value / 1_000_000n) + Number(value % 1_000_000n) / 1_000_000;
}

/** The spans as a tree, children in start order. A span whose parent has not
 * arrived is a top-level node, so a run in progress still shows all its spans. */
export function buildTree(spans: readonly Span[]): TreeNode[] {
  const byId = new Map<string, TreeNode>();
  for (const span of spans) byId.set(span.spanId, { span, depth: 0, children: [] });
  const roots: TreeNode[] = [];
  for (const node of byId.values()) {
    const parent = node.span.parentId === null ? undefined : byId.get(node.span.parentId);
    if (parent === undefined) roots.push(node);
    else parent.children.push(node);
  }
  const byStart = (a: TreeNode, b: TreeNode) => nsToMs(a.span.startNs) - nsToMs(b.span.startNs);
  const setDepth = (nodes: TreeNode[], depth: number) => {
    nodes.sort(byStart);
    for (const node of nodes) {
      node.depth = depth;
      setDepth(node.children, depth + 1);
    }
  };
  setDepth(roots, 0);
  return roots;
}

/** The time scale of a run: the root span when it exists, else the first start
 * and the last end of all spans. */
export function timeScale(spans: readonly Span[]): { startMs: number; endMs: number } {
  const root = spans.find((span) => span.parentId === null && span.name === 'picr.review');
  if (root !== undefined) return { startMs: nsToMs(root.startNs), endMs: nsToMs(root.endNs) };
  if (spans.length === 0) return { startMs: 0, endMs: 1 };
  return {
    startMs: Math.min(...spans.map((span) => nsToMs(span.startNs))),
    endMs: Math.max(...spans.map((span) => nsToMs(span.endNs))),
  };
}

/** Where a span's bar starts and how wide it is, as percentages of the scale.
 * A bar is at least 0.3% wide, so a short span stays visible. */
export function barPosition(span: Span, scale: { startMs: number; endMs: number }): { left: number; width: number } {
  const total = Math.max(scale.endMs - scale.startMs, 1);
  const left = ((nsToMs(span.startNs) - scale.startMs) / total) * 100;
  const width = ((nsToMs(span.endNs) - nsToMs(span.startNs)) / total) * 100;
  const clampedLeft = Math.min(Math.max(left, 0), 99.7);
  return { left: clampedLeft, width: Math.min(Math.max(width, 0.3), 100 - clampedLeft) };
}

/** The visible rows of the tree: a node's children show only when it is expanded. */
export function visibleRows(roots: readonly TreeNode[], expanded: ReadonlySet<string>): TreeNode[] {
  const rows: TreeNode[] = [];
  const walk = (nodes: readonly TreeNode[]) => {
    for (const node of nodes) {
      rows.push(node);
      if (expanded.has(node.span.spanId)) walk(node.children);
    }
  };
  walk(roots);
  return rows;
}

/** The spans that start expanded: the root and the steps, by name, so a run
 * whose root has not arrived opens the same way. */
export function defaultExpanded(roots: readonly TreeNode[]): Set<string> {
  const ids = new Set<string>();
  const walk = (nodes: readonly TreeNode[]) => {
    for (const node of nodes) {
      const { name } = node.span;
      if ((name === 'picr.review' || name.startsWith('picr.step.')) && node.children.length > 0)
        ids.add(node.span.spanId);
      walk(node.children);
    }
  };
  walk(roots);
  return ids;
}

/** A short label for a span row. */
export function spanLabel(span: Span): string {
  const a = span.attrs;
  const str = (key: string) => (typeof a[key] === 'string' ? (a[key] as string) : undefined);
  switch (span.name) {
    case 'picr.review':
      return 'review';
    case 'picr.agent_run': {
      const target = str('picr.focus') ?? str('picr.file') ?? '';
      const batch = typeof a['picr.batch'] === 'number' ? ` · batch ${a['picr.batch']}` : '';
      const attempt = typeof a['picr.try'] === 'number' && a['picr.try'] > 1 ? ` · try ${a['picr.try']}` : '';
      return `${str('picr.agent.kind') ?? 'agent'}${target === '' ? '' : `: ${target}`}${batch}${attempt}`;
    }
    case 'picr.model_request':
      return `model · ${a['usage.output'] ?? 0} out · ${str('stop') ?? ''}`;
    case 'picr.tool_call':
      return `${str('picr.tool.name') ?? 'tool'}${str('picr.tool.path') ? ` ${str('picr.tool.path')}` : ''}`;
    case 'picr.host_request':
      return `${str('http.request.method') ?? ''} ${str('url.path') ?? ''} → ${a['http.response.status_code'] ?? ''}`;
    default:
      return span.name.startsWith('picr.step.') ? span.name.slice('picr.step.'.length) : span.name;
  }
}

/** What happened to a failed try of an agent run (`mark-retried-agent-runs`). */
export type TryOutcome = 'retried' | 'failed';

/** The outcome of each failed agent run, and the last try of its work item.
 * A work item is the agent runs under one step with the same kind, focus,
 * file, and batch (design, Decision 1). A failed try that is not the last try
 * of its work item is `retried`; a failed last try is `failed`. */
export function tryOutcomes(
  spans: readonly Span[],
): Map<string, { outcome: TryOutcome; lastTry: number; lastTryFailed: boolean }> {
  const groups = new Map<string, Span[]>();
  for (const span of spans) {
    if (span.name !== 'picr.agent_run') continue;
    const a = span.attrs;
    const key = [span.parentId, a['picr.agent.kind'], a['picr.focus'], a['picr.file'], a['picr.batch']]
      .map((part) => JSON.stringify(part ?? null))
      .join('|');
    const group = groups.get(key) ?? [];
    group.push(span);
    groups.set(key, group);
  }
  const tryOf = (span: Span) => (typeof span.attrs['picr.try'] === 'number' ? span.attrs['picr.try'] : 0);
  const result = new Map<string, { outcome: TryOutcome; lastTry: number; lastTryFailed: boolean }>();
  for (const group of groups.values()) {
    group.sort((a, b) => tryOf(a) - tryOf(b) || nsToMs(a.startNs) - nsToMs(b.startNs));
    const last = group.at(-1)!;
    group.forEach((span) => {
      if (span.status !== 'error') return;
      result.set(span.spanId, {
        outcome: span === last ? 'failed' : 'retried',
        lastTry: tryOf(last),
        lastTryFailed: last.status === 'error',
      });
    });
  }
  return result;
}

/** The error messages of the failed agent runs, the same message counted once,
 * most frequent first. A retried try is not in the list: the timeline and its
 * agent run page show it. */
export function agentRunErrors(spans: readonly Span[]): { message: string; count: number }[] {
  const outcomes = tryOutcomes(spans);
  const counts = new Map<string, number>();
  for (const span of spans) {
    if (outcomes.get(span.spanId)?.outcome !== 'failed') continue;
    const message = span.statusMessage ?? '（沒有錯誤訊息）';
    counts.set(message, (counts.get(message) ?? 0) + 1);
  }
  return [...counts]
    .map(([message, count]) => ({ message, count }))
    .sort((a, b) => b.count - a.count || a.message.localeCompare(b.message));
}

/** A duration for people: `850 ms`, `12.4 s`, or `3 min 05 s`. */
export function formatDuration(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '–';
  if (ms < 1_000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1_000).toFixed(1)} s`;
  const minutes = Math.floor(ms / 60_000);
  return `${minutes} min ${String(Math.round((ms % 60_000) / 1_000)).padStart(2, '0')} s`;
}

/** The pages of the UI and their hash addresses. */
export type Route =
  | { page: 'runs' }
  | { page: 'run'; traceId: string }
  | { page: 'orchestration'; traceId: string }
  | { page: 'agent'; traceId: string; spanId: string }
  | { page: 'mr'; projectId: string; mrIid: string };

export function parseRoute(hash: string): Route {
  const run = /^#run-([0-9a-f]{32})$/.exec(hash);
  if (run) return { page: 'run', traceId: run[1]! };
  const orchestration = /^#orch-([0-9a-f]{32})$/.exec(hash);
  if (orchestration) return { page: 'orchestration', traceId: orchestration[1]! };
  const agent = /^#agent-([0-9a-f]{32})-([0-9a-f]{16})$/.exec(hash);
  if (agent) return { page: 'agent', traceId: agent[1]!, spanId: agent[2]! };
  // The IID has no `-`, so the last `-` splits a project ID that has one.
  const mr = /^#mr-(.+)-([^-]+)$/.exec(hash);
  if (mr) {
    try {
      return { page: 'mr', projectId: decodeURIComponent(mr[1]!), mrIid: decodeURIComponent(mr[2]!) };
    } catch {
      return { page: 'runs' };
    }
  }
  return { page: 'runs' };
}

export function routeHash(route: Route): string {
  if (route.page === 'run') return `#run-${route.traceId}`;
  if (route.page === 'orchestration') return `#orch-${route.traceId}`;
  if (route.page === 'agent') return `#agent-${route.traceId}-${route.spanId}`;
  if (route.page === 'mr') return `#mr-${encodeURIComponent(route.projectId)}-${encodeURIComponent(route.mrIid)}`;
  return '#runs';
}

// The finding outcomes of a merge request, as `GET /api/outcomes` gives them
// (`join-finding-outcomes` design, Decisions 4 and 5).

export type TrackStatus = 'fixed' | 'resolved_by_person' | 'open' | 'not_published' | 'dropped';

export const TRACK_STATUSES: readonly TrackStatus[] = [
  'open',
  'not_published',
  'resolved_by_person',
  'fixed',
  'dropped',
];

export const TRACK_STATUS_LABELS: Record<TrackStatus, string> = {
  open: '未解決',
  not_published: '未發布',
  resolved_by_person: '由人 resolve',
  fixed: '已修正',
  dropped: '已丟棄',
};

export interface TrackItem {
  source: 'review' | 'publish';
  name: string;
  traceId: string;
  timeMs: number;
  status?: string;
  attrs: Attrs;
}

export interface Track {
  anchor: string;
  status: TrackStatus;
  file: string | null;
  line: number | null;
  endLine: number | null;
  severity: string | null;
  summaries: AttrValue[];
  discussionIds: string[];
  personNotes: number | null;
  items: TrackItem[];
}

export interface PublishRun {
  traceId: string;
  reviewTraceId: string | null;
  startedAt: number | null;
  endedAt: number | null;
  status: string | null;
}

export interface Outcomes {
  runs: Run[];
  publishRuns: PublishRun[];
  tracks: Track[];
  unmatched: TrackItem[];
}

/** The number of tracks of each status, with 0 for a status with none. */
export function countByStatus(tracks: readonly Track[]): Record<TrackStatus, number> {
  const counts = Object.fromEntries(TRACK_STATUSES.map((status) => [status, 0])) as Record<TrackStatus, number>;
  for (const track of tracks) counts[track.status] += 1;
  return counts;
}

const ITEM_LABELS: Record<string, string> = {
  'picr.discussion.state': 'discussion 狀態',
  'picr.finding': 'finding',
  'picr.finding.verdict': '驗證',
  'picr.discussion.judgment': 'discussion 判斷',
  'picr.verify_agent.finding': 'verify agent（finding）',
  'picr.verify_agent.declaration': 'verify agent（discussion）',
  'picr.publish.create_discussion': '發布：建立 discussion',
  'picr.publish.reply': '發布：回覆',
  'picr.publish.resolve': '發布：resolve',
  'picr.publish.reopen': '發布：reopen',
};

/** The kind of an item and its verdict, judgment, decision, or state, for people. */
export function describeItem(item: TrackItem): { kind: string; result: string } {
  const kind = ITEM_LABELS[item.name] ?? item.name;
  const attrs = item.attrs;
  const pick = (key: string) => (typeof attrs[key] === 'string' ? (attrs[key] as string) : '');
  let result = '';
  if (item.name === 'picr.discussion.state') {
    const notes = typeof attrs['picr.person_notes'] === 'number' ? attrs['picr.person_notes'] : 0;
    result = `${attrs['picr.resolved'] === true ? '已 resolve' : '未 resolve'}，人的留言 ${notes} 則`;
  } else if (item.name === 'picr.finding') {
    result = [pick('picr.severity'), pick('picr.confidence')].filter((part) => part !== '').join(' / ');
  } else if (item.name === 'picr.finding.verdict') {
    result = pick('picr.verdict');
  } else if (item.name === 'picr.discussion.judgment') {
    result = pick('picr.judgment');
  } else if (item.name.startsWith('picr.verify_agent.')) {
    const relates = pick('picr.relates_to');
    result = relates === '' ? pick('picr.decision') : `${pick('picr.decision')} → ${relates}`;
  } else if (item.name === 'picr.publish.create_discussion') {
    result = pick('picr.severity');
  }
  if (item.status === 'error') result = result === '' ? '失敗' : `${result}（失敗）`;
  return { kind, result };
}
