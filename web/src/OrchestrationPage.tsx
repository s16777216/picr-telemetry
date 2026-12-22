import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { getRun, getSpans } from './api.ts';
import { formatDuration, routeHash, type Run, type Span } from './model.ts';
import {
  buildOrchestration,
  stateAt,
  type AgentView,
  type EventView,
  type FindingRow,
  type Orchestration,
} from './orchestration.ts';

const KIND_LABELS: Record<string, string> = {
  review: '審查',
  discussion_judgment: '舊討論判斷',
  deduplication: '去重',
  verification: '驗證',
  verify_agent: '複核',
};
const SPEEDS = [1, 5, 10, 30];
const LANE_HEIGHT = 36;
const QUEUE_ROW_HEIGHT = 16;
const AXIS_HEIGHT = 22;

const kindLabel = (kind: string) => KIND_LABELS[kind] ?? kind;
const baseName = (path: string) => path.split('/').pop() ?? path;
const clock = (ms: number) => {
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};
const agentName = (agent: AgentView) => `${kindLabel(agent.kind)} ${baseName(agent.label)}`.trim();

/** The orchestration page: the lanes of the agent runs, a playback of the run, and the
 * journey of each finding. */
export function OrchestrationPage({ traceId }: { traceId: string }) {
  const [run, setRun] = useState<Run | null>(null);
  const [spans, setSpans] = useState<Span[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([getRun(traceId), getSpans(traceId)])
      .then(([loadedRun, loadedSpans]) => {
        if (!active) return;
        setRun(loadedRun);
        setSpans(loadedSpans);
      })
      .catch((cause: Error) => {
        if (active)
          setError(cause.message === 'not_found' ? '找不到這筆執行紀錄，可能已超過保留期限。' : cause.message);
      });
    return () => {
      active = false;
    };
  }, [traceId]);

  const model = useMemo(() => (spans === null ? null : buildOrchestration(spans)), [spans]);

  if (error !== null) return <p className="error-text">{error}</p>;
  if (run === null || model === null) return <p className="muted">載入中…</p>;
  return (
    <section>
      <p className="crumbs">
        <a href="#runs">執行紀錄</a> / <a href={routeHash({ page: 'run', traceId })}>review</a> / 編排
      </p>
      <h1 className="orch-title">
        review {run.mrIid === null ? '' : `!${run.mrIid}`} 的編排
        <span className="muted small">
          {' '}
          {run.model ?? ''}・{run.toolVersion === null ? '' : `${run.toolVersion}・`}
          {formatDuration(run.durationMs)}
        </span>
      </h1>
      {model.agents.length === 0 ? (
        <p className="muted">這筆執行紀錄沒有 agent run。</p>
      ) : (
        <Player traceId={traceId} model={model} />
      )}
    </section>
  );
}

function Player({ traceId, model }: { traceId: string; model: Orchestration }) {
  const [timeMs, setTimeMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(10);
  const speedRef = useRef(speed);
  speedRef.current = speed;

  // The playback only moves the cursor; the state is a function of the time (design, Decision 4).
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const step = Math.min(now - last, 100) * speedRef.current;
      last = now;
      let reachedEnd = false;
      setTimeMs((current) => {
        const next = current + step;
        if (next >= model.durationMs) {
          reachedEnd = true;
          return model.durationMs;
        }
        return next;
      });
      if (reachedEnd) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, model.durationMs]);

  const state = useMemo(() => stateAt(model, timeMs), [model, timeMs]);
  const togglePlay = () => {
    if (!playing && timeMs >= model.durationMs) setTimeMs(0);
    setPlaying(!playing);
  };

  return (
    <>
      <div className="orch-controls">
        <button type="button" className="btn" onClick={togglePlay}>
          {playing ? '暫停' : '播放'}
        </button>
        <label>
          速度{' '}
          <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
            {SPEEDS.map((value) => (
              <option key={value} value={value}>
                {value}x
              </option>
            ))}
          </select>
        </label>
        <input
          className="orch-seek"
          type="range"
          aria-label="播放位置"
          min={0}
          max={model.durationMs}
          step={100}
          value={timeMs}
          onChange={(event) => setTimeMs(Number(event.target.value))}
        />
        <span className="orch-clock">
          {clock(timeMs)} / {clock(model.durationMs)}
        </span>
      </div>
      <p className="orch-steps">
        {model.steps.map((step) => (
          <span
            key={step.name}
            className={timeMs >= step.endMs ? 'step-done' : timeMs >= step.startMs ? 'step-now' : 'step-todo'}
          >
            {step.name}
          </span>
        ))}
      </p>
      <Lanes traceId={traceId} model={model} timeMs={timeMs} />
      <div className="orch-grid">
        <div className="orch-panel">
          <h2>Finding 流向</h2>
          <Journey model={model} timeMs={timeMs} />
        </div>
        <div>
          <div className="orch-panel">
            <h2>
              現在執行中 <span className="muted small">（排隊 {state.waiting.length}）</span>
            </h2>
            {state.running.length === 0 ? (
              <p className="muted small">沒有執行中的 agent</p>
            ) : (
              <ul className="orch-list">
                {state.running.map((agent) => {
                  const tool = state.latestTool.get(agent.spanId);
                  return (
                    <li key={agent.spanId}>
                      <i className={`dot kind-${agent.kind}`} />
                      <b>{agentName(agent)}</b>
                      <span className="muted">{tool ? `${tool.name} ${baseName(tool.path)}` : '思考中'}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div className="orch-panel">
            <h2>事件（到目前時間）</h2>
            {state.events.length === 0 ? (
              <p className="muted small">還沒有事件</p>
            ) : (
              <ul className="orch-list orch-feed">
                {state.events.slice(0, 12).map((event, index) => (
                  <li key={`${event.name}-${event.timeMs}-${index}`}>
                    <span className="muted">{clock(event.timeMs)}</span> {eventText(event)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

const EVENT_LABELS: Record<string, string> = {
  'picr.finding.dropped': '行號檢查',
  'picr.finding.deduplicated': '去重',
  'picr.finding.verdict': '驗證',
  'picr.verify_agent.finding': '複核',
  'picr.discussion.judgment': '舊討論',
  'picr.finding': '最後',
};
const eventText = (event: EventView) =>
  `${EVENT_LABELS[event.name] ?? event.name} ${baseName(event.file)}${event.line === null ? '' : `:${event.line}`} → ${event.value}`;

function Lanes({ traceId, model, timeMs }: { traceId: string; model: Orchestration; timeMs: number }) {
  const queueHeight = model.queueRows === 0 ? 0 : model.queueRows * QUEUE_ROW_HEIGHT + 22;
  const height = queueHeight + model.lanes * LANE_HEIGHT + AXIS_HEIGHT;
  const left = (ms: number) => `${(ms / model.durationMs) * 100}%`;
  const width = (from: number, to: number) => `${(Math.max(to - from, 0) / model.durationMs) * 100}%`;
  const ticks: number[] = [];
  const tickStep = model.durationMs > 20 * 60_000 ? 300_000 : model.durationMs > 5 * 60_000 ? 60_000 : 30_000;
  for (let at = 0; at <= model.durationMs; at += tickStep) ticks.push(at);

  return (
    <div className="orch-panel">
      <h2>agent 編排（每列一個並行名額；斜線為排隊等待）</h2>
      <div className="orch-legend">
        {Object.keys(KIND_LABELS).map((kind) => (
          <span key={kind}>
            <i className={`dot kind-${kind}`} />
            {KIND_LABELS[kind]}
          </span>
        ))}
      </div>
      <div className="orch-lanes-wrap">
        <div className="orch-lanes" style={{ height }}>
          {queueHeight > 0 && (
            <span className="lane-name" style={{ top: 0 }}>
              排隊
            </span>
          )}
          {Array.from({ length: model.lanes }, (_, index) => (
            <div key={index} className="lane" style={{ top: queueHeight + index * LANE_HEIGHT }}>
              <span className="lane-name">名額 {index + 1}</span>
            </div>
          ))}
          {ticks.map((at) => (
            <span
              key={at}
              className="axis-tick"
              style={{ left: left(at), top: queueHeight + model.lanes * LANE_HEIGHT + 4 }}
            >
              {clock(at)}
            </span>
          ))}
          {model.agents.map((agent) => {
            const state = timeMs < agent.startMs ? 'future' : timeMs < agent.endMs ? 'run' : 'done';
            const fill = Math.min(Math.max((timeMs - agent.startMs) / Math.max(agent.endMs - agent.startMs, 1), 0), 1);
            const name = agentName(agent);
            const mark = agent.outcome === 'retried' ? ' ↻' : agent.outcome === 'failed' ? ' ✕' : '';
            return (
              <Fragment key={agent.spanId}>
                {agent.queueRow !== null && (
                  <div
                    className={`wait-bar ${timeMs >= agent.queuedMs ? 'on' : ''}`}
                    style={{
                      left: left(agent.queuedMs),
                      width: width(agent.queuedMs, agent.startMs),
                      top: 18 + agent.queueRow * QUEUE_ROW_HEIGHT,
                    }}
                    title={`${name} 等待 ${formatDuration(agent.startMs - agent.queuedMs)}`}
                  >
                    {name}
                  </div>
                )}
                <a
                  className={`agent-bar kind-${agent.kind} ${state} ${agent.outcome ?? ''}`}
                  href={routeHash({ page: 'agent', traceId, spanId: agent.spanId })}
                  style={{
                    left: left(agent.startMs),
                    width: width(agent.startMs, agent.endMs),
                    top: queueHeight + agent.lane * LANE_HEIGHT + 4,
                    ['--fill' as string]: `${fill * 100}%`,
                  }}
                  title={`${name}｜${formatDuration(agent.endMs - agent.startMs)}｜${agent.tools.length} 次工具${
                    agent.outcome === 'retried' ? '｜已重試' : agent.outcome === 'failed' ? '｜失敗' : ''
                  }`}
                >
                  <span>
                    {name}
                    {mark}
                  </span>
                </a>
              </Fragment>
            );
          })}
          <div
            className="orch-cursor"
            style={{ left: left(timeMs), height: queueHeight + model.lanes * LANE_HEIGHT }}
          />
        </div>
      </div>
      <p className="muted small">名額由起訖時間推算，追蹤資料沒有記錄實際名額。點橫條可看該 agent run 的對話。</p>
    </div>
  );
}

function Journey({ model, timeMs }: { model: Orchestration; timeMs: number }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  if (model.findings.length === 0) return <p className="muted small">這筆執行紀錄沒有 finding 事件。</p>;
  const step = (name: string) => model.steps.find((item) => item.name === name);
  const counts = (name: string) => {
    const found = step(name);
    if (found === undefined || found.after === null) return '';
    return found.before === null ? `→ ${found.after}` : `${found.before} → ${found.after}`;
  };
  const seen = (event: EventView | null): event is EventView => event !== null && event.timeMs <= timeMs;
  const reviewEnd = step('review_agents')?.endMs ?? 0;
  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <table className="orch-table">
      <thead>
        <tr>
          <th>Finding</th>
          <th>誰提出</th>
          <th>
            行號檢查<small>{counts('review_agents')}</small>
          </th>
          <th>去重</th>
          <th>
            驗證<small>{counts('verification')}</small>
          </th>
          <th>
            複核<small>{counts('verify_agent')}</small>
          </th>
          <th>最後</th>
        </tr>
      </thead>
      <tbody>
        {model.findings.map((row) => (
          <JourneyRow
            key={row.key}
            row={row}
            hasFocus={model.hasFocus}
            hasDedup={model.hasDedup}
            seen={seen}
            checked={timeMs >= reviewEnd}
            isOpen={open.has(row.key)}
            onToggle={() => toggle(row.key)}
            timeMs={timeMs}
          />
        ))}
      </tbody>
    </table>
  );
}

function JourneyRow(props: {
  row: FindingRow;
  hasFocus: boolean;
  hasDedup: boolean;
  seen: (event: EventView | null) => event is EventView;
  checked: boolean;
  isOpen: boolean;
  onToggle: () => void;
  timeMs: number;
}) {
  const { row, hasFocus, hasDedup, seen, checked, isOpen, onToggle } = props;
  const dropped = seen(row.dropped);
  const merged = seen(row.dedup) && row.dedup.outcome === 'merged';
  const rejected = seen(row.verdict) && row.verdict.value === 'rejected';
  const reasons = [row.verdict, row.decision]
    .filter(seen)
    .map((event) => `${event.name === 'picr.finding.verdict' ? '驗證' : '複核'}：${event.reason}`);
  const detail = [row.summary, ...reasons].filter((part) => part !== '').join('\n\n');
  return (
    <>
      <tr className={`orch-row ${dropped || merged || rejected ? 'gone' : ''}`} onClick={onToggle}>
        <td className="mono nowrap" title={row.summary}>
          {baseName(row.file)}
          {row.line === null ? '' : `:${row.line}`}
        </td>
        <td className={hasFocus ? '' : 'muted'}>
          {hasFocus ? row.focus : '未記錄'}
          {row.groupFocuses.length > 0 && seen(row.dedup) && (
            <small className="muted"> ＋{row.groupFocuses.join('、')}</small>
          )}
        </td>
        <td>
          {dropped ? (
            <>
              <span className="pill pill-bad">丟棄</span> <small className="muted">{row.dropped!.value}</small>
            </>
          ) : checked ? (
            <span className="pill pill-ok">通過</span>
          ) : null}
        </td>
        {hasDedup ? <td>{seen(row.dedup) && <DedupCell event={row.dedup} />}</td> : <td className="muted">未記錄</td>}
        <td>
          {seen(row.verdict) && (
            <span
              className={`pill ${row.verdict.value === 'confirmed' ? 'pill-ok' : row.verdict.value === 'rejected' ? 'pill-bad' : 'pill-mid'}`}
            >
              {row.verdict.value}
            </span>
          )}
        </td>
        <td>
          {seen(row.decision) && (
            <span className={`pill ${row.decision.value === 'keep' ? 'pill-ok' : 'pill-bad'}`}>
              {row.decision.value}
            </span>
          )}
        </td>
        <td>
          {seen(row.final) && (
            <>
              <span className="pill pill-sev">{row.final.value}</span>{' '}
              <small className="muted">{row.final.confidence}</small>
            </>
          )}
        </td>
      </tr>
      {isOpen && (
        <tr className="orch-detail">
          <td colSpan={7}>{detail === '' ? '沒有更多說明。' : detail}</td>
        </tr>
      )}
    </>
  );
}

function DedupCell({ event }: { event: EventView }) {
  const kind = event.outcome === 'kept' ? 'pill-ok' : event.outcome === 'merged' ? 'pill-bad' : 'pill-mid';
  const label =
    event.outcome === 'kept' && event.corroboration !== null ? `kept ×${event.corroboration}` : event.outcome;
  return (
    <>
      <span className={`pill ${kind}`}>{label}</span>
      {event.group !== null && <small className="muted"> 組 {event.group}</small>}
    </>
  );
}
