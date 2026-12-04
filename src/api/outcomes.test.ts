import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Attrs } from '../db/texts.ts';
import { joinOutcomes, type OutcomeEvent, type PublishWrite } from './outcomes.ts';

const A = '0123456789abcdef';
const B = 'fedcba9876543210';

function event(name: string, timeMs: number, attrs: Attrs, traceId = 'r1'): OutcomeEvent {
  return { traceId, name, timeMs, attrs };
}

function write(action: string, timeMs: number, fields: Partial<PublishWrite> = {}): PublishWrite {
  return {
    traceId: 'p1',
    action,
    timeMs,
    status: 'ok',
    discussionId: null,
    anchor: null,
    severity: null,
    file: null,
    line: null,
    endLine: null,
    ...fields,
  };
}

function finding(timeMs: number, anchor: string, summary = 'Bug.', severity = 'high', traceId = 'r1'): OutcomeEvent {
  return event(
    'picr.finding',
    timeMs,
    {
      'picr.anchor': anchor,
      'picr.file': 'src/a.ts',
      'picr.line': 12,
      'picr.summary': summary,
      'picr.severity': severity,
      'picr.confidence': 'high',
    },
    traceId,
  );
}

function state(timeMs: number, id: string, anchor: string, resolved: boolean, personNotes = 0): OutcomeEvent {
  return event(
    'picr.discussion.state',
    timeMs,
    {
      'picr.discussion_id': id,
      'picr.anchor': anchor,
      'picr.file': 'src/a.ts',
      'picr.line': 12,
      'picr.resolved': resolved,
      'picr.person_notes': personNotes,
      'picr.last_note_from_this_tool': personNotes === 0,
    },
    'r2',
  );
}

test('a finding that became a discussion and was fixed', () => {
  const { tracks, unmatched } = joinOutcomes(
    [
      finding(100, A),
      state(300, 'd1', A, false),
      event('picr.discussion.judgment', 400, {
        'picr.discussion_id': 'd1',
        'picr.anchor': A,
        'picr.judgment': 'fixed',
      }),
    ],
    [
      write('create', 200, { anchor: A, severity: 'high', file: 'src/a.ts', line: 12 }),
      write('resolve', 500, { traceId: 'p2', discussionId: 'd1' }),
    ],
  );
  assert.equal(unmatched.length, 0);
  assert.equal(tracks.length, 1);
  const [track] = tracks;
  assert.equal(track!.anchor, A);
  assert.deepEqual(track!.discussionIds, ['d1']);
  assert.equal(track!.status, 'fixed');
  assert.deepEqual(
    track!.items.map((item) => item.name),
    [
      'picr.finding',
      'picr.publish.create_discussion',
      'picr.discussion.state',
      'picr.discussion.judgment',
      'picr.publish.resolve',
    ],
  );
  assert.equal(track!.items[4]!.traceId, 'p2');
});

test('a resolve decision without a later publish run counts as fixed', () => {
  const { tracks } = joinOutcomes(
    [
      state(100, 'd1', A, false),
      event('picr.verify_agent.declaration', 200, {
        'picr.discussion_id': 'd1',
        'picr.anchor': A,
        'picr.decision': 'resolve',
      }),
    ],
    [],
  );
  assert.equal(tracks[0]!.status, 'fixed');
});

test('a reopen after the resolve makes the track open again', () => {
  const { tracks } = joinOutcomes(
    [state(100, 'd1', A, false)],
    [write('resolve', 200, { discussionId: 'd1' }), write('reopen', 300, { discussionId: 'd1' })],
  );
  assert.equal(tracks[0]!.status, 'open');
});

test('a failed resolve write does not count', () => {
  const { tracks } = joinOutcomes(
    [state(100, 'd1', A, false)],
    [write('resolve', 200, { discussionId: 'd1', status: 'error' })],
  );
  assert.equal(tracks[0]!.status, 'open');
});

test('a person resolved a discussion', () => {
  const { tracks } = joinOutcomes([state(100, 'd1', A, false), state(200, 'd1', A, true, 1)], []);
  assert.equal(tracks[0]!.status, 'resolved_by_person');
  assert.equal(tracks[0]!.personNotes, 1);
});

test('a person answered an open discussion', () => {
  const { tracks } = joinOutcomes([state(100, 'd1', A, false, 1)], []);
  assert.equal(tracks[0]!.status, 'open');
  assert.equal(tracks[0]!.personNotes, 1);
});

test('the verifier rejected a finding', () => {
  const { tracks } = joinOutcomes(
    [
      event('picr.finding.verdict', 100, {
        'picr.anchor': B,
        'picr.file': 'src/b.ts',
        'picr.line': 3,
        'picr.summary': 'Maybe a bug.',
        'picr.verdict': 'rejected',
        'picr.reason': 'The caller checks it.',
      }),
    ],
    [],
  );
  assert.equal(tracks[0]!.status, 'dropped');
  assert.equal(tracks[0]!.items[0]!.attrs['picr.reason'], 'The caller checks it.');
  assert.deepEqual(tracks[0]!.summaries, ['Maybe a bug.']);
});

test('a finding that no run published', () => {
  const { tracks } = joinOutcomes([finding(100, A)], []);
  assert.equal(tracks[0]!.status, 'not_published');
  assert.equal(tracks[0]!.severity, 'high');
  assert.equal(tracks[0]!.file, 'src/a.ts');
  assert.equal(tracks[0]!.line, 12);
});

test('two findings with one anchor share a track and keep both summaries', () => {
  const { tracks } = joinOutcomes(
    [finding(100, A, 'First.'), finding(100, A, 'Second.'), finding(900, A, 'First.')],
    [],
  );
  assert.equal(tracks.length, 1);
  assert.deepEqual(tracks[0]!.summaries, ['First.', 'Second.']);
});

test('two findings on one line give the highest severity and every discussion', () => {
  const { tracks } = joinOutcomes(
    [finding(100, A, 'Toast.', 'medium'), finding(100, A, 'Guard.', 'high')],
    [
      write('reply', 200, { discussionId: 'd1', anchor: A }),
      write('reply', 210, { discussionId: 'd2', anchor: A }),
      write('reopen', 220, { discussionId: 'd1', status: 'error' }),
    ],
  );
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0]!.severity, 'high');
  assert.deepEqual(tracks[0]!.summaries, ['Toast.', 'Guard.']);
  assert.deepEqual(tracks[0]!.discussionIds, ['d1', 'd2']);
});

test('the latest run with findings decides the severity', () => {
  const { tracks } = joinOutcomes(
    [finding(100, A, 'Bug.', 'critical', 'r1'), finding(900, A, 'Bug.', 'low', 'r2')],
    [write('create', 200, { anchor: A, severity: 'critical' })],
  );
  assert.equal(tracks[0]!.severity, 'low');
});

test('a track without findings takes the highest severity of its create writes', () => {
  const { tracks } = joinOutcomes(
    [],
    [
      write('create', 100, { anchor: A, severity: 'pre_existing' }),
      write('create', 200, { anchor: A, severity: 'medium' }),
    ],
  );
  assert.equal(tracks[0]!.severity, 'medium');
});

test('a write with an unknown discussion is unmatched', () => {
  const { tracks, unmatched } = joinOutcomes([], [write('resolve', 100, { discussionId: 'd9' })]);
  assert.equal(tracks.length, 0);
  assert.equal(unmatched.length, 1);
  assert.equal(unmatched[0]!.name, 'picr.publish.resolve');
});

test('a kept finding that relates to a discussion stays in its own track', () => {
  const { tracks } = joinOutcomes(
    [
      state(100, 'd1', A, false),
      event('picr.verify_agent.finding', 200, {
        'picr.anchor': B,
        'picr.file': 'src/a.ts',
        'picr.line': 13,
        'picr.decision': 'keep',
        'picr.relates_to': 'd1',
      }),
    ],
    [],
  );
  assert.equal(tracks.length, 2);
  assert.deepEqual(tracks.find((track) => track.anchor === B)!.discussionIds, []);
});

test('the tracks are sorted with open first', () => {
  const { tracks } = joinOutcomes([finding(100, B), state(200, 'd1', A, false)], []);
  assert.deepEqual(
    tracks.map((track) => track.status),
    ['open', 'not_published'],
  );
});
