import { Fragment, useEffect, useState } from 'react';
import { TextBlock } from './AgentPage.tsx';
import { getOutcomes } from './api.ts';
import {
  countByStatus,
  describeItem,
  isTextRef,
  routeHash,
  TRACK_STATUS_LABELS,
  TRACK_STATUSES,
  type AttrValue,
  type Outcomes,
  type Track,
  type TrackItem,
  type TrackStatus,
} from './model.ts';

const dateTime = new Intl.DateTimeFormat('zh-TW', {
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

/** The finding outcomes of one merge request (`join-finding-outcomes` design, Decision 5). */
export function MergeRequestPage({ projectId, mrIid }: { projectId: string; mrIid: string }) {
  const [outcomes, setOutcomes] = useState<Outcomes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<TrackStatus | null>(null);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let active = true;
    getOutcomes(projectId, mrIid)
      .then((loaded) => active && setOutcomes(loaded))
      .catch((cause: Error) => active && setError(cause.message));
    return () => {
      active = false;
    };
  }, [projectId, mrIid]);

  if (error !== null) return <p className="error-text">{error}</p>;
  if (outcomes === null) return <p className="muted">載入中…</p>;

  const counts = countByStatus(outcomes.tracks);
  const shown = filter === null ? outcomes.tracks : outcomes.tracks.filter((track) => track.status === filter);
  const toggle = (anchor: string) => {
    const next = new Set(opened);
    if (next.has(anchor)) next.delete(anchor);
    else next.add(anchor);
    setOpened(next);
  };

  return (
    <section>
      <p className="crumbs">
        <a href="#runs">執行紀錄</a> / 專案 {projectId} / MR !{mrIid}
      </p>
      <div className="summary">
        <div className="summary-title">
          <h1>MR !{mrIid} 的 finding 結果</h1>
        </div>
        <dl className="facts">
          <div>
            <dt>review 次數</dt>
            <dd>{outcomes.runs.length}</dd>
          </div>
          <div>
            <dt>publish 次數</dt>
            <dd>{outcomes.publishRuns.length}</dd>
          </div>
          {TRACK_STATUSES.map((status) => (
            <div key={status}>
              <dt>{TRACK_STATUS_LABELS[status]}</dt>
              <dd>{counts[status]}</dd>
            </div>
          ))}
        </dl>
      </div>

      {outcomes.tracks.length === 0 ? (
        <p className="empty">這個 MR 的 review 沒有 finding 結果。需要 pi-code-review 記錄 finding 結果的版本。</p>
      ) : (
        <>
          <div className="status-filter" role="group" aria-label="依狀態篩選">
            <button type="button" className={filter === null ? '' : 'ghost'} onClick={() => setFilter(null)}>
              全部（{outcomes.tracks.length}）
            </button>
            {TRACK_STATUSES.map((status) => (
              <button
                key={status}
                type="button"
                className={filter === status ? '' : 'ghost'}
                onClick={() => setFilter(status)}
                disabled={counts[status] === 0}
              >
                {TRACK_STATUS_LABELS[status]}（{counts[status]}）
              </button>
            ))}
          </div>
          <div className="table-wrap">
            <table className="runs tracks">
              <thead>
                <tr>
                  <th>狀態</th>
                  <th>嚴重度</th>
                  <th>位置</th>
                  <th>摘要</th>
                  <th>Discussion</th>
                  <th className="num">人的留言</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((track) => (
                  <Fragment key={track.anchor}>
                    <tr onClick={() => toggle(track.anchor)} aria-expanded={opened.has(track.anchor)}>
                      <td>
                        <TrackBadge status={track.status} />
                      </td>
                      <td>{track.severity ?? '–'}</td>
                      <td className="mono">{place(track)}</td>
                      <td className="track-summary">{summaryText(track.summaries.at(-1))}</td>
                      <td className="mono">
                        {track.discussionIds.length === 0
                          ? '–'
                          : track.discussionIds.map((id) => <div key={id}>{id}</div>)}
                      </td>
                      <td className="num">{track.personNotes ?? '–'}</td>
                    </tr>
                    {opened.has(track.anchor) && (
                      <tr className="track-detail">
                        <td colSpan={6}>
                          <TrackItems track={track} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {outcomes.unmatched.length > 0 && (
        <details className="text-block">
          <summary>無法對應到 anchor 的項目（{outcomes.unmatched.length}）</summary>
          <ItemList items={outcomes.unmatched} />
        </details>
      )}
    </section>
  );
}

function place(track: Track): string {
  if (track.file === null) return '–';
  if (track.line === null) return track.file;
  return track.endLine !== null && track.endLine !== track.line
    ? `${track.file}:${track.line}-${track.endLine}`
    : `${track.file}:${track.line}`;
}

function summaryText(value: AttrValue | undefined): string {
  if (typeof value === 'string') return value;
  if (isTextRef(value)) return `（長文字，${value.length.toLocaleString('en-US')} 字元，展開後可讀）`;
  return '–';
}

function TrackBadge({ status }: { status: TrackStatus }) {
  return <span className={`badge badge-track-${status}`}>{TRACK_STATUS_LABELS[status]}</span>;
}

function TrackItems({ track }: { track: Track }) {
  return (
    <div className="track-items">
      <p className="muted small">
        anchor <code>{track.anchor}</code>
      </p>
      {track.summaries.length > 1 && (
        <p className="muted small">同一個 anchor 有 {track.summaries.length} 個不同的摘要。</p>
      )}
      <ItemList items={track.items} />
    </div>
  );
}

function ItemList({ items }: { items: readonly TrackItem[] }) {
  return (
    <ol className="item-list">
      {items.map((item, index) => {
        const { kind, result } = describeItem(item);
        return (
          <li key={`${item.traceId}-${item.name}-${index}`}>
            <div className="item-head">
              <span className="muted">{dateTime.format(item.timeMs)}</span>
              <strong>{kind}</strong>
              {result !== '' && <span className="item-result">{result}</span>}
              {item.source === 'review' ? (
                <a href={routeHash({ page: 'run', traceId: item.traceId })}>review 紀錄</a>
              ) : (
                <span className="muted small">publish</span>
              )}
            </div>
            <TextBlock title="摘要" attrs={item.attrs} name="picr.summary" open />
            <TextBlock title="理由" attrs={item.attrs} name="picr.reason" open />
          </li>
        );
      })}
    </ol>
  );
}
