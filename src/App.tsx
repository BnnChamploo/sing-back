import { useCallback, useEffect, useRef, useState } from 'react';
import { CONFIG } from './config';
import { openMic, type Mic } from './audio/mic';
import { noteName } from './audio/pitch';
import * as piano from './audio/piano';
import { usePitch } from './audio/usePitch';
import { useExerciseFlow } from './exercise/flow';
import { makeInterval, makePhrase, makeSingle, retryOf, type Range } from './exercise/generator';
import type { IntervalDirection, IntervalSet } from './exercise/intervals';
import { LangContext, dicts, loadLang, saveLang, type Lang } from './i18n';
import { addResult, clearSessions, loadRange, newSession, saveRange, saveSession } from './log/session';
import type { Assist, LockResult, Session, Target } from './types';
import { ExerciseBar, type ExerciseKind } from './ui/ExerciseBar';
import { Keyboard } from './ui/Keyboard';
import { defaultView, OCTAVE, offsetForCue, offsetView } from './ui/keyboardView';
import { KEY_OFFSETS, keyLabels } from './ui/keymap';
import { PitchMeter } from './ui/PitchMeter';
import { PitchTrace } from './ui/PitchTrace';
import { RangeSetup } from './ui/RangeSetup';
import { SessionSummary } from './ui/SessionSummary';
import { MicSetup, StudioHeader } from './ui/StudioShell';
import { StudioIcon } from './ui/StudioIcon';
import './studio.css';

type Screen = 'mic' | 'range' | 'train';

const DEBUG = new URLSearchParams(window.location.search).get('debug') === '1';

export default function App() {
  const [lang, setLang] = useState<Lang>(() => loadLang());
  const t = dicts[lang];
  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.title = dicts[lang].title;
  }, [lang]);
  const [screen, setScreen] = useState<Screen>('mic');
  const [pianoStatus, setPianoStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [startingMic, setStartingMic] = useState(false);
  const [mic, setMic] = useState<Mic | null>(null);
  const [micErr, setMicErr] = useState<string | null>(null);
  const mounted = useRef(false);
  const micRequested = useRef(false);
  const activeMic = useRef<Mic | null>(null);
  const [range, setRange] = useState<Range | null>(() => loadRange());
  const [session, setSession] = useState<Session | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const [sessionSaveFailed, setSessionSaveFailed] = useState(false);
  const [rangeSaveFailed, setRangeSaveFailed] = useState(false);
  const [clearFailed, setClearFailed] = useState(false);
  const [pressed, setPressed] = useState<Set<number>>(new Set());
  const [exercise, setExercise] = useState<ExerciseKind>('single');
  const [auto, setAuto] = useState(false);
  const [ignoreOctave, setIgnoreOctave] = useState(false);
  const [assist, setAssist] = useState<Assist>('both');
  const [intervalSet, setIntervalSet] = useState<IntervalSet>('scale');
  const [intervalDir, setIntervalDir] = useState<IntervalDirection>('asc');
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const [tooNarrow, setTooNarrow] = useState(false);
  const [phraseNotes, setPhraseNotes] = useState<number[]>([]);

  const t0 = useRef(performance.now());
  const now = useCallback(() => performance.now() - t0.current, []);
  const autoTimer = useRef<number | null>(null);
  const autoNextRef = useRef<() => void>(() => {});
  // Capture settings when the trial starts so later UI changes cannot alter its export.
  const trialMetaRef = useRef<Record<string, unknown> | null>(null);

  function loadPiano() {
    setPianoStatus('loading');
    piano.load().then(
      () => { if (mounted.current) setPianoStatus('ready'); },
      () => { if (mounted.current) setPianoStatus('error'); },
    );
  }

  useEffect(() => {
    mounted.current = true;
    loadPiano();
    return () => {
      mounted.current = false;
      activeMic.current?.stop();
      activeMic.current = null;
      if (autoTimer.current != null) clearTimeout(autoTimer.current);
    };
  }, []);

  function pressKey(midi: number, durMs: number) {
    piano.press(midi, durMs);
    setPressed((s) => new Set(s).add(midi));
    window.setTimeout(() => setPressed((s) => { const n = new Set(s); n.delete(midi); return n; }), durMs);
  }

  const onResult = (tg: Target, r: LockResult) => {
    if (!sessionRef.current) return;
    const next = addResult(sessionRef.current, tg, r);
    sessionRef.current = next;
    setSession(next);
    setSessionSaveFailed(!saveSession(next));
  };

  // Read settings when the auto-next timer fires.
  const onDone = (targets: Target[]) => {
    if (auto && range && exercise !== 'phrase' && targets[0]?.exercise !== 'phrase') {
      clearAutoTimer();
      autoTimer.current = window.setTimeout(() => autoNextRef.current(), CONFIG.autoNextDelayMs);
    }
  };

  const flow = useExerciseFlow({ pressKey, now, ignoreOctave, onResult, onDone });
  const { frame, clearFrame } = usePitch(mic, now, flow.onFrame);

  const homeView = range ? defaultView(range) : { low: CONFIG.defaultKeyboardLow, high: CONFIG.defaultKeyboardHigh };
  const kb = offsetView(homeView, keyboardOffset);
  function moveKeyboard(semitones: number) {
    setKeyboardOffset((offset) => offsetView(homeView, offset + semitones).low - homeView.low);
  }

  function clearAutoTimer() {
    if (autoTimer.current) { clearTimeout(autoTimer.current); autoTimer.current = null; }
  }

  function startTrial(targets: Target[], isRetry = false) {
    if (!targets.length || !range || !session) return;
    const prev = trialMetaRef.current;
    trialMetaRef.current = {
      sessionId: session.sessionId,
      range,
      keyboard: kb,
      exercise: targets[0].exercise,
      ignoreOctave,
      assist: targets[0].exercise === 'interval' ? (targets[0].assist ?? assist) : assist,
      intervalSet: isRetry && prev?.intervalSet ? prev.intervalSet : intervalSet,
      intervalDir: isRetry && prev?.intervalDir ? prev.intervalDir : intervalDir,
    };
    flow.start(targets);
  }

  function startNext(r: Range, kind: ExerciseKind) {
    if (kind === 'phrase') return;
    clearAutoTimer();
    const tg = kind === 'single' ? makeSingle(r) : makeInterval(r, assist, intervalSet, intervalDir);
    setTooNarrow(!tg);
    if (!tg) { setAuto(false); return; }
    startTrial([tg]);
  }

  autoNextRef.current = () => {
    if (auto && range && exercise !== 'phrase') startNext(range, exercise);
  };

  function stop() {
    clearAutoTimer();
    setAuto(false);
    flow.cancel();
  }

  const last = flow.state;
  const retryTarget =
    !flow.busy && !auto && last.targets.length === 1 && last.results.length === 1
    && last.targets[0].exercise !== 'phrase' && last.targets[0].exercise === exercise
      ? last.targets[0]
      : null;
  function retry() {
    if (!retryTarget) return;
    clearAutoTimer();
    startTrial([retryOf(retryTarget)], true);
  }

  async function startMic() {
    if (pianoStatus !== 'ready' || micRequested.current) return;
    micRequested.current = true;
    setStartingMic(true);
    setMicErr(null);
    try {
      await piano.unlock();
      if (!mounted.current) return;
      const input = await openMic();
      if (!mounted.current) { input.stop(); return; }
      activeMic.current = input;
      setMic(input);
      setScreen(range ? 'train' : 'range');
      if (range) beginSession(range);
    } catch (e) {
      micRequested.current = false;
      if (mounted.current) setMicErr(String(e));
    } finally {
      if (mounted.current) setStartingMic(false);
    }
  }

  function beginSession(r: Range) {
    t0.current = performance.now();
    clearFrame();
    const next = newSession(r.low, r.high);
    sessionRef.current = next;
    setSession(next);
    setSessionSaveFailed(false);
  }

  function retrySave() {
    if (sessionRef.current) setSessionSaveFailed(!saveSession(sessionRef.current));
  }

  function onRangeDone(r: Range) {
    setRangeSaveFailed(!saveRange(r));
    setRange(r);
    setKeyboardOffset(0);
    setTooNarrow(false);
    beginSession(r);
    setScreen('train');
  }

  function clearHistory() {
    if (!range) return;
    const cleared = clearSessions();
    setClearFailed(!cleared);
    if (!cleared) return;
    stop();
    trialMetaRef.current = null;
    flow.clear();
    beginSession(range);
  }

  function resetRange() {
    if (sessionSaveFailed && !window.confirm(t.resetUnsaved)) return;
    stop();
    trialMetaRef.current = null;
    flow.clear();
    setScreen('range');
  }

  function onKeyPress(midi: number) {
    if (flow.busy || !range) return;
    if (exercise === 'single') {
      clearAutoTimer();
      startTrial([makeSingle(range, midi)]);
    } else if (exercise === 'phrase') {
      pressKey(midi, CONFIG.referenceMs);
      setPhraseNotes((p) => (p.length < CONFIG.phraseMaxNotes ? [...p, midi] : p));
    } else pressKey(midi, CONFIG.referenceMs);
  }

  function singPhrase() {
    if (!range || !phraseNotes.length) return;
    startTrial(makePhrase(range, phraseNotes));
    setPhraseNotes([]);
  }

  const keyBase = kb.low;
  const canPanLeft = kb.low > CONFIG.keyboardMinMidi;
  const canPanRight = kb.high < CONFIG.keyboardMaxMidi;

  const keysRef = useRef({ onKeyPress, next: () => {}, retry });
  keysRef.current = {
    onKeyPress,
    next: () => { if (!flow.busy && range) startNext(range, exercise); },
    retry,
  };
  useEffect(() => {
    if (screen !== 'train') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest('input, select, textarea, [role="combobox"], [role="listbox"]')) return;
      if (e.key === ' ' || e.key === 'Enter') {
        // Let focused controls handle their native activation keys.
        if (el?.tagName === 'BUTTON' && !el.classList.contains('kb-key')) return;
        e.preventDefault();
        if (e.key === ' ') keysRef.current.next();
        else keysRef.current.retry();
        return;
      }
      const off = KEY_OFFSETS[e.key.toLowerCase()];
      if (off == null) return;
      e.preventDefault();
      keysRef.current.onKeyPress(keyBase + off);
    };
    // Release pointer focus so Space can start the next trial after a button click.
    // Keyboard activation keeps focus for Tab navigation.
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (e.detail > 0 && !target?.closest('[role="combobox"], [role="listbox"]')) target?.closest('button')?.blur();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('click', onClick);
    };
  }, [screen, keyBase]);

  const { phase } = flow.state;
  const target = flow.target;
  const listening = phase === 'listening';
  const meterTarget = listening || phase === 'result' || phase === 'answer' ? target?.targetMidi ?? null : null;
  const showResult = phase === 'result' || phase === 'answer' || (phase === 'idle' && target?.exercise !== 'phrase');
  const cue = listening && target?.exercise === 'phrase' ? target.targetMidi : null;
  useEffect(() => {
    if (cue == null) return;
    setKeyboardOffset((offset) => offsetForCue(homeView, offset, cue));
  }, [cue, homeView.low]);

  function switchLang(l: Lang) { setLang(l); saveLang(l); }

  return (
    <LangContext.Provider value={lang}>
      <div className="studio-page" data-screen={screen}>
        <StudioHeader lang={lang} onLang={switchLang} screen={screen}/>

        {screen === 'mic' && (
          <MicSetup pianoStatus={pianoStatus} starting={startingMic} error={micErr} onStart={startMic} onRetry={loadPiano}/>
        )}

        {screen === 'range' && (
          <main><RangeSetup frame={frame} initial={range} onDone={onRangeDone} /></main>
        )}

        {screen === 'train' && range && session && (
          <main className="studio-practice">
            <div className="studio-practice-heading">
              <h1 className="studio-title">{t.practiceHeading}</h1>
              <div className="studio-range-chip">
                <span>{t.rangeLabel(noteName(range.low), noteName(range.high))}</span>
                <button onClick={resetRange} disabled={flow.busy} title={t.resetRange} aria-label={t.resetRange}><StudioIcon name="range" size={16}/></button>
              </div>
            </div>
            {rangeSaveFailed && <p role="status">{t.rangeSaveFailed}</p>}

            <ExerciseBar
              exercise={exercise}
              setExercise={(e) => { setExercise(e); setPhraseNotes([]); setTooNarrow(false); trialMetaRef.current = null; flow.clear(); }}
              auto={auto} setAuto={(v) => { setAuto(v); if (!v) clearAutoTimer(); else if (!flow.busy) startNext(range, exercise); }}
              ignoreOctave={ignoreOctave} setIgnoreOctave={setIgnoreOctave}
              assist={assist} setAssist={setAssist}
              intervalSet={intervalSet} setIntervalSet={(s) => { setIntervalSet(s); setTooNarrow(false); }}
              intervalDir={intervalDir} setIntervalDir={setIntervalDir}
              tooNarrow={tooNarrow}
              flow={flow.state}
              range={range}
              onNext={() => startNext(range, exercise)}
              onRetry={retryTarget ? retry : null}
              onStop={stop}
              phraseNotes={phraseNotes}
              onPhraseClear={() => setPhraseNotes([])}
              onPhraseSing={singPhrase}
            />

            <section className="studio-instrument" aria-labelledby="piano-title">
              <div className="instrument-heading">
                <h2 id="piano-title"><StudioIcon name="keys" size={19}/>{t.pianoHeading}</h2>
                <div className="instrument-actions">
                  <span className="instrument-span">{noteName(kb.low)}–{noteName(kb.high)}</span>
                  {keyboardOffset !== 0 && <button className="octave-reset" onClick={() => setKeyboardOffset(0)}>{t.panReset}</button>}
                  <span className="octave-caption">{t.studioOctave}</span>
                  <button className="kb-pan" onClick={() => moveKeyboard(-OCTAVE)}
                    disabled={!canPanLeft} aria-label={t.panLeft} title={t.panLeft}>
                    <StudioIcon name="left" size={15}/>
                  </button>
                  <button className="kb-pan" onClick={() => moveKeyboard(OCTAVE)}
                    disabled={!canPanRight} aria-label={t.panRight} title={t.panRight}>
                    <StudioIcon name="right" size={15}/>
                  </button>
                </div>
              </div>
              <Keyboard low={kb.low} high={kb.high} pressed={pressed} labels={keyLabels(keyBase)}
                range={range} cue={cue} onPress={onKeyPress} onShift={moveKeyboard}
                canShiftLeft={canPanLeft} canShiftRight={canPanRight}
                shiftLeftLabel={t.panSemitoneLeft} shiftRightLabel={t.panSemitoneRight}/>
              <p className="studio-key-hint">{t.shortKeyboardHint}</p>
            </section>

            <PitchMeter
              frame={frame}
              targetMidi={meterTarget}
              ignoreOctave={ignoreOctave}
              result={showResult ? flow.result : null}
              debug={DEBUG}
              peek={DEBUG && listening ? flow.peek() : null}
            />
            {DEBUG && (
              <PitchTrace
                key={session.sessionId}
                capture={mic}
                frame={frame}
                low={Math.min(kb.low, range.low) - 5}
                high={Math.max(kb.high, range.high) + 5}
                flow={flow.state}
                exportMeta={() => (flow.state.targets.length > 0 && trialMetaRef.current
                  ? {
                      ...trialMetaRef.current,
                      currentTargets: flow.state.targets,
                      currentResults: flow.state.results,
                    }
                  : {
                      sessionId: session.sessionId,
                      range,
                      keyboard: kb,
                      exercise,
                      ignoreOctave,
                      assist,
                      intervalSet,
                      intervalDir,
                      currentTargets: flow.state.targets,
                      currentResults: flow.state.results,
                    })}
              />
            )}

            <SessionSummary session={session} onClear={clearHistory} saveFailed={sessionSaveFailed} onRetrySave={retrySave} />
            {clearFailed && <p role="alert">{t.clearFailed}</p>}
          </main>
        )}
      </div>
    </LangContext.Provider>
  );
}
