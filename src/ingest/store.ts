import type { Db } from '../db/database.ts';
import { deleteSpanTexts, storeLongTexts, type Attrs } from '../db/texts.ts';
import { nanosToMs, type ParsedSpan } from './parse.ts';

// Writes parsed spans in one transaction, keeps only the discussion writes of
// `publish` (`join-finding-outcomes` design, Decisions 1 and 2), and keeps the
// run record of each review (`add-review-trace-server` design, Decision 3).

const REVIEW_ROOT = 'picr.review';
const PUBLISH_ROOT = 'picr.publish';
const PUBLISH_PREFIX = 'picr.publish.';
const MODEL_REQUEST = 'picr.model_request';
/** The spans of `publish` that are kept, with their action. */
const WRITE_ACTIONS: Readonly<Record<string, string>> = {
  'picr.publish.create_discussion': 'create',
  'picr.publish.reply': 'reply',
  'picr.publish.resolve': 'resolve',
  'picr.publish.reopen': 'reopen',
};

function num(attrs: Attrs | undefined, key: string): number {
  const value = attrs?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function str(attrs: Attrs, key: string): string | null {
  const value = attrs[key];
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : null;
}

function int(attrs: Attrs, key: string): number | null {
  const value = attrs[key];
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

/** Only `publish` uses these span names (design, Decision 2). */
function isPublishSpan(span: ParsedSpan): boolean {
  return (span.parentId === null && span.name === PUBLISH_ROOT) || span.name.startsWith(PUBLISH_PREFIX);
}

/** Deletes everything that the service holds for one trace. */
export function deleteTrace(db: Db, traceId: string): void {
  for (const table of ['spans', 'events', 'texts', 'runs']) {
    db.prepare(`DELETE FROM ${table} WHERE trace_id = ?`).run(traceId);
  }
}

/** Stores the spans of one request in one transaction. `now` is the time of
 * arrival in epoch milliseconds. A failure leaves the database unchanged. */
export function storeSpans(db: Db, spans: readonly ParsedSpan[], now: number): void {
  const byTrace = new Map<string, ParsedSpan[]>();
  for (const span of spans) {
    const group = byTrace.get(span.traceId) ?? [];
    group.push(span);
    byTrace.set(span.traceId, group);
  }

  const isPublish = db.prepare('SELECT 1 FROM publish_runs WHERE trace_id = ?');
  const addPublish = db.prepare('INSERT INTO publish_runs (trace_id, last_seen_at) VALUES (?, ?)');
  const touchPublish = db.prepare('UPDATE publish_runs SET last_seen_at = ? WHERE trace_id = ?');
  const finishPublish = db.prepare(`
    UPDATE publish_runs SET project_id = @projectId, mr_iid = @mrIid, review_trace_id = @reviewTraceId,
      started_at = @startMs, ended_at = @endMs, status = @status
    WHERE trace_id = @traceId`);
  const upsertWrite = db.prepare(`
    INSERT OR REPLACE INTO publish_writes
      (trace_id, span_id, action, time_ms, status, discussion_id, anchor, severity, file, line, end_line)
    VALUES (@traceId, @spanId, @action, @timeMs, @status, @discussionId, @anchor, @severity, @file, @line, @endLine)`);
  const oldSpan = db.prepare('SELECT name, attrs FROM spans WHERE trace_id = ? AND span_id = ?');
  const deleteEvents = db.prepare('DELETE FROM events WHERE trace_id = ? AND span_id = ?');
  const upsertSpan = db.prepare(`
    INSERT INTO spans (trace_id, span_id, parent_id, name, start_ns, end_ns, status, status_msg, attrs)
    VALUES (@traceId, @spanId, @parentId, @name, @startNs, @endNs, @status, @statusMessage, @attrs)
    ON CONFLICT (trace_id, span_id) DO UPDATE SET
      parent_id = excluded.parent_id, name = excluded.name, start_ns = excluded.start_ns,
      end_ns = excluded.end_ns, status = excluded.status, status_msg = excluded.status_msg, attrs = excluded.attrs`);
  const insertEvent = db.prepare(
    'INSERT INTO events (trace_id, span_id, seq, name, time_ns, attrs) VALUES (?, ?, ?, ?, ?, ?)',
  );
  // A run gets its record with the first span. A span of a run that a sweeper
  // marked as stale shows that the run is alive, so the run is `running` again
  // until its root arrives.
  const touchRun = db.prepare(`
    INSERT INTO runs (trace_id, state, started_at, last_seen_at, tool_version) VALUES (@traceId, 'running', @startMs, @now, @toolVersion)
    ON CONFLICT (trace_id) DO UPDATE SET
      last_seen_at = @now,
      tool_version = COALESCE(tool_version, @toolVersion),
      started_at = CASE WHEN ended_at IS NULL THEN MIN(COALESCE(started_at, @startMs), @startMs) ELSE started_at END,
      state = CASE WHEN ended_at IS NULL THEN 'running' ELSE state END`);
  const addUsage = db.prepare(`
    UPDATE runs SET input_tokens = input_tokens + ?, output_tokens = output_tokens + ?, cost_total = cost_total + ?
    WHERE trace_id = ?`);
  const finishRun = db.prepare(`
    UPDATE runs SET state = @state, project_id = @projectId, mr_iid = @mrIid, head_sha = @headSha, model = @model,
      findings = @findings, started_at = @startMs, ended_at = @endMs
    WHERE trace_id = @traceId`);

  db.transaction(() => {
    for (const [traceId, group] of byTrace) {
      // A `publish` trace keeps only its record and its discussion writes
      // (spec "Keep the discussion writes of publish runs").
      const known = isPublish.get(traceId) !== undefined;
      if (known || group.some(isPublishSpan)) {
        if (known) {
          touchPublish.run(now, traceId);
        } else {
          // A host request of this trace that arrived first was stored as a review span.
          deleteTrace(db, traceId);
          addPublish.run(traceId, now);
        }
        for (const span of group) {
          const action = WRITE_ACTIONS[span.name];
          if (action !== undefined) {
            upsertWrite.run({
              traceId,
              spanId: span.spanId,
              action,
              timeMs: nanosToMs(span.startNs),
              status: span.status,
              discussionId: str(span.attrs, 'picr.discussion_id'),
              anchor: str(span.attrs, 'picr.anchor'),
              severity: str(span.attrs, 'picr.severity'),
              file: str(span.attrs, 'picr.file'),
              line: int(span.attrs, 'picr.line'),
              endLine: int(span.attrs, 'picr.end_line'),
            });
          } else if (span.parentId === null && span.name === PUBLISH_ROOT) {
            finishPublish.run({
              traceId,
              projectId: str(span.attrs, 'picr.source.projectId'),
              mrIid: str(span.attrs, 'picr.source.mergeRequestIid'),
              reviewTraceId: span.links[0]?.traceId ?? null,
              startMs: nanosToMs(span.startNs),
              endMs: nanosToMs(span.endNs),
              status: span.status,
            });
          }
        }
        continue;
      }
      touchRun.run({
        traceId,
        startMs: Math.min(...group.map((span) => nanosToMs(span.startNs))),
        now,
        toolVersion: group.find((span) => span.toolVersion !== null)?.toolVersion ?? null,
      });

      for (const span of group) {
        const old = oldSpan.get(traceId, span.spanId) as { name: string; attrs: string } | undefined;
        deleteSpanTexts(db, traceId, span.spanId);
        deleteEvents.run(traceId, span.spanId);
        const attrs = storeLongTexts(db, traceId, span.spanId, span.attrs);
        upsertSpan.run({ ...span, attrs: JSON.stringify(attrs) });
        span.events.forEach((event, seq) => {
          const eventAttrs = storeLongTexts(db, traceId, span.spanId, event.attrs);
          insertEvent.run(traceId, span.spanId, seq, event.name, event.timeNs, JSON.stringify(eventAttrs));
        });

        // A model request that arrives again adds only the difference
        // (spec "A model request span arrives again").
        if (span.name === MODEL_REQUEST || old?.name === MODEL_REQUEST) {
          const before = old?.name === MODEL_REQUEST ? (JSON.parse(old.attrs) as Attrs) : undefined;
          const after = span.name === MODEL_REQUEST ? span.attrs : undefined;
          addUsage.run(
            num(after, 'usage.input') - num(before, 'usage.input'),
            num(after, 'usage.output') - num(before, 'usage.output'),
            num(after, 'cost.total') - num(before, 'cost.total'),
            traceId,
          );
        }

        if (span.parentId === null && span.name === REVIEW_ROOT) {
          const findings = span.attrs['picr.result.findings'];
          finishRun.run({
            traceId,
            state: span.status === 'error' ? 'error' : 'done',
            projectId: str(span.attrs, 'picr.source.projectId'),
            mrIid: str(span.attrs, 'picr.source.mergeRequestIid'),
            headSha: str(span.attrs, 'picr.snapshot.headSha'),
            model: str(span.attrs, 'picr.model'),
            findings: typeof findings === 'number' ? findings : null,
            startMs: nanosToMs(span.startNs),
            endMs: nanosToMs(span.endNs),
          });
        }
      }
    }
  })();
}
