import { useT, type Lang } from '../i18n';
import { StudioIcon, StudioMark } from './StudioIcon';

type Stage = 'mic' | 'range' | 'train';

export function StudioHeader({ lang, onLang, screen }: { lang: Lang; onLang: (lang: Lang) => void; screen: Stage }) {
  const t = useT();
  const stages = [['mic', t.stageMic], ['range', t.stageRange], ['train', t.stagePractice]] as const;
  const current = stages.findIndex(([id]) => id === screen);
  return <>
    <header className="studio-header">
      <div className="studio-wordmark" aria-label={t.title}><StudioMark /><span>Sing-Back</span></div>
      <div className="studio-header-tools">
        <span className="studio-headphones"><StudioIcon name="headphones" size={17}/>{t.headphones}</span>
        <div className="studio-lang" aria-label={lang === 'zh' ? '语言' : 'Language'} role="group">
          <button lang="en" disabled={lang === 'en'} onClick={() => onLang('en')}>EN</button>
          <button lang="zh-CN" disabled={lang === 'zh'} onClick={() => onLang('zh')}>中文</button>
        </div>
      </div>
    </header>
    <ol className="studio-stages" aria-label={t.stagesLabel}>
      {stages.map(([id, label], index) => <li key={id} aria-current={id === screen ? 'step' : undefined} data-complete={index < current || undefined}>
        <span className="stage-mark" aria-hidden="true">{index < current ? <StudioIcon name="check" size={12}/> : index + 1}</span>{label}
      </li>)}
    </ol>
  </>;
}

type SetupProps = {
  pianoStatus: 'loading' | 'ready' | 'error';
  starting: boolean;
  error: string | null;
  onStart: () => void;
  onRetry: () => void;
};

export function MicSetup({ pianoStatus, starting, error, onStart, onRetry }: SetupProps) {
  const t = useT();
  const guide = [
    { icon: 'keys', title: t.guideListen, text: t.guideListenDetail },
    { icon: 'mic', title: t.guideSing, text: t.guideSingDetail },
    { icon: 'pitch', title: t.guideCompare, text: t.guideCompareDetail },
  ] as const;
  return <main className="studio-setup">
    <section className="mic-intro" aria-labelledby="mic-title">
      <h1 id="mic-title" className="studio-title">{t.micHeading}</h1>
      <p className="mic-intro-copy">{t.intro}</p>
      <button className="mic-primary" onClick={onStart} disabled={pianoStatus !== 'ready' || starting}>
        <StudioIcon name="mic" size={19}/>{starting ? t.startingMic : t.startMic}
      </button>
      <div className="mic-readiness" role="status" data-status={pianoStatus}>
        <span aria-hidden="true"/>{pianoStatus === 'ready' ? t.pianoReady : pianoStatus === 'error' ? t.pianoFailed : t.pianoLoading}
        {pianoStatus === 'error' && <button onClick={onRetry}>{t.retryPiano}</button>}
      </div>
      {error && <p className="studio-alert" role="alert">{error}</p>}
    </section>
    <section className="studio-guide" aria-labelledby="guide-title">
      <h2 id="guide-title">{t.sessionGuide}</h2>
      <ol>{guide.map(item => <li key={item.icon}>
        <span aria-hidden="true" className="guide-icon"><StudioIcon name={item.icon} size={23}/></span>
        <div><h3>{item.title}</h3><p>{item.text}</p></div>
      </li>)}</ol>
    </section>
    <p className="studio-privacy"><StudioIcon name="lock" size={15}/>{t.devicePrivacy}</p>
  </main>;
}
