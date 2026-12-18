import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  agentRunErrors,
  tryOutcomes,
  barPosition,
  buildTree,
  defaultExpanded,
  formatDuration,
  nsToMs,
  parseRoute,
  routeHash,
  timeScale,
  visibleRows,
  countByStatus,
  describeItem,
  type Attrs,
  type Span,
  type Track,
  type TrackItem,
} from './model.ts';

const BASE_NS = 1_795_766_400_000n * 1_000_000n;

function span(spanId: string, parentId: string | null, name: string, startMs: number, endMs: number): Span {
  return {
    spanId,
    parentId,
    name,
    startNs: (BASE_NS + BigInt(startMs) * 1_000_000n).toString(),
    endNs: (BASE_NS + BigInt(endMs) * 1_000_000n).toString(),
    status: 'ok',
    statusMessage: null,
    attrs: {},
    events: [],
  };
}

const SPANS: Span[] = [
  span('s2', 'r', 'picr.step.verification', 40_000, 50_000),
  span('r', null, 'picr.review', 0, 60_000),
  span('s1', 'r', 'picr.step.review_agents', 1_000, 40_000),
  span('a1', 's1', 'picr.agent_run', 1_000, 39_000),
  span('m1', 'a1', 'picr.model_request', 1_000, 16_000),
];

test('buildTree nests the spans and sorts the children by start time', () => {
  const [root, ...rest] = buildTree(SPANS);
  assert.equal(rest.length, 0);
  assert.equal(root!.span.spanId, 'r');
  assert.deepEqual(
    root!.children.map((node) => node.span.spanId),
    ['s1', 's2'],
  );
  assert.equal(root!.children[0]!.children[0]!.children[0]!.depth, 3);
});

test('a span whose parent has not arrived is a top-level node', () => {
  const roots = buildTree([span('a1', 's1', 'picr.agent_run', 0, 10), span('m1', 'a1', 'picr.model_request', 0, 5)]);
  assert.deepEqual(
    roots.map((node) => node.span.spanId),
    ['a1'],
  );
  assert.equal(roots[0]!.children[0]!.span.spanId, 'm1');
});

test('timeScale uses the root span, or the first and last spans without it', () => {
  assert.deepEqual(timeScale(SPANS), { startMs: nsToMs(SPANS[1]!.startNs), endMs: nsToMs(SPANS[1]!.endNs) });
  const withoutRoot = SPANS.filter((item) => item.spanId !== 'r');
  const scale = timeScale(withoutRoot);
  assert.equal(scale.endMs - scale.startMs, 49_000);
});

test('barPosition places a span on the scale and keeps a short span visible', () => {
  const scale = timeScale(SPANS);
  assert.deepEqual(barPosition(SPANS[0]!, scale), { left: (40 / 60) * 100, width: (10 / 60) * 100 });
  const tiny = span('t', 'a1', 'picr.tool_call', 30_000, 30_001);
  assert.equal(barPosition(tiny, scale).width, 0.3);
});

test('the root and the steps start expanded, and a collapsed node hides its children', () => {
  const roots = buildTree(SPANS);
  const expanded = defaultExpanded(roots);
  assert.deepEqual([...expanded].sort(), ['r', 's1']);
  assert.deepEqual(
    visibleRows(roots, expanded).map((node) => node.span.spanId),
    ['r', 's1', 'a1', 's2'],
  );
  expanded.add('a1');
  assert.deepEqual(
    visibleRows(roots, expanded).map((node) => node.span.spanId),
    ['r', 's1', 'a1', 'm1', 's2'],
  );
});

test('the hash routes round-trip', () => {
  const traceId = 'a'.repeat(32);
  for (const route of [
    { page: 'runs' },
    { page: 'run', traceId },
    { page: 'orchestration', traceId },
    { page: 'agent', traceId, spanId: 'b'.repeat(16) },
    { page: 'mr', projectId: '10', mrIid: '66' },
    { page: 'mr', projectId: 'group/my-project', mrIid: '7' },
  ] as const) {
    assert.deepEqual(parseRoute(routeHash(route)), route);
  }
  assert.equal(routeHash({ page: 'mr', projectId: '10', mrIid: '66' }), '#mr-10-66');
  assert.deepEqual(parseRoute('#settings'), { page: 'runs' });
  assert.deepEqual(parseRoute('#mr-%E0-1'), { page: 'runs' });
});

test('describeItem and countByStatus give the labels and the counts of the merge request page', () => {
  const item = (name: string, attrs: Attrs, status?: string): TrackItem => ({
    source: 'review',
    name,
    traceId: 'a'.repeat(32),
    timeMs: 0,
    attrs,
    ...(status === undefined ? {} : { status }),
  });
  assert.deepEqual(describeItem(item('picr.discussion.state', { 'picr.resolved': true, 'picr.person_notes': 2 })), {
    kind: 'discussion 狀態',
    result: '已 resolve，人的留言 2 則',
  });
  assert.equal(
    describeItem(item('picr.verify_agent.finding', { 'picr.decision': 'keep', 'picr.relates_to': 'd1' })).result,
    'keep → d1',
  );
  assert.equal(describeItem(item('picr.publish.resolve', {}, 'error')).result, '失敗');
  const track = (status: Track['status']) => ({ status }) as Track;
  assert.deepEqual(countByStatus([track('open'), track('open'), track('fixed')]), {
    open: 2,
    not_published: 0,
    resolved_by_person: 0,
    fixed: 1,
    dropped: 0,
  });
});

test('formatDuration gives a short duration for people', () => {
  assert.equal(formatDuration(850), '850 ms');
  assert.equal(formatDuration(12_400), '12.4 s');
  assert.equal(formatDuration(185_000), '3 min 05 s');
  assert.equal(formatDuration(null), '–');
});

test('a run without its root opens its steps and keeps the agent runs closed', () => {
  const roots = buildTree(SPANS.filter((item) => item.spanId !== 'r'));
  assert.deepEqual([...defaultExpanded(roots)], ['s1']);
});

/** One try of an agent run under the step `s1`. */
function attempt(
  id: string,
  focus: string,
  batch: number,
  tryNumber: number,
  message: string | null = null,
  failed = message !== null,
): Span {
  return {
    ...span(id, 's1', 'picr.agent_run', tryNumber * 10, tryNumber * 10 + 5),
    status: failed ? 'error' : 'ok',
    statusMessage: message,
    attrs: { 'picr.agent.kind': 'review', 'picr.focus': focus, 'picr.batch': batch, 'picr.try': tryNumber },
  };
}

test('a try that stopped at the token limit and then succeeded is retried, and nothing failed', () => {
  const spans = [attempt('a1', 'logic', 1, 1, 'stopped at the token limit'), attempt('a2', 'logic', 1, 2)];
  assert.deepEqual(tryOutcomes(spans).get('a1'), { outcome: 'retried', lastTry: 2, lastTryFailed: false });
  assert.deepEqual(agentRunErrors(spans), []);
});

test('when every try failed, the last try is failed and the earlier tries are retried', () => {
  const spans = [1, 2, 3].map((n) => attempt(`s${n}`, 'security', 1, n, 'HTTP 429'));
  assert.deepEqual(agentRunErrors(spans), [{ message: 'HTTP 429', count: 1 }]);
  assert.equal(tryOutcomes(spans).get('s2')!.outcome, 'retried');
  assert.deepEqual(tryOutcomes(spans).get('s1'), { outcome: 'retried', lastTry: 3, lastTryFailed: true });
});

test('the same focus in another batch is another work item', () => {
  const spans = [attempt('b1', 'security', 1, 1, 'HTTP 429'), attempt('b2', 'security', 2, 1)];
  assert.equal(tryOutcomes(spans).get('b1')!.outcome, 'failed');
  assert.equal(tryOutcomes(spans).has('b2'), false);
});

test('agentRunErrors ignores tool calls and counts a message once', () => {
  const errors = agentRunErrors([
    attempt('e1', 'a', 1, 1, 'HTTP 429'),
    attempt('e2', 'b', 1, 1, 'HTTP 429'),
    attempt('e3', 'c', 1, 1, null, true),
    { ...span('t', 'e1', 'picr.tool_call', 0, 1), status: 'error', statusMessage: 'not a file' },
  ]);
  assert.deepEqual(errors[0], { message: 'HTTP 429', count: 2 });
  assert.equal(errors.length, 2);
});
