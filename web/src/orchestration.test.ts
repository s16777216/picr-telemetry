import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildOrchestration, stateAt, MIN_WAIT_MS } from './orchestration.ts';
import type { Attrs, Span, SpanEvent } from './model.ts';

const BASE_NS = 1_795_766_400_000n * 1_000_000n;
const ns = (ms: number) => (BASE_NS + BigInt(ms) * 1_000_000n).toString();

function span(
  spanId: string,
  parentId: string | null,
  name: string,
  startMs: number,
  endMs: number,
  attrs: Attrs = {},
  events: SpanEvent[] = [],
  status = 'ok',
): Span {
  return { spanId, parentId, name, startNs: ns(startMs), endNs: ns(endMs), status, statusMessage: null, attrs, events };
}
const event = (name: string, atMs: number, attrs: Attrs): SpanEvent => ({ name, timeNs: ns(atMs), attrs });
const agent = (id: string, step: string, startMs: number, endMs: number, attrs: Attrs = {}, status = 'ok') =>
  span(
    id,
    step,
    'picr.agent_run',
    startMs,
    endMs,
    { 'picr.agent.kind': 'review', 'picr.focus': id, ...attrs },
    [],
    status,
  );

// Three runs overlap, and a fourth starts after the first one ends. The step starts at 0, so the
// fourth run waited 50 seconds.
const BASIC: Span[] = [
  span('root', null, 'picr.review', 0, 200_000),
  span('step', 'root', 'picr.step.review_agents', 0, 150_000),
  agent('a1', 'step', 0, 50_000),
  agent('a2', 'step', 0, 90_000),
  agent('a3', 'step', 0, 100_000),
  agent('a4', 'step', 50_000, 150_000),
];

test('three overlapping runs use three lanes and a later run takes the lane of the first', () => {
  const model = buildOrchestration(BASIC);
  const lane = Object.fromEntries(model.agents.map((item) => [item.spanId, item.lane]));
  assert.equal(model.lanes, 3);
  assert.equal(new Set([lane.a1, lane.a2, lane.a3]).size, 3);
  assert.equal(lane.a4, lane.a1);
});

test('a run that starts when another ends is not an overlap', () => {
  const model = buildOrchestration([
    span('root', null, 'picr.review', 0, 20_000),
    span('step', 'root', 'picr.step.x', 0, 20_000),
    agent('a1', 'step', 0, 10_000),
    agent('a2', 'step', 10_000, 20_000),
  ]);
  assert.equal(model.lanes, 1);
});

test('a run waits from the start of its step, and the waits take queue rows', () => {
  const model = buildOrchestration(BASIC);
  const a4 = model.agents.find((item) => item.spanId === 'a4')!;
  assert.equal(a4.queuedMs, 0);
  assert.equal(a4.startMs - a4.queuedMs, 50_000);
  assert.equal(a4.queueRow, 0);
  assert.equal(model.queueRows, 1);
  assert.equal(model.agents.find((item) => item.spanId === 'a1')!.queueRow, null);
});

test('four runs that wait together take four queue rows', () => {
  const spans: Span[] = [
    span('root', null, 'picr.review', 0, 100_000),
    span('step', 'root', 'picr.step.judge', 0, 100_000),
    ...['b1', 'b2', 'b3', 'b4'].map((id) => agent(id, 'step', 30_000, 60_000)),
  ];
  assert.equal(buildOrchestration(spans).queueRows, 4);
});

test('a wait shorter than the minimum shows no queue bar', () => {
  const model = buildOrchestration([
    span('root', null, 'picr.review', 0, 10_000),
    span('step', 'root', 'picr.step.x', 0, 10_000),
    agent('a1', 'step', MIN_WAIT_MS - 1, 9_000),
  ]);
  assert.equal(model.agents[0]!.queueRow, null);
  assert.equal(model.queueRows, 0);
});

test('a run with no end time is drawn to the latest time of the run', () => {
  const open = span('a1', 'step', 'picr.agent_run', 5_000, 0, { 'picr.agent.kind': 'review' });
  const model = buildOrchestration([
    span('root', null, 'picr.review', 0, 60_000),
    span('step', 'root', 'picr.step.x', 0, 60_000),
    { ...open, endNs: '0' },
  ]);
  assert.equal(model.agents[0]!.endMs, 60_000);
});

test('a retried and a failed run are marked, and tool calls of submit tools are left out', () => {
  const tool = (id: string, parent: string, atMs: number, name: string, path = '') =>
    span(id, parent, 'picr.tool_call', atMs, atMs + 10, { 'picr.tool.name': name, 'picr.tool.path': path });
  const model = buildOrchestration([
    span('root', null, 'picr.review', 0, 90_000),
    span('step', 'root', 'picr.step.x', 0, 90_000),
    agent('t1', 'step', 0, 30_000, { 'picr.try': 1 }, 'error'),
    agent('t2', 'step', 30_000, 60_000, { 'picr.try': 2, 'picr.focus': 't1' }, 'ok'),
    agent('u1', 'step', 0, 20_000, { 'picr.try': 1 }, 'error'),
    tool('c1', 't2', 31_000, 'read', 'a.ts'),
    tool('c2', 't2', 40_000, 'submit_review'),
  ]);
  const by = Object.fromEntries(model.agents.map((item) => [item.spanId, item]));
  assert.equal(by.t1!.outcome, 'failed' === by.t1!.outcome ? 'failed' : 'retried');
  assert.equal(by.t2!.outcome, null);
  assert.equal(by.u1!.outcome, 'failed');
  assert.deepEqual(by.t2!.tools, [{ timeMs: 31_000, name: 'read', path: 'a.ts' }]);
});

const FINDINGS: Span[] = [
  span('root', null, 'picr.review', 0, 300_000, {}, [
    event('picr.finding.dropped', 100_000, {
      'picr.file': 'src/a.ts',
      'picr.line': 144,
      'picr.reason': 'file_not_changed',
    }),
    event('picr.finding', 290_000, {
      'picr.anchor': 'k1',
      'picr.file': 'src/b.ts',
      'picr.line': 10,
      'picr.summary': 'S1',
      'picr.severity': 'high',
      'picr.confidence': 'medium',
    }),
  ]),
  span(
    'step',
    'root',
    'picr.step.verification',
    150_000,
    200_000,
    { 'picr.findings.before': 7, 'picr.findings.after': 5 },
    [
      event('picr.finding.verdict', 200_000, {
        'picr.anchor': 'k1',
        'picr.file': 'src/b.ts',
        'picr.line': 10,
        'picr.summary': 'S1',
        'picr.verdict': 'confirmed',
        'picr.reason': 'The code shows it.',
      }),
      event('picr.finding.verdict', 200_000, {
        'picr.anchor': 'k2',
        'picr.file': 'src/b.ts',
        'picr.line': 20,
        'picr.summary': 'S2',
        'picr.verdict': 'rejected',
        'picr.reason': 'Not a bug.',
      }),
      event('picr.finding.verdict', 200_000, {
        'picr.anchor': 'k3',
        'picr.file': 'src/c.ts',
        'picr.line': 5,
        'picr.summary': 'S3a',
        'picr.verdict': 'confirmed',
      }),
      event('picr.finding.verdict', 200_000, {
        'picr.anchor': 'k3',
        'picr.file': 'src/c.ts',
        'picr.line': 5,
        'picr.summary': 'S3b',
        'picr.verdict': 'confirmed',
      }),
    ],
  ),
  span('va', 'root', 'picr.step.verify_agent', 200_000, 280_000, {}, [
    event('picr.verify_agent.finding', 280_000, {
      'picr.anchor': 'k1',
      'picr.file': 'src/b.ts',
      'picr.line': 10,
      'picr.summary': 'S1',
      'picr.decision': 'keep',
      'picr.reason': 'Still there.',
    }),
  ]),
];

test('the finding rows join the events by the anchor and the summary', () => {
  const rows = buildOrchestration(FINDINGS).findings;
  const row = (summary: string) => rows.find((item) => item.summary === summary)!;
  assert.equal(rows.length, 5);
  assert.equal(row('S1').verdict!.value, 'confirmed');
  assert.equal(row('S1').decision!.value, 'keep');
  assert.equal(row('S1').final!.value, 'high');
  assert.equal(row('S1').final!.confidence, 'medium');
  assert.equal(row('S2').verdict!.value, 'rejected');
  assert.equal(row('S2').decision, null);
  assert.equal(row('S2').final, null);
});

test('a dropped finding has a row with the reason and nothing else', () => {
  const dropped = buildOrchestration(FINDINGS).findings.find((item) => item.dropped !== null)!;
  assert.equal(dropped.file, 'src/a.ts');
  assert.equal(dropped.line, 144);
  assert.equal(dropped.dropped!.value, 'file_not_changed');
  assert.equal(dropped.verdict, null);
  assert.equal(dropped.final, null);
});

test('two findings with one anchor and different summaries make two rows', () => {
  const rows = buildOrchestration(FINDINGS).findings.filter((item) => item.file === 'src/c.ts');
  assert.deepEqual(rows.map((item) => item.summary).sort(), ['S3a', 'S3b']);
});

test('the step counts come from the findings before and after', () => {
  const step = buildOrchestration(FINDINGS).steps.find((item) => item.name === 'verification')!;
  assert.deepEqual([step.before, step.after], [7, 5]);
});

test('a run with no finding events has no rows, and the lanes still work', () => {
  const model = buildOrchestration(BASIC);
  assert.deepEqual(model.findings, []);
  assert.deepEqual(model.events, []);
  assert.equal(model.lanes, 3);
});

test('stateAt gives the running, the waiting, the latest tool call, and the events up to the time', () => {
  const spans: Span[] = [
    ...BASIC,
    span('c1', 'a2', 'picr.tool_call', 10_000, 10_100, { 'picr.tool.name': 'read', 'picr.tool.path': 'x.ts' }),
    span('c2', 'a2', 'picr.tool_call', 60_000, 60_100, { 'picr.tool.name': 'grep', 'picr.tool.path': 'src' }),
    ...FINDINGS.filter((item) => item.spanId === 'va'),
  ];
  const model = buildOrchestration(spans);
  const mid = stateAt(model, 40_000);
  assert.deepEqual(mid.running.map((item) => item.spanId).sort(), ['a1', 'a2', 'a3']);
  assert.deepEqual(
    mid.waiting.map((item) => item.spanId),
    ['a4'],
  );
  assert.deepEqual(mid.latestTool.get('a2'), { timeMs: 10_000, name: 'read', path: 'x.ts' });
  assert.equal(mid.latestTool.get('a1'), null);
  assert.equal(mid.events.length, 0);

  const late = stateAt(model, 70_000);
  assert.deepEqual(late.latestTool.get('a2'), { timeMs: 60_000, name: 'grep', path: 'src' });
  assert.deepEqual(late.waiting, []);
});

test('stateAt at time 0 and at the end, and going back removes the later events', () => {
  const model = buildOrchestration([...BASIC, ...FINDINGS.filter((item) => item.spanId !== 'root')]);
  assert.deepEqual(stateAt(model, 0).events, []);
  assert.deepEqual(stateAt(model, model.durationMs).running, []);
  const later = stateAt(model, 250_000);
  assert.ok(later.events.length > 0);
  const earlier = stateAt(model, 50_000);
  assert.equal(earlier.events.length, 0);
  assert.ok(later.events[0]!.timeMs >= later.events.at(-1)!.timeMs);
});

const dedupEvent = (at: number, anchor: string, summary: string, attrs: Attrs) =>
  event('picr.finding.deduplicated', at, {
    'picr.anchor': anchor,
    'picr.file': 'src/d.ts',
    'picr.line': 5,
    'picr.summary': summary,
    ...attrs,
  });

const DEDUPED: Span[] = [
  span('root', null, 'picr.review', 0, 100_000),
  span('step', 'root', 'picr.step.deduplication', 10_000, 20_000, {}, [
    dedupEvent(15_000, 'd:5', 'one', { 'picr.focus': 'logic', 'picr.dedup.outcome': 'merged', 'picr.dedup.group': 1 }),
    dedupEvent(15_000, 'd:5', 'one', {
      'picr.focus': 'security',
      'picr.dedup.outcome': 'kept',
      'picr.dedup.group': 1,
      'picr.corroboration': 2,
    }),
    dedupEvent(15_000, 'd:9', 'two', { 'picr.focus': 'resources', 'picr.dedup.outcome': 'single' }),
  ]),
  span('verify', 'root', 'picr.step.verification', 20_000, 40_000, {}, [
    event('picr.finding.verdict', 30_000, {
      'picr.anchor': 'd:5',
      'picr.file': 'src/d.ts',
      'picr.summary': 'one',
      'picr.verdict': 'confirmed',
    }),
  ]),
];

test('a deduplication event makes the row, and a later event joins the row that is not merged', () => {
  const model = buildOrchestration(DEDUPED);
  assert.equal(model.hasDedup, true);
  assert.equal(model.hasFocus, true);
  assert.equal(model.findings.length, 3);
  const merged = model.findings.find((item) => item.dedup?.outcome === 'merged')!;
  const kept = model.findings.find((item) => item.dedup?.outcome === 'kept')!;
  assert.equal(merged.verdict, null);
  assert.equal(kept.verdict!.value, 'confirmed');
  assert.equal(kept.focus, 'security');
  assert.equal(kept.dedup!.corroboration, 2);
  assert.deepEqual(kept.groupFocuses, ['logic']);
  assert.equal(merged.key === kept.key, false);
});

test('a single finding has its focus and no group', () => {
  const single = buildOrchestration(DEDUPED).findings.find((item) => item.dedup?.outcome === 'single')!;
  assert.equal(single.focus, 'resources');
  assert.equal(single.dedup!.group, null);
});

test('a dropped finding keeps its review focus', () => {
  const model = buildOrchestration([
    span('root', null, 'picr.review', 0, 10_000, {}, [
      event('picr.finding.dropped', 1_000, {
        'picr.file': 'src/a.ts',
        'picr.line': 144,
        'picr.reason': 'file_not_changed',
        'picr.focus': 'security',
      }),
    ]),
  ]);
  assert.equal(model.findings[0]!.focus, 'security');
  assert.equal(model.hasFocus, true);
  assert.equal(model.hasDedup, false);
});

test('an old run has no focus and no deduplication', () => {
  const model = buildOrchestration(FINDINGS);
  assert.equal(model.hasFocus, false);
  assert.equal(model.hasDedup, false);
  assert.ok(model.findings.every((item) => item.dedup === null && item.focus === ''));
});
