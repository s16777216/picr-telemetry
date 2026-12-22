// The pure logic of the orchestration view of a run: the lanes of the agent runs, the queue,
// the state at one time, and the journey of each finding (`run-orchestration-view` design).
// No DOM here, so `node:test` can test it.

import { nsToMs, timeScale, tryOutcomes, type Attrs, type Span, type TryOutcome } from './model.ts';

/** An agent run that waits less than this shows no striped bar in the queue area. */
export const MIN_WAIT_MS = 1_000;

export interface ToolCallView {
  timeMs: number;
  name: string;
  path: string;
}

export interface AgentView {
  spanId: string;
  kind: string;
  label: string;
  tryNumber: number;
  /** When the parent step started: all runs of a step queue at that time. */
  queuedMs: number;
  startMs: number;
  endMs: number;
  status: string;
  outcome: TryOutcome | null;
  tools: ToolCallView[];
  /** The lane of the run. The traces do not record the real slot (design, Decision 2). */
  lane: number;
  /** The row in the queue area, or `null` when the run waited less than `MIN_WAIT_MS`. */
  queueRow: number | null;
}

export interface StepView {
  name: string;
  startMs: number;
  endMs: number;
  before: number | null;
  after: number | null;
}

/** The events that the orchestration view lists and joins. */
export const EVENT_NAMES = [
  'picr.finding.dropped',
  'picr.finding.deduplicated',
  'picr.finding.verdict',
  'picr.verify_agent.finding',
  'picr.discussion.judgment',
  'picr.finding',
] as const;

export interface EventView {
  timeMs: number;
  name: string;
  file: string;
  line: number | null;
  anchor: string;
  summary: string;
  /** The verdict, decision, judgment, or severity, or the drop reason. */
  value: string;
  reason: string;
  confidence: string;
  relatesTo: string;
  /** The review focus that proposed the finding, or an empty string. */
  focus: string;
  /** The outcome of the deduplication: single, kept, or merged. */
  outcome: string;
  group: number | null;
  corroboration: number | null;
}

export interface FindingRow {
  key: string;
  file: string;
  line: number | null;
  summary: string;
  dropped: EventView | null;
  dedup: EventView | null;
  /** The review focus of the finding, or an empty string when it is not recorded. */
  focus: string;
  /** For a kept finding of a group: the other focuses of that group. */
  groupFocuses: string[];
  verdict: EventView | null;
  decision: EventView | null;
  final: EventView | null;
}

export interface Orchestration {
  durationMs: number;
  agents: AgentView[];
  lanes: number;
  queueRows: number;
  steps: StepView[];
  events: EventView[];
  findings: FindingRow[];
  /** Any event of the run has a review focus. */
  hasFocus: boolean;
  /** The run has a deduplication event. */
  hasDedup: boolean;
}

const str = (attrs: Attrs, key: string): string => (typeof attrs[key] === 'string' ? (attrs[key] as string) : '');
const num = (attrs: Attrs, key: string): number | null =>
  typeof attrs[key] === 'number' ? (attrs[key] as number) : null;

/** The lowest lane whose last run has ended, for each run in start order. A start
 * that equals an end is no overlap. */
function assignRows<T extends { startMs: number; endMs: number }>(
  items: readonly T[],
): { rows: number[]; count: number } {
  const order = items.map((_, index) => index).sort((a, b) => items[a]!.startMs - items[b]!.startMs || a - b);
  const ends: number[] = [];
  const rows = new Array<number>(items.length).fill(0);
  for (const index of order) {
    const item = items[index]!;
    let row = ends.findIndex((end) => end <= item.startMs);
    if (row < 0) row = ends.length;
    ends[row] = item.endMs;
    rows[index] = row;
  }
  return { rows, count: ends.length };
}

function toEvent(name: string, attrs: Attrs, timeMs: number): EventView {
  const dropped = name === 'picr.finding.dropped';
  const value =
    str(attrs, 'picr.verdict') ||
    str(attrs, 'picr.decision') ||
    str(attrs, 'picr.judgment') ||
    str(attrs, 'picr.dedup.outcome') ||
    str(attrs, 'picr.severity') ||
    (dropped ? str(attrs, 'picr.reason') : '');
  return {
    timeMs,
    name,
    file: str(attrs, 'picr.file'),
    line: num(attrs, 'picr.line'),
    anchor: str(attrs, 'picr.anchor'),
    summary: str(attrs, 'picr.summary'),
    value,
    reason: dropped ? '' : str(attrs, 'picr.reason'),
    confidence: str(attrs, 'picr.confidence'),
    relatesTo: str(attrs, 'picr.relates_to'),
    focus: str(attrs, 'picr.focus'),
    outcome: str(attrs, 'picr.dedup.outcome'),
    group: num(attrs, 'picr.dedup.group'),
    corroboration: num(attrs, 'picr.corroboration'),
  };
}

/** The agent runs, the steps, the events, and the finding rows of a run. */
export function buildOrchestration(spans: readonly Span[]): Orchestration {
  const scale = timeScale(spans);
  const durationMs = Math.max(scale.endMs - scale.startMs, 1);
  const rel = (ns: string) => nsToMs(ns) - scale.startMs;

  const steps: StepView[] = spans
    .filter((span) => span.name.startsWith('picr.step.'))
    .map((span) => ({
      name: span.name.slice('picr.step.'.length),
      startMs: rel(span.startNs),
      endMs: rel(span.endNs),
      before: num(span.attrs, 'picr.findings.before'),
      after: num(span.attrs, 'picr.findings.after'),
    }))
    .sort((a, b) => a.startMs - b.startMs);
  const stepById = new Map(spans.map((span) => [span.spanId, span]));
  const outcomes = tryOutcomes(spans);

  const toolsOf = new Map<string, ToolCallView[]>();
  for (const span of spans) {
    if (span.name !== 'picr.tool_call' || span.parentId === null) continue;
    const name = str(span.attrs, 'picr.tool.name');
    if (name.startsWith('submit')) continue;
    const list = toolsOf.get(span.parentId) ?? [];
    list.push({ timeMs: rel(span.startNs), name, path: str(span.attrs, 'picr.tool.path') });
    toolsOf.set(span.parentId, list);
  }

  const agents: AgentView[] = spans
    .filter((span) => span.name === 'picr.agent_run')
    .map((span) => {
      const startMs = Math.max(rel(span.startNs), 0);
      const rawEnd = rel(span.endNs);
      // A run in progress has no end time: draw it to the latest time of the run.
      const endMs = rawEnd >= startMs ? rawEnd : durationMs;
      const parent = span.parentId === null ? undefined : stepById.get(span.parentId);
      const queuedMs =
        parent !== undefined && parent.name.startsWith('picr.step.') ? Math.min(rel(parent.startNs), startMs) : startMs;
      const attempt = num(span.attrs, 'picr.try');
      return {
        spanId: span.spanId,
        kind: str(span.attrs, 'picr.agent.kind') || 'agent',
        label: str(span.attrs, 'picr.focus') || str(span.attrs, 'picr.file'),
        tryNumber: attempt ?? 1,
        queuedMs,
        startMs,
        endMs,
        status: span.status,
        outcome: outcomes.get(span.spanId)?.outcome ?? null,
        tools: (toolsOf.get(span.spanId) ?? []).sort((a, b) => a.timeMs - b.timeMs),
        lane: 0,
        queueRow: null,
      };
    })
    .sort((a, b) => a.startMs - b.startMs || a.spanId.localeCompare(b.spanId));

  const lanes = assignRows(agents);
  agents.forEach((agent, index) => {
    agent.lane = lanes.rows[index]!;
  });
  const waiting = agents.filter((agent) => agent.startMs - agent.queuedMs >= MIN_WAIT_MS);
  const queue = assignRows(waiting.map((agent) => ({ startMs: agent.queuedMs, endMs: agent.startMs })));
  waiting.forEach((agent, index) => {
    agent.queueRow = queue.rows[index]!;
  });

  const events: EventView[] = [];
  for (const span of spans) {
    for (const event of span.events) {
      if ((EVENT_NAMES as readonly string[]).includes(event.name))
        events.push(toEvent(event.name, event.attrs, rel(event.timeNs)));
    }
  }
  events.sort((a, b) => a.timeMs - b.timeMs);

  return {
    durationMs,
    agents,
    lanes: lanes.count,
    queueRows: queue.count,
    steps,
    events,
    findings: buildFindingRows(events),
    hasFocus: events.some((event) => event.focus !== ''),
    hasDedup: events.some((event) => event.name === 'picr.finding.deduplicated'),
  };
}

/** One row for each finding. The verdict, the verify agent decision, and the final
 * event join by the anchor and the summary (two findings can have one anchor). An
 * event with no row of that summary joins the only row of its anchor, else it makes
 * a row. A dropped finding has no anchor, so it makes a row of its own. */
export function buildFindingRows(events: readonly EventView[]): FindingRow[] {
  const rows = new Map<string, FindingRow>();
  const byBase = new Map<string, FindingRow[]>();
  const make = (base: string, event: EventView): FindingRow => {
    const list = byBase.get(base) ?? [];
    const row: FindingRow = {
      key: list.length === 0 ? base : `${base}|${list.length + 1}`,
      file: event.file,
      line: event.line,
      summary: event.summary,
      dropped: null,
      dedup: null,
      focus: '',
      groupFocuses: [],
      verdict: null,
      decision: null,
      final: null,
    };
    list.push(row);
    byBase.set(base, list);
    rows.set(row.key, row);
    return row;
  };
  // A merged finding has no later event, so a later event joins a row that is not merged.
  const open = (base: string): FindingRow | undefined =>
    byBase.get(base)?.find((candidate) => candidate.dedup?.outcome !== 'merged');
  for (const event of events) {
    if (event.name === 'picr.finding.dropped') {
      const row = make(`drop|${event.file}|${event.line}|${event.timeMs}`, event);
      row.dropped = event;
      row.focus = event.focus;
      continue;
    }
    const base = `${event.anchor}|${event.summary}`;
    if (event.name === 'picr.finding.deduplicated') {
      const row = make(base, event);
      row.dedup = event;
      row.focus = event.focus;
      continue;
    }
    if (!['picr.finding.verdict', 'picr.verify_agent.finding', 'picr.finding'].includes(event.name)) continue;
    let row = open(base);
    if (row === undefined && event.name === 'picr.finding.verdict') {
      row = make(base, event);
    } else if (row === undefined) {
      const sameAnchor = [...rows.values()].filter(
        (candidate) => candidate.key.startsWith(`${event.anchor}|`) && candidate.dedup?.outcome !== 'merged',
      );
      row = sameAnchor.length === 1 && event.anchor !== '' ? sameAnchor[0] : make(base, event);
    }
    if (event.name === 'picr.finding.verdict') row!.verdict = event;
    else if (event.name === 'picr.verify_agent.finding') row!.decision = event;
    else row!.final = event;
    if (row!.focus === '') row!.focus = event.focus;
  }
  const all = [...rows.values()];
  for (const row of all) {
    const dedup = row.dedup;
    if (dedup === null || dedup.outcome !== 'kept' || dedup.group === null) continue;
    const others = all
      .filter((other) => other !== row && other.dedup?.group === dedup.group && other.file === row.file)
      .map((other) => other.focus)
      .filter((focus) => focus !== '' && focus !== row.focus);
    row.groupFocuses = [...new Set(others)];
  }
  return all.sort((a, b) => a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0));
}

export interface StateAt {
  running: AgentView[];
  waiting: AgentView[];
  /** The latest tool call of each running agent, by span ID, or `null` before its first call. */
  latestTool: Map<string, ToolCallView | null>;
  /** The events with a time up to the cursor, newest first. */
  events: EventView[];
}

/** The state of the run at one time. It depends only on the time, so a person can
 * move the cursor in both directions (design, Decision 4). */
export function stateAt(model: Orchestration, timeMs: number): StateAt {
  const running = model.agents.filter((agent) => timeMs >= agent.startMs && timeMs < agent.endMs);
  const waiting = model.agents.filter(
    (agent) => agent.queueRow !== null && timeMs >= agent.queuedMs && timeMs < agent.startMs,
  );
  const latestTool = new Map<string, ToolCallView | null>();
  for (const agent of running) {
    let latest: ToolCallView | null = null;
    for (const tool of agent.tools) if (tool.timeMs <= timeMs) latest = tool;
    latestTool.set(agent.spanId, latest);
  }
  const events = model.events.filter((event) => event.timeMs <= timeMs).reverse();
  return { running, waiting, latestTool, events };
}
