import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import D from './diagnosis.js';
import './index.css';
import StrafeTester from './testers/StrafeTester.jsx';
import PollingTester from './testers/PollingTester.jsx';
import AimTester from './testers/AimTester.jsx';

const DEFAULTS = { game: 'valorant', dpi: '800', sens: '0.35', grip: 'claw', weight: 'standard', polling: 1000, keyboard: 'hall', symptoms: [] };
const STORE = 'gear-diag-v2';

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) || 'null');
    return v ? { ...DEFAULTS, ...v } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

/* ---------- 공통 UI ---------- */
function Options({ value, onChange, options, cols, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid border-l border-t border-line" style={{ gridTemplateColumns: `repeat(${cols || options.length}, minmax(0,1fr))` }}>
      {options.map(([v, l, sub]) => {
        const on = v === value;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(v)}
            className={`flex min-h-[48px] flex-col items-center justify-center border-b border-r border-line px-2 py-2 text-[14px] transition-colors focus-visible:z-10 focus-visible:outline focus-visible:outline-1 focus-visible:outline-ink ${
              on ? 'bg-ink text-bg' : 'text-ink/70 hover:bg-surface hover:text-ink'
            }`}
          >
            <span>{l}</span>
            {sub && <span className={`mt-0.5 font-mono text-[11px] ${on ? 'text-bg/60' : 'text-dim'}`}>{sub}</span>}
          </button>
        );
      })}
    </div>
  );
}

function Label({ children, aside }) {
  return (
    <div className="mb-2.5 flex items-baseline justify-between">
      <span className="text-[13px] text-dim">{children}</span>
      {aside && <span className="font-mono text-[11px] text-dim">{aside}</span>}
    </div>
  );
}

function NumField({ id, label, value, onChange, step, ok, suffix }) {
  return (
    <label htmlFor={id} className="block">
      <Label>{label}</Label>
      <div className={`flex h-14 items-center border bg-surface px-4 transition-colors focus-within:border-ink/60 ${ok ? 'border-line' : 'border-ink/40'}`}>
        <input id={id} type="number" inputMode="decimal" step={step} value={value} onChange={(e) => onChange(e.target.value)} className="w-full bg-transparent font-mono text-[20px] text-ink outline-none" />
        {suffix && <span className="font-mono text-[12px] text-dim">{suffix}</span>}
      </div>
    </label>
  );
}

/* ---------- 위저드 ---------- */
const STEPS = ['종목 & 감도', '하드웨어 스펙', '교전 증상'];

function Wizard({ s, set, onDone }) {
  const [step, setStep] = useState(0);
  const dpiN = parseFloat(s.dpi);
  const sensN = parseFloat(s.sens);
  const ok1 = dpiN >= 50 && dpiN <= 32000 && sensN > 0 && sensN < 100;
  const edpi = ok1 ? D.calcEdpi(dpiN, sensN) : null;
  const pro = D.proEdpiRange(s.game);

  const next = () => (step < 2 ? setStep(step + 1) : onDone());
  const canNext = step !== 0 || ok1;

  return (
    <div className="mx-auto w-full max-w-[560px] px-5 pb-24 pt-[min(12vh,96px)]">
      <div className="mb-10">
        <div className="flex items-baseline justify-between font-mono text-[12px] text-dim">
          <span>STEP {step + 1} / 3</span>
          <span>{STEPS[step]}</span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-1.5">
          {STEPS.map((_, i) => (
            <div key={i} className={`h-px ${i <= step ? 'bg-ink' : 'bg-line'}`} />
          ))}
        </div>
      </div>

      <form
        key={step}
        className="step-in"
        onSubmit={(e) => {
          e.preventDefault();
          if (canNext) next();
        }}
      >
        {step === 0 && (
          <div className="space-y-8">
            <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.01em] text-ink">주력 종목과 현재 감도</h1>
            <div>
              <Label>종목</Label>
              <Options label="종목" value={s.game} onChange={(v) => set({ game: v })} options={[['valorant', 'VALORANT'], ['cs2', 'CS2']]} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <NumField id="dpi" label="마우스 DPI" value={s.dpi} onChange={(v) => set({ dpi: v })} step="50" ok={dpiN >= 50 && dpiN <= 32000} />
              <NumField id="sens" label="인게임 감도" value={s.sens} onChange={(v) => set({ sens: v })} step={s.game === 'valorant' ? '0.01' : '0.05'} ok={sensN > 0 && sensN < 100} />
            </div>
            <div className="flex items-end justify-between border-t border-line pt-5">
              <div>
                <div className="text-[13px] text-dim">eDPI</div>
                <div className="mt-1 font-mono text-[44px] leading-none tracking-tight text-ink">{edpi == null ? '—' : D.round(edpi, 1)}</div>
              </div>
              <div className="text-right font-mono text-[12px] leading-relaxed text-dim">
                {D.GAMES[s.game].label} 프로 평균대
                <br />
                <span className="text-ink/80">{pro.low}–{pro.high}</span>
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-7">
            <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.01em] text-ink">사용 중인 하드웨어</h1>
            <div>
              <Label>마우스 그립</Label>
              <Options label="마우스 그립" value={s.grip} onChange={(v) => set({ grip: v })} options={[['palm', '팜'], ['claw', '클로'], ['fingertip', '핑거팁']]} />
            </div>
            <div>
              <Label>마우스 무게</Label>
              <Options label="마우스 무게" value={s.weight} onChange={(v) => set({ weight: v })} options={[['ultralight', '초경량', '< 50g'], ['standard', '표준', '50–65g'], ['heavy', '무거움', '≥ 65g']]} />
            </div>
            <div>
              <Label>폴링레이트</Label>
              <Options label="폴링레이트" value={s.polling} onChange={(v) => set({ polling: v })} options={D.POLLING.map((p) => [p, D.hz(p), `${D.round(1000 / p, 3)}ms`])} />
            </div>
            <div>
              <Label>키보드</Label>
              <Options label="키보드" value={s.keyboard} onChange={(v) => set({ keyboard: v })} options={[['hall', '자석축 HE'], ['mechanical', '일반 기계식']]} />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-7">
            <div>
              <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.01em] text-ink">교전 중 겪는 문제</h1>
              <p className="mt-2 text-[14px] text-dim">해당하는 것을 모두 선택. 없으면 그대로 진행.</p>
            </div>
            <div className="border-t border-line">
              {Object.entries(D.SYMPTOMS).map(([k, l]) => {
                const on = s.symptoms.includes(k);
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set({ symptoms: on ? s.symptoms.filter((x) => x !== k) : [...s.symptoms, k] })}
                    className={`flex min-h-[60px] w-full items-center gap-4 border-b border-line px-1 text-left text-[15px] transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-ink ${on ? 'text-ink' : 'text-ink/60 hover:text-ink'}`}
                  >
                    <span className={`flex h-4 w-4 flex-none items-center justify-center border ${on ? 'border-ink bg-ink' : 'border-dim'}`}>
                      {on && <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="m1.5 5 2.3 2.3L8.5 2.5" fill="none" stroke="#09090B" strokeWidth="1.6" /></svg>}
                    </span>
                    {l}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-12 flex items-center justify-between">
          {step > 0 ? (
            <button type="button" onClick={() => setStep(step - 1)} className="h-12 px-1 text-[14px] text-dim hover:text-ink">
              ← 이전
            </button>
          ) : (
            <span />
          )}
          <button type="submit" disabled={!canNext} className="h-12 min-w-[160px] bg-ink px-6 text-[14px] font-medium text-bg transition-opacity hover:bg-white disabled:opacity-30">
            {step < 2 ? '다음' : '처방전 보기'}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ---------- 처방전 스펙 시트 ---------- */
function Sheet({ title, children }) {
  return (
    <section>
      <h2 className="border-b border-ink/80 pb-2 text-[13px] font-medium text-ink">{title}</h2>
      <div>{children}</div>
    </section>
  );
}

function Row({ k, cur, val, why }) {
  const changed = cur != null && String(cur) !== String(val);
  return (
    <div className="border-b border-line py-3">
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-[14px] text-ink/70">{k}</span>
        <span className="whitespace-nowrap text-right font-mono text-[14px]">
          {changed && <span className="text-dim">{cur} → </span>}
          <span className="text-ink">{val}</span>
        </span>
      </div>
      {why && <p className="mt-1 text-[12px] leading-relaxed text-dim">{why}</p>}
    </div>
  );
}

function Notes({ items }) {
  return (
    <ul className="mt-3 space-y-1.5 text-[13px] leading-relaxed text-ink/70">
      {items.map((n, i) => (
        <li key={i} className="flex gap-2.5">
          <span className="text-dim">—</span>
          <span>{n}</span>
        </li>
      ))}
    </ul>
  );
}

function Report({ rx, onRestart, onCopy }) {
  const { input: i, ingame: g, mouse: m, keyboard: k } = rx;
  const [tab, setTab] = useState('strafe');
  const yaw = D.GAMES[i.game].yaw;
  const pct = g.changePct === 0 ? '유지' : `${g.changePct > 0 ? '+' : ''}${g.changePct}%`;

  return (
    <div className="mx-auto w-full max-w-[1120px] px-5 pb-24 pt-10 sm:px-8 sm:pt-14">
      <header className="step-in flex flex-col gap-5 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="font-mono text-[12px] text-dim">PRESCRIPTION · {D.GAMES[i.game].label}</div>
          <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-[-0.01em] text-ink sm:text-[32px]">맞춤 세팅 처방전</h1>
          <div className="mt-2 font-mono text-[12px] leading-relaxed text-dim">
            {i.dpi} DPI · {i.sens} · {D.GRIPS[i.grip].label} · {D.WEIGHTS[i.weight].label} · {D.hz(i.polling)} · {i.keyboard === 'hall' ? 'HE' : 'MECH'}
          </div>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onCopy} className="h-10 bg-ink px-4 text-[13px] font-medium text-bg hover:bg-white">처방전 복사</button>
          <button type="button" onClick={onRestart} className="h-10 border border-line px-4 text-[13px] text-ink/80 hover:border-ink/40 hover:text-ink">다시 진단</button>
        </div>
      </header>

      <div className="step-in mt-8 grid gap-x-14 gap-y-12 lg:grid-cols-2">
        <div className="space-y-12">
          <Sheet title="인게임 세팅">
            <div className="flex items-end justify-between gap-6 border-b border-line py-5">
              <div>
                <div className="text-[12px] text-dim">eDPI</div>
                <div className="mt-1 font-mono text-[15px] text-dim">{g.current.edpi} →</div>
              </div>
              <div className="text-right">
                <div className="font-mono text-[44px] leading-none tracking-tight text-ink">{g.recommended.edpi}</div>
                <div className="mt-1.5 font-mono text-[11px] text-dim">프로 평균대 {g.pro.low}–{g.pro.high}</div>
              </div>
            </div>
            <Row k="인게임 감도" cur={g.current.sens} val={`${g.recommended.sens}  (${pct})`} />
            <Row k={g.scope.name} val={g.scope.value} why={g.scope.why} />
            <Row k={`${g.converted.game} 환산 감도`} val={g.converted.sens} />
            <Notes items={g.notes} />
          </Sheet>

          <Sheet title="마우스 펌웨어 & 폼팩터">
            <Row k="폴링레이트" cur={D.hz(m.polling.current)} val={D.hz(m.polling.value)} why={m.polling.why} />
            <Row k="LOD" val={m.lod.value} why={m.lod.why} />
            <Row k="Motion Sync" val={m.motionSync.value} why={m.motionSync.why} />
            <Row k="디바운스" val={m.debounce.value} why={m.debounce.why} />
            <Row k={`쉘 (${m.shell.need})`} val={m.shell.length} why={m.shell.value} />
            <Row k="무게" cur={D.WEIGHTS[m.weight.current].label} val={D.WEIGHTS[m.weight.value].label} why={m.weight.why} />
          </Sheet>
        </div>

        <div className="space-y-12">
          <Sheet title={k.type === 'hall' ? '자석축 키보드 튜닝' : '키보드 — 일반 기계식'}>
            {k.type === 'hall' && (
              <>
                <div className="grid grid-cols-2 border-b border-line">
                  {[['A / D', k.values.ad], ['W / S', k.values.ws]].map(([l, v], idx) => (
                    <div key={l} className={`py-5 ${idx ? 'border-l border-line pl-5' : ''}`}>
                      <div className="text-[12px] text-dim">입력 지점 {l}</div>
                      <div className="mt-1 font-mono text-[32px] leading-none text-ink">{v.toFixed(2)}<span className="ml-1 text-[13px] text-dim">mm</span></div>
                    </div>
                  ))}
                </div>
                <Row k="RT 누름 민감도" val={`${k.values.rtPress.toFixed(2)} mm`} />
                <Row k="RT 뗌 민감도" val={`${k.values.rtRelease.toFixed(2)} mm`} />
                <Row k="하단 데드존" val={`${k.values.bottomDz.toFixed(2)} mm`} />
              </>
            )}
            <Notes items={k.notes} />
          </Sheet>

          <Sheet title={k.rules.title}>
            <ul className="divide-y divide-line">
              {k.rules.items.map((t, idx) => (
                <li key={idx} className="py-3 text-[13px] leading-relaxed text-ink/70">{t}</li>
              ))}
            </ul>
            <p className="border-t border-line pt-3 text-[12px] text-dim">규정은 패치·시즌마다 바뀔 수 있으니 공식 공지로 확인.</p>
          </Sheet>
        </div>
      </div>

      <section className="mt-20">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <h2 className="text-[22px] font-semibold tracking-[-0.01em] text-ink">실전 하드웨어 테스트</h2>
          <span className="font-mono text-[12px] text-dim">브라우저 입력 이벤트 실측</span>
        </div>
        <div role="tablist" className="scroll mt-6 flex gap-6 overflow-x-auto border-b border-line">
          {[['strafe', 'A/D 스트레이핑'], ['polling', '폴링레이트 실측'], ['aim', '15초 에임 테스트']].map(([v, l]) => (
            <button
              key={v}
              role="tab"
              aria-selected={tab === v}
              type="button"
              onClick={() => setTab(v)}
              className={`-mb-px h-11 flex-none border-b px-0.5 text-[14px] transition-colors ${tab === v ? 'border-ink text-ink' : 'border-transparent text-dim hover:text-ink'}`}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="pt-8" key={tab}>
          {tab === 'strafe' && <StrafeTester />}
          {tab === 'polling' && <PollingTester expected={m.polling.current} />}
          {tab === 'aim' && (
            <AimTester game={i.game} fov={D.GAMES[i.game].fov} yaw={yaw} dpi={i.dpi} sensCur={g.current.sens} sensRec={g.recommended.sens} />
          )}
        </div>
      </section>
    </div>
  );
}

/* ---------- 앱 ---------- */
function App() {
  const [s, setS] = useState(load);
  const [rx, setRx] = useState(null);
  const [toast, setToast] = useState(null);
  const tRef = useRef(null);
  const set = (patch) => setS((v) => ({ ...v, ...patch }));

  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(s));
    } catch {}
  }, [s]);

  const done = () => {
    const symptoms = Object.keys(D.SYMPTOMS).filter((k) => s.symptoms.includes(k));
    setRx(D.diagnose({ ...s, dpi: parseFloat(s.dpi), sens: parseFloat(s.sens), symptoms }));
    window.scrollTo(0, 0);
  };

  const showToast = (m) => {
    clearTimeout(tRef.current);
    setToast(m);
    tRef.current = setTimeout(() => setToast(null), 2000);
  };

  const copy = async () => {
    const text = D.formatPrescription(rx);
    try {
      await navigator.clipboard.writeText(text);
      showToast('클립보드에 복사됨');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {}
      ta.remove();
      showToast(ok ? '클립보드에 복사됨' : '복사 실패 — 브라우저 권한 확인');
    }
  };

  const restart = () => {
    setRx(null);
    setS({ ...DEFAULTS });
    window.scrollTo(0, 0);
  };

  return (
    <div className="min-h-screen">
      <div className="flex h-12 items-center justify-between border-b border-line px-5 sm:px-8">
        <span className="text-[13px] font-medium text-ink">Gear Diagnostics</span>
        <span className="font-mono text-[11px] text-dim">VALORANT · CS2</span>
      </div>
      {rx ? <Report rx={rx} onRestart={restart} onCopy={copy} /> : <Wizard s={s} set={set} onDone={done} />}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center">
        {toast && <div className="toast-in border border-line bg-surface px-4 py-2.5 font-mono text-[12px] text-ink">{toast}</div>}
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
