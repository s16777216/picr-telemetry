import type { AttrValue, Attrs } from '../db/texts.ts';

// Joins the outcome events of the `review` runs and the discussion writes of
// the `publish` runs of one merge request into one track for each anchor
// (`join-finding-outcomes` design, Decisions 3 and 4). Pure: the route reads
// the rows and the tests pass plain values.

/** The names of the events that pi-code-review `trace-finding-outcomes` adds. */
export const OUTCOME_EVENTS = [
  'picr.discussion.state',
  'picr.finding',
  'picr.finding.verdict',
  'picr.discussion.judgment',
  'picr.verify_agent.finding',
  'picr.verify_agent.declaration',
] as const;

export type TrackStatus = 'fixed' | 'resolved_by_person' | 'open' | 'not_published' | 'dropped';

/** One stored outcome event of a `review` run. */
export interface OutcomeEvent {
  traceId: string;
  name: string;
  timeMs: number;
  attrs: Attrs;
}

/** One stored discussion write of a `publish` run. */
export interface PublishWrite {
  traceId: string;
  action: string;
  timeMs: number;
  status: string;
  discussionId: string | null;
  anchor: string | null;
  severity: string | null;
  file: string | null;
  line: number | null;
  endLine: number | null;
}

/** One event or write of a track. A write has the name `picr.publish.<action>`
 * and the attributes of its span. */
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
  /** The highest severity of the findings of the latest run that has them, or of the `create` writes. */
  severity: string | null;
  /** The summaries of the findings with this anchor, oldest first, each once. */
  summaries: AttrValue[];
  /** The discussions of this anchor, in the order of their first item. Two findings on one line share an anchor. */
  discussionIds: string[];
  /** From the latest `picr.discussion.state` event; `null` when the track has none. */
  personNotes: number | null;
  items: TrackItem[];
}

export interface Outcomes {
  tracks: Track[];
  /** The items that have no anchor and whose discussion has no known anchor. */
  unmatched: TrackItem[];
}

const STATUS_ORDER: readonly TrackStatus[] = ['open', 'not_published', 'resolved_by_person', 'fixed', 'dropped'];

/** The severities of pi-code-review, from high to low. */
const SEVERITY_ORDER: readonly string[] = ['critical', 'high', 'medium', 'low', 'pre_existing'];

/** The highest of the given severities; an unknown value ranks below the known ones. */
function highestSeverity(values: readonly (string | null)[]): string | null {
  const rank = (value: string) => {
    const index = SEVERITY_ORDER.indexOf(value);
    return index === -1 ? SEVERITY_ORDER.length : index;
  };
  let best: string | null = null;
  for (const value of values) {
    if (value !== null && (best === null || rank(value) < rank(best))) best = value;
  }
  return best;
}

/** The severity of a track (`join-finding-outcomes` design, Decision 4). */
function trackSeverity(items: readonly TrackItem[]): string | null {
  const findings = items.filter((item) => item.name === 'picr.finding');
  const latest = findings.at(-1);
  if (latest !== undefined) {
    const ofRun = findings.filter((item) => item.traceId === latest.traceId);
    return highestSeverity(ofRun.map((item) => text(item.attrs, 'picr.severity')));
  }
  const creates = items.filter((item) => item.name === 'picr.publish.create_discussion');
  return highestSeverity(creates.map((item) => text(item.attrs, 'picr.severity')));
}

function text(attrs: Attrs, key: string): string | null {
  const value = attrs[key];
  return typeof value === 'string' && value !== '' ? value : null;
}

function int(attrs: Attrs, key: string): number | null {
  const value = attrs[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function writeItem(write: PublishWrite): TrackItem {
  const attrs: Attrs = {};
  if (write.discussionId !== null) attrs['picr.discussion_id'] = write.discussionId;
  if (write.anchor !== null) attrs['picr.anchor'] = write.anchor;
  if (write.severity !== null) attrs['picr.severity'] = write.severity;
  if (write.file !== null) attrs['picr.file'] = write.file;
  if (write.line !== null) attrs['picr.line'] = write.line;
  if (write.endLine !== null) attrs['picr.end_line'] = write.endLine;
  const name = write.action === 'create' ? 'picr.publish.create_discussion' : `picr.publish.${write.action}`;
  return { source: 'publish', name, traceId: write.traceId, timeMs: write.timeMs, status: write.status, attrs };
}

/** A write or a `resolve` decision of this tool that resolves the discussion. */
function isToolResolve(item: TrackItem): boolean {
  if (item.name === 'picr.publish.resolve') return item.status !== 'error';
  return item.name === 'picr.verify_agent.declaration' && item.attrs['picr.decision'] === 'resolve';
}

function statusOf(items: readonly TrackItem[], hasDiscussion: boolean): TrackStatus {
  const states = items.filter((item) => item.name === 'picr.discussion.state');
  const latest = states.at(-1);
  let lastResolve = -1;
  items.forEach((item, index) => {
    if (isToolResolve(item)) lastResolve = index;
  });
  if (lastResolve >= 0) {
    const undone = items
      .slice(lastResolve + 1)
      .some(
        (item) =>
          (item.name === 'picr.publish.reopen' && item.status !== 'error') ||
          (item.name === 'picr.discussion.state' && item.attrs['picr.resolved'] === false),
      );
    if (!undone) return 'fixed';
  }
  if (latest?.attrs['picr.resolved'] === true) return 'resolved_by_person';
  if (hasDiscussion) return 'open';
  if (items.some((item) => item.name === 'picr.finding')) return 'not_published';
  return 'dropped';
}

function buildTrack(anchor: string, items: TrackItem[]): Track {
  const discussionIds: string[] = [];
  let file: string | null = null;
  let line: number | null = null;
  let endLine: number | null = null;
  let personNotes: number | null = null;
  const summaries: AttrValue[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    // `picr.relates_to` of a finding names another discussion, so only these items give the discussion.
    const id = text(item.attrs, 'picr.discussion_id');
    if (id !== null && !discussionIds.includes(id)) discussionIds.push(id);
    const itemFile = text(item.attrs, 'picr.file');
    if (itemFile !== null) {
      file = itemFile;
      line = int(item.attrs, 'picr.line');
      endLine = int(item.attrs, 'picr.end_line');
    }
    if (item.name === 'picr.discussion.state') personNotes = int(item.attrs, 'picr.person_notes');
    const summary = item.attrs['picr.summary'];
    if (summary !== undefined && summary !== null) {
      const key = JSON.stringify(summary);
      if (!seen.has(key)) {
        seen.add(key);
        summaries.push(summary);
      }
    }
  }
  const hasDiscussion =
    discussionIds.length > 0 || items.some((item) => item.name === 'picr.publish.create_discussion');
  return {
    anchor,
    status: statusOf(items, hasDiscussion),
    file,
    line,
    endLine,
    severity: trackSeverity(items),
    summaries,
    discussionIds,
    personNotes,
    items,
  };
}

/** Joins the events and the writes of one merge request into tracks. The
 * tracks are sorted by status (`open` first), then by file and line. */
export function joinOutcomes(events: readonly OutcomeEvent[], writes: readonly PublishWrite[]): Outcomes {
  const items: TrackItem[] = [
    ...events.map((event): TrackItem => ({
      source: 'review',
      name: event.name,
      traceId: event.traceId,
      timeMs: event.timeMs,
      attrs: event.attrs,
    })),
    ...writes.map(writeItem),
  ].sort((a, b) => a.timeMs - b.timeMs);

  // Each item with both a discussion ID and an anchor maps the discussion to the anchor.
  const anchorOf = new Map<string, string>();
  for (const item of items) {
    const id = text(item.attrs, 'picr.discussion_id');
    const anchor = text(item.attrs, 'picr.anchor');
    if (id !== null && anchor !== null && !anchorOf.has(id)) anchorOf.set(id, anchor);
  }

  const byAnchor = new Map<string, TrackItem[]>();
  const unmatched: TrackItem[] = [];
  for (const item of items) {
    const id = text(item.attrs, 'picr.discussion_id');
    const anchor = text(item.attrs, 'picr.anchor') ?? (id === null ? undefined : anchorOf.get(id));
    if (anchor === undefined || anchor === null) {
      unmatched.push(item);
      continue;
    }
    const group = byAnchor.get(anchor) ?? [];
    group.push(item);
    byAnchor.set(anchor, group);
  }

  const tracks = [...byAnchor].map(([anchor, group]) => buildTrack(anchor, group));
  tracks.sort(
    (a, b) =>
      STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) ||
      (a.file ?? '').localeCompare(b.file ?? '') ||
      (a.line ?? 0) - (b.line ?? 0) ||
      a.anchor.localeCompare(b.anchor),
  );
  return { tracks, unmatched };
}
