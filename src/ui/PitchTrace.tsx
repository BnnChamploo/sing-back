import { useRef } from 'react';
import type { CaptureFormat } from '../audio/mic';
import { noteName } from '../audio/pitch';
import { CONFIG } from '../config';
import type { FlowState } from '../exercise/flow';
import { useT } from '../i18n';
import { downloadText } from '../log/session';
import type { LockResult, PitchFrame } from '../types';
import { createTraceRecorder, type TraceMetaBase } from './pitchTraceModel';

type Props = {
  capture: CaptureFormat | null;
  frame: PitchFrame | null;
  low: number;
  high: number;
  flow: FlowState;
  exportMeta?: () => TraceMetaBase;
};

const W = 800;
const TOTAL_H = 228;
const PAD_L = 38;
const PAD_R = 14;
const PAD_T = 24;
const PAD_B = 22;
const PLOT_W = W - PAD_L - PAD_R;
const PLOT_H = TOTAL_H - PAD_T - PAD_B;

const GRADE_COLOR: Record<LockResult['grade'], string> = {
  inTune: '#2e7d32',
  close: '#ef6c00',
  off: '#c62828',
  noLock: '#757575',
};

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
const fmtSigned = (c: number) => `${c >= 0 ? '+' : ''}${Math.round(c)}¢`;

export function PitchTrace({ capture, frame, low, high, flow, exportMeta }: Props) {
  const t = useT();
  const recorderRef = useRef<ReturnType<typeof createTraceRecorder> | null>(null);
  if (!recorderRef.current) recorderRef.current = createTraceRecorder(capture);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const { hasTrial, isFrozen, trialHist, idleHist, spans } = recorderRef.current.update(frame, flow, exportMeta);

  const now = frame?.timeMs ?? 0;
  const shown = hasTrial ? trialHist : idleHist.filter((p) => p.t >= now - CONFIG.traceMs);
  const firstPointT = trialHist[0]?.t ?? spans[0]?.startMs ?? 0;
  const lastPointT = trialHist.length
    ? trialHist[trialHist.length - 1].t
    : (spans[spans.length - 1]?.endMs ?? firstPointT);
  const tMin = hasTrial ? Math.min(firstPointT, spans[0]?.startMs ?? firstPointT) : now - CONFIG.traceMs;
  const rawTMax = hasTrial ? Math.max(lastPointT, spans[spans.length - 1]?.endMs ?? lastPointT) + 120 : now;
  const tMax = Math.max(tMin + (hasTrial ? 2000 : CONFIG.traceMs), rawTMax);
  const spanMs = tMax - tMin;

  const xOf = (tMs: number) => PAD_L + ((Math.max(tMin, Math.min(tMax, tMs)) - tMin) / spanMs) * PLOT_W;
  const yOf = (m: number) => PAD_T + PLOT_H - ((Math.max(low, Math.min(high, m)) - low) / (high - low)) * PLOT_H;

  const midiTicks: number[] = [];
  for (let m = Math.ceil(low); m <= high; m++) midiTicks.push(m);
  const labelledMidi = (m: number) => [0, 4, 7].includes(((m % 12) + 12) % 12); // Label C, E and G.

  const spanSec = spanMs / 1000;
  // A suspended tab can resume hours after its listening timer was due.
  const tickStepSec = spanSec <= 5 ? 0.5 : spanSec <= 12 ? 1 : Math.ceil(spanSec / 12);
  const timeTicks: { x: number; label: string }[] = [];
  if (hasTrial) {
    for (let s = 0; s <= spanSec + 1e-6; s += tickStepSec) {
      timeTicks.push({ x: xOf(tMin + s * 1000), label: `${Number.isInteger(s) ? s : s.toFixed(1)}s` });
    }
  } else {
    for (let s = -Math.floor(CONFIG.traceMs / 1000); s <= 0; s += 1) {
      timeTicks.push({ x: xOf(now + s * 1000), label: `${s}s` });
    }
  }

  const summaryParts = flow.targets.map((tg, i) => {
    const r = flow.results[i];
    const prefix = flow.targets.length > 1 ? `${i + 1}.` : '';
    if (!r) return `${prefix}${noteName(tg.targetMidi)}`;
    const cStr = Number.isFinite(r.cents) ? ` ${fmtSigned(r.cents)}` : '';
    return `${prefix}${noteName(tg.targetMidi)}${cStr} (${t.grade[r.grade]})`;
  });
  const headerText = hasTrial
    ? `${summaryParts.join('  ·  ')}   [${isFrozen ? t.traceFrozen : t.traceLive}]`
    : `${t.phase.idle} [${t.traceLive}]`;

  const firstListenStart = spans[0]?.startMs ?? null;
  const refEndMs = firstListenStart ?? (hasTrial && flow.phase !== 'listening' ? rawTMax : null);
  const canExport = hasTrial || idleHist.length > 0;

  function exportJson() {
    const doc = recorderRef.current!.buildExportDoc(flow, exportMeta);
    downloadText(`singback-trace-${stamp()}.json`, JSON.stringify(doc, null, 1), 'application/json;charset=utf-8');
  }

  function exportSvg() {
    const svg = svgRef.current;
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(W));
    clone.setAttribute('height', String(TOTAL_H));
    clone.removeAttribute('style');
    downloadText(`singback-trace-${stamp()}.svg`, new XMLSerializer().serializeToString(clone), 'image/svg+xml;charset=utf-8');
  }

  return (
    <div style={{ marginTop: 8 }}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${TOTAL_H}`}
        width="100%"
        style={{ display: 'block', background: '#fff', border: '1px solid #ddd', borderRadius: 4 }}
      >
        <rect x={0} y={0} width={W} height={TOTAL_H} fill="#ffffff" />
        <text x={PAD_L} y={16} fontSize={11} fontFamily="system-ui, sans-serif" fill="#333" fontWeight={600}>
          {headerText}
        </text>

        <rect x={PAD_L} y={PAD_T} width={PLOT_W} height={PLOT_H} fill="#fafafa" stroke="#ddd" strokeWidth={1} />

        {/* The reference band includes the gap before listening starts. */}
        {hasTrial && refEndMs != null && refEndMs > tMin && (
          <g>
            <rect
              x={PAD_L}
              y={PAD_T}
              width={Math.max(0, xOf(refEndMs) - PAD_L)}
              height={PLOT_H}
              fill="#f1f3f5"
            />
            <text x={PAD_L + 5} y={PAD_T + 13} fontSize={10} fontFamily="system-ui, sans-serif" fill="#64748b">
              {t.traceRef}
            </text>
          </g>
        )}

        {midiTicks.map((m) => (
          <g key={m}>
            <line
              x1={PAD_L}
              x2={PAD_L + PLOT_W}
              y1={yOf(m)}
              y2={yOf(m)}
              stroke={m % 12 === 0 ? '#bbb' : labelledMidi(m) ? '#ddd' : '#efefef'}
              strokeWidth={1}
            />
            {labelledMidi(m) && (
              <text
                x={PAD_L - 5}
                y={yOf(m) + 3.5}
                textAnchor="end"
                fontSize={10}
                fontFamily="system-ui, sans-serif"
                fontWeight={m % 12 === 0 ? 700 : 400}
                fill={m % 12 === 0 ? '#444' : '#888'}
              >
                {noteName(m)}
              </text>
            )}
          </g>
        ))}

        {spans.map((sp) => {
          const x1 = xOf(sp.startMs);
          const x2 = xOf(isFrozen || sp.result ? sp.endMs : Math.max(sp.endMs, rawTMax));
          const yTarget = yOf(sp.targetMidi);
          const color = sp.result ? GRADE_COLOR[sp.result.grade] : '#2e7d32';
          const tag =
            (flow.targets.length > 1 ? `#${sp.noteIndex + 1} ` : '')
            + noteName(sp.targetMidi)
            + (sp.result && Number.isFinite(sp.result.cents) ? ` ${fmtSigned(sp.result.cents)}` : '');
          return (
            <g key={sp.noteIndex}>
              <line x1={x1} x2={x1} y1={PAD_T} y2={PAD_T + PLOT_H} stroke="#cbd5e1" strokeWidth={1} strokeDasharray="3 3" />
              <line x1={x1} x2={Math.max(x1 + 6, x2)} y1={yTarget} y2={yTarget} stroke="#2e7d32" strokeWidth={2} strokeDasharray="6 4" />
              <text x={x1 + 4} y={PAD_T + 13} fontSize={10} fontFamily="system-ui, sans-serif" fontWeight={600} fill={color}>
                {tag}
              </text>
              {sp.lockMs != null && sp.result && sp.result.grade !== 'noLock' && (
                <line
                  x1={xOf(sp.lockMs)}
                  x2={xOf(sp.lockMs)}
                  y1={PAD_T}
                  y2={PAD_T + PLOT_H}
                  stroke={color}
                  strokeWidth={1.5}
                  strokeDasharray="4 2"
                  opacity={0.85}
                />
              )}
            </g>
          );
        })}

        {shown.map((p) => p.m != null && (
          <circle
            key={p.t}
            cx={xOf(p.t)}
            cy={yOf(p.m)}
            r={2.6}
            fill={p.m < low || p.m > high ? '#c62828' : '#1565c0'}
          />
        ))}

        {timeTicks.map((tk) => (
          <g key={tk.label}>
            <line x1={tk.x} x2={tk.x} y1={PAD_T + PLOT_H} y2={PAD_T + PLOT_H + 4} stroke="#999" strokeWidth={1} />
            <text
              x={tk.x}
              y={PAD_T + PLOT_H + 15}
              textAnchor="middle"
              fontSize={10}
              fontFamily="system-ui, sans-serif"
              fill="#666"
            >
              {tk.label}
            </text>
          </g>
        ))}
      </svg>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4, fontSize: 12, color: '#666', flexWrap: 'wrap' }}>
        <button onClick={exportJson} disabled={!canExport}>{t.traceExportJson}</button>
        <button onClick={exportSvg} disabled={!canExport}>{t.traceExportSvg}</button>
        <span>{t.traceExportHint(CONFIG.traceExportMs / 1000)}</span>
      </div>
    </div>
  );
}
