import { useEffect, useId, useMemo, useState } from 'react';
import { intervalName } from '../exercise/intervals';
import { useT } from '../i18n';
import { downloadText, isSessionStorageKey, loadSessions, summarize, toCsv } from '../log/session';
import type { Session } from '../types';
import './SessionSummary.css';

type Props = {
  session: Session;
  onClear: () => void;
  saveFailed: boolean;
  onRetrySave: () => void;
};

const fmt = (x: number, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '—');
const pct = (x: number) => (Number.isFinite(x) ? `${(x * 100).toFixed(0)}%` : '—');

export function SessionSummary({ session, onClear, saveFailed, onRetrySave }: Props) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const detailId = useId();
  const s = useMemo(() => summarize(session), [session]);
  const [historyRevision, setHistoryRevision] = useState(0);
  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (isSessionStorageKey(event.key)) setHistoryRevision((n) => n + 1);
    };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);
  const { history, histN } = useMemo(() => {
    const saved = loadSessions();
    if (!saved) return { history: null, histN: 0 };
    // The current session can have results that have not reached storage.
    const history = session.results.length
      ? [...saved.filter((x) => x.sessionId !== session.sessionId), session]
      : saved;
    return { history, histN: history.reduce((n, x) => n + x.results.length, 0) };
  }, [session, historyRevision, saveFailed]);

  return (
    <section className="session-disclosure">
      <button className="session-disclosure__head" type="button" aria-expanded={expanded} aria-controls={detailId}
        onClick={() => setExpanded((open) => !open)}>
        <svg className="session-disclosure__icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M4 19.5h16M6 16v-4m6 4V5m6 11V9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        <span>{t.sessionData}</span>
        <small>{t.sessionResultCount(s.n)}</small>
        <svg className="session-disclosure__arrow" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="m3.5 6 4.5 4.5L12.5 6" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <div className="session-disclosure__body" id={detailId} hidden={!expanded}>
        <div className="session-disclosure__id">{t.session} <code>{session.sessionId}</code></div>
        <dl className="session-disclosure__stats">
          <div><dt>{t.count}</dt><dd>{s.n}</dd></div>
          <div><dt>{t.inTuneRate}</dt><dd>{pct(s.inTuneRate)}</dd></div>
          <div><dt>{t.retries}</dt><dd>{s.retries}</dd></div>
          <div><dt>{t.absCents}</dt><dd>{fmt(s.meanAbsCents)} / {fmt(s.medianAbsCents)}</dd></div>
          <div><dt>{t.noLock}</dt><dd>{s.noLock}</dd></div>
          <div><dt>{t.octaveErrors}</dt><dd>{s.octaveErrors}</dd></div>
        </dl>
        {s.byInterval.length > 0 && <p className="session-disclosure__breakdown">
          <b>{t.byInterval}</b> {s.byInterval.map((g) => `${intervalName(g.semitones, t)} ${fmt(g.meanAbsCents)} (n=${g.n})`).join(' · ')}
        </p>}
        {s.byAssist.length > 0 && <p className="session-disclosure__breakdown">
          <b>{t.byAssist}</b> {s.byAssist.map((g) => `${t.assistNames[g.assist]} ${fmt(g.meanAbsCents)} (n=${g.n})`).join(' · ')}
        </p>}
        <div className="session-disclosure__actions">
          <button type="button" disabled={!s.n} onClick={() => downloadText(`singback-${session.sessionId}.csv`, toCsv([session]))}>
            {t.exportSession}
          </button>
          <button type="button" disabled={!histN} onClick={() => { if (history) downloadText(`singback-all-${session.date}.csv`, toCsv(history)); }}>
            {t.exportAll(history?.length ?? 0, histN)}
          </button>
          <button type="button" className="session-disclosure__clear" disabled={!histN}
            onClick={() => { if (history && window.confirm(t.clearConfirm(history.length, histN))) onClear(); }}>
            {t.clearHistory}
          </button>
        </div>
      </div>
      {saveFailed && <p className="session-disclosure__warning" role="alert">
        {t.sessionSaveFailed}{' '}<button type="button" onClick={onRetrySave}>{t.retrySave}</button>
      </p>}
      {history === null && <p className="session-disclosure__warning" role="status">{t.historyUnavailable}</p>}
    </section>
  );
}
