import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, type Db } from '../db/database.ts';
import { BASE_MS, modelRequest, publishTrace, reviewTrace, traceRequest } from '../testing/fixtures.ts';
import { parseTraceRequest } from './parse.ts';
import { storeSpans } from './store.ts';

const NOW = BASE_MS + 120_000;

function store(db: Db, request: Record<string, unknown>, now = NOW): void {
  storeSpans(db, parseTraceRequest(JSON.parse(JSON.stringify(request))), now);
}

function count(db: Db, table: string, traceId: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE trace_id = ?`).get(traceId) as { n: number }).n;
}

function run(db: Db, traceId: string): Record<string, unknown> {
  return db.prepare('SELECT * FROM runs WHERE trace_id = ?').get(traceId) as Record<string, unknown>;
}

test('the same request twice keeps each span and event once', () => {
  const db = openDatabase(':memory:');
  const { traceId, root, others } = reviewTrace();
  const request = traceRequest([...others, root]);
  store(db, request);
  store(db, request);
  assert.equal(count(db, 'spans', traceId), 6);
  assert.equal(count(db, 'events', traceId), 1);
});

test('a child span is stored before its parent arrives', () => {
  const db = openDatabase(':memory:');
  const { traceId, others } = reviewTrace();
  const agentRun = others.find((span) => span.name === 'picr.agent_run')!;
  store(db, traceRequest([agentRun]));
  const row = db
    .prepare('SELECT parent_id FROM spans WHERE trace_id = ? AND span_id = ?')
    .get(traceId, agentRun.spanId) as {
    parent_id: string;
  };
  assert.equal(row.parent_id, agentRun.parentSpanId);
});

test('a run in progress has the state running and the token sums of its model requests', () => {
  const db = openDatabase(':memory:');
  const { traceId, others } = reviewTrace();
  const runId = others.find((span) => span.name === 'picr.agent_run')!.spanId;
  const requests = Array.from({ length: 50 }, (_, i) => modelRequest(traceId, runId, i * 100, 10, 20));
  store(db, traceRequest(requests));
  const record = run(db, traceId);
  assert.equal(record.state, 'running');
  assert.equal(record.input_tokens, 500);
  assert.equal(record.output_tokens, 1_000);
  assert.equal(record.last_seen_at, NOW);
});

test('the root span fills the run record and sets the state done', () => {
  const db = openDatabase(':memory:');
  const { traceId, root, others } = reviewTrace(undefined, { projectId: '10', mrIid: '66', findings: 54 });
  store(db, traceRequest(others));
  store(db, traceRequest([root]));
  const record = run(db, traceId);
  assert.equal(record.project_id, '10');
  assert.equal(record.mr_iid, '66');
  assert.equal(record.findings, 54);
  assert.equal(record.state, 'done');
  assert.equal(record.model, 'nemotron-3-ultra-550b-a55b');
  assert.equal(record.head_sha, '4eb7381ff8f0f451c6cba66274777b53000a3a51');
  assert.equal(record.started_at, BASE_MS);
  assert.equal(record.ended_at, BASE_MS + 60_000);
  assert.equal(record.input_tokens, 420);
  assert.equal(record.output_tokens, 1_943);
});

test('a root span with the status error gives the state error', () => {
  const db = openDatabase(':memory:');
  const { traceId, root } = reviewTrace(undefined, { rootStatus: 'error' });
  store(db, traceRequest([root]));
  assert.equal(run(db, traceId).state, 'error');
});

test('a model request span that arrives again is counted once', () => {
  const db = openDatabase(':memory:');
  const { traceId, others } = reviewTrace();
  const request = others.find((span) => span.name === 'picr.model_request')!;
  store(db, traceRequest([request]));
  store(db, traceRequest([request]));
  assert.equal(run(db, traceId).input_tokens, 120);
  assert.equal(run(db, traceId).output_tokens, 842);
});

const ANCHOR = '0123456789abcdef';

function publishRecord(db: Db, traceId: string): Record<string, unknown> | undefined {
  return db.prepare('SELECT * FROM publish_runs WHERE trace_id = ?').get(traceId) as
    Record<string, unknown> | undefined;
}

function writes(db: Db, traceId: string): Record<string, unknown>[] {
  return db.prepare('SELECT * FROM publish_writes WHERE trace_id = ? ORDER BY time_ms').all(traceId) as Record<
    string,
    unknown
  >[];
}

test('a publish run keeps its record and its created discussion', () => {
  const db = openDatabase(':memory:');
  const {
    traceId,
    root,
    others,
    statusComment,
    writes: spans,
  } = publishTrace(undefined, {
    projectId: '10',
    mrIid: '66',
    writes: [{ action: 'create', anchor: ANCHOR, severity: 'high', file: 'src/a.ts', line: 3, endLine: 5 }],
  });
  store(db, traceRequest([...others, statusComment, ...spans, root]));
  const record = publishRecord(db, traceId)!;
  assert.equal(record.project_id, '10');
  assert.equal(record.mr_iid, '66');
  assert.equal(record.started_at, BASE_MS);
  assert.equal(record.ended_at, BASE_MS + 5_000);
  assert.equal(record.last_seen_at, NOW);
  const [write] = writes(db, traceId);
  assert.equal(write!.action, 'create');
  assert.equal(write!.anchor, ANCHOR);
  assert.equal(write!.severity, 'high');
  assert.equal(write!.file, 'src/a.ts');
  assert.equal(write!.line, 3);
  assert.equal(write!.end_line, 5);
  assert.equal(write!.time_ms, BASE_MS + 1_000);
  assert.equal(write!.discussion_id, null);
});

test('the other spans of a publish trace are not stored', () => {
  const db = openDatabase(':memory:');
  const { traceId, root, others, statusComment } = publishTrace();
  store(db, traceRequest([...others, statusComment, root]));
  assert.equal(count(db, 'spans', traceId), 0);
  assert.equal(count(db, 'events', traceId), 0);
  assert.equal(count(db, 'runs', traceId), 0);
  assert.ok(publishRecord(db, traceId) !== undefined);
});

test('a publish root in a second request deletes the host request of the first request', () => {
  const db = openDatabase(':memory:');
  const { traceId, root, others } = publishTrace();
  store(db, traceRequest(others));
  assert.equal(count(db, 'spans', traceId), 1);
  store(db, traceRequest([root]));
  assert.equal(count(db, 'spans', traceId), 0);
  assert.equal(count(db, 'runs', traceId), 0);
  assert.ok(publishRecord(db, traceId) !== undefined);
});

test('a discussion write before its root makes the trace a publish trace', () => {
  const db = openDatabase(':memory:');
  const {
    traceId,
    root,
    writes: spans,
  } = publishTrace(undefined, {
    writes: [{ action: 'resolve', discussionId: 'd1' }],
  });
  store(db, traceRequest(spans));
  assert.equal(count(db, 'runs', traceId), 0);
  assert.equal(publishRecord(db, traceId)!.project_id, null);
  store(db, traceRequest([root]));
  assert.equal(publishRecord(db, traceId)!.project_id, '10');
  assert.equal(writes(db, traceId)[0]!.discussion_id, 'd1');
});

test('a span of a publish trace that arrives later is not stored', () => {
  const db = openDatabase(':memory:');
  const { traceId, root, others } = publishTrace();
  store(db, traceRequest([root]));
  store(db, traceRequest(others), NOW + 10 * 60_000);
  assert.equal(count(db, 'spans', traceId), 0);
  assert.equal(count(db, 'runs', traceId), 0);
  assert.equal(publishRecord(db, traceId)!.last_seen_at, NOW + 10 * 60_000);
});

test('the publish record keeps the trace of its review run from the link', () => {
  const db = openDatabase(':memory:');
  const review = { traceId: 'abcdef0123456789abcdef0123456789', spanId: '0123456789abcdef' };
  const { traceId, root } = publishTrace(undefined, { review });
  store(db, traceRequest([root]));
  assert.equal(publishRecord(db, traceId)!.review_trace_id, review.traceId);
});

test('a discussion write that arrives again is kept once', () => {
  const db = openDatabase(':memory:');
  const { traceId, writes: spans } = publishTrace(undefined, {
    writes: [{ action: 'reply', discussionId: 'd1', anchor: ANCHOR }],
  });
  store(db, traceRequest(spans));
  store(db, traceRequest(spans));
  assert.equal(writes(db, traceId).length, 1);
});

test('a span of a run that was marked stale makes it running again', () => {
  const db = openDatabase(':memory:');
  const { traceId, others } = reviewTrace();
  store(db, traceRequest([others[0]!]));
  db.prepare("UPDATE runs SET state = 'error' WHERE trace_id = ?").run(traceId);
  store(db, traceRequest([others[1]!]));
  assert.equal(run(db, traceId).state, 'running');
});

test('a long prompt goes to the text store', () => {
  const db = openDatabase(':memory:');
  const { traceId, others } = reviewTrace();
  const agentRun = {
    ...others.find((span) => span.name === 'picr.agent_run')!,
    attributes: { 'picr.prompt.user': 'p'.repeat(50_000) },
  };
  store(db, traceRequest([agentRun]));
  const attrs = JSON.parse(
    (
      db.prepare('SELECT attrs FROM spans WHERE trace_id = ? AND span_id = ?').get(traceId, agentRun.spanId) as {
        attrs: string;
      }
    ).attrs,
  ) as Record<string, { $text: number; length: number }>;
  assert.equal(attrs['picr.prompt.user']!.length, 50_000);
  assert.equal(count(db, 'texts', traceId), 1);
  // Storing the span again replaces its text and keeps one copy.
  store(db, traceRequest([agentRun]));
  assert.equal(count(db, 'texts', traceId), 1);
});

test('a run keeps the first tool version, and a later request with no version does not erase it', () => {
  const db = openDatabase(':memory:');
  const { traceId, root, others } = reviewTrace();
  store(db, traceRequest(others, '0.5.2'));
  assert.equal(run(db, traceId).tool_version, '0.5.2');
  store(db, traceRequest([root], null));
  assert.equal(run(db, traceId).tool_version, '0.5.2');
  store(db, traceRequest([root], '0.9.9'));
  assert.equal(run(db, traceId).tool_version, '0.5.2');
});

test('a request with no tool version leaves the run with null', () => {
  const db = openDatabase(':memory:');
  const { traceId, root, others } = reviewTrace();
  store(db, traceRequest([...others, root], null));
  assert.equal(run(db, traceId).tool_version, null);
});
