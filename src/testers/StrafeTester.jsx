import React, { useRef, useState, useCallback } from 'react';

/*
 A/D 카운터 스트레이핑 측정
 - keydown/keyup 의 event.timeStamp (performance.now 기준, ms)로 측정
 - 한 키에서 반대 키로 전환될 때마다 1회 스트레이프 기록
   · 반대 키를 기존 키를 떼기 전에 누름  → 겹침(Overlap) = 기존 키 뗀 시각 − 반대 키 누른 시각
   · 기존 키를 뗀 뒤 반대 키를 누름     → 간격(Gap)     = 반대 키 누른 시각 − 기존 키 뗀 시각
*/
const KEYS = { KeyA: 'A', KeyD: 'D' };
const OTHER = { KeyA: 'KeyD', KeyD: 'KeyA' };
const MAX_GAP = 250; // 이보다 길면 스트레이프 전환이 아니라 새 이동으로 간주
const SCALE = 100; // 차트 최대 ms

export function judge(s) {
  if (s.type === 'overlap') return s.ms <= 5 ? { k: 'good', t: '정확' } : { k: 'bad', t: '겹침' };
  if (s.ms <= 30) return { k: 'good', t: '정확' };
  if (s.ms <= 70) return { k: 'mid', t: '늦음' };
  return { k: 'bad', t: '느림' };
}

export default function StrafeTester() {
  const st = useRef({ down: { KeyA: null, KeyD: null }, lastUp: { KeyA: null, KeyD: null }, pending: null });
  const [keys, setKeys] = useState({ KeyA: false, KeyD: false });
  const [log, setLog] = useState([]);
  const [focused, setFocused] = useState(false);

  const push = (s) => setLog((l) => [...l.slice(-59), { ...s, ms: Math.round(s.ms * 10) / 10, id: performance.now() + Math.random() }]);

  const onKeyDown = useCallback((e) => {
    const k = e.code;
    if (!KEYS[k]) return;
    e.preventDefault();
    if (e.repeat) return;
    const t = e.timeStamp;
    const s = st.current;
    const o = OTHER[k];
    if (s.down[o] != null) {
      s.pending = { from: KEYS[o], to: KEYS[k], start: t, key: o };
    } else if (s.lastUp[o] != null && t - s.lastUp[o] <= MAX_GAP) {
      push({ type: 'gap', from: KEYS[o], to: KEYS[k], ms: t - s.lastUp[o] });
    }
    s.down[k] = t;
    setKeys((v) => ({ ...v, [k]: true }));
  }, []);

  const onKeyUp = useCallback((e) => {
    const k = e.code;
    if (!KEYS[k]) return;
    e.preventDefault();
    const t = e.timeStamp;
    const s = st.current;
    if (s.pending && s.pending.key === k) {
      push({ type: 'overlap', from: s.pending.from, to: s.pending.to, ms: t - s.pending.start });
      s.pending = null;
    }
    s.down[k] = null;
    s.lastUp[k] = t;
    setKeys((v) => ({ ...v, [k]: false }));
  }, []);

  const onBlur = () => {
    setFocused(false);
    st.current = { down: { KeyA: null, KeyD: null }, lastUp: { KeyA: null, KeyD: null }, pending: null };
    setKeys({ KeyA: false, KeyD: false });
  };

  const overlaps = log.filter((s) => s.type === 'overlap');
  const gaps = log.filter((s) => s.type === 'gap');
  const good = log.filter((s) => judge(s).k === 'good').length;
  const avg = (a) => (a.length ? (a.reduce((x, s) => x + s.ms, 0) / a.length).toFixed(1) : '—');
  const acc = log.length ? Math.round((good / log.length) * 100) : null;

  let verdict = 'A와 D를 번갈아 눌러 좌우로 이동하다 멈추는 동작을 20회 이상 반복하세요.';
  if (log.length >= 10) {
    if (overlaps.length / log.length > 0.3) verdict = '겹침 비중이 높음 → 반대 키를 기존 키보다 먼저 누르고 있음. 기존 키를 먼저 떼는 습관이 필요하고, 자석축이면 RT 뗌 값을 0.10mm 이하로 줄여 기존 키가 더 빨리 끊기게 할 것.';
    else if (gaps.length && +avg(gaps) > 50) verdict = '전환 간격이 김 → 기존 키를 뗀 뒤 반대 키 입력이 늦어 미끄러지며 멈춤. 반대 키 탭 타이밍을 앞당길 것.';
    else verdict = '브레이킹 타이밍 양호. 전환 간격이 0–30ms 안에 고르게 분포.';
  }

  const last = log.slice(-40);

  return (
    <div className="space-y-6">
      <div
        tabIndex={0}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onFocus={() => setFocused(true)}
        onBlur={onBlur}
        className={`relative flex min-h-[148px] cursor-pointer select-none flex-col items-center justify-center gap-4 border outline-none transition-colors ${focused ? 'border-ink/60' : 'border-line'}`}
        aria-label="A/D 스트레이핑 측정 영역. 클릭 후 A, D 키를 누르세요."
      >
        <div className="flex gap-3">
          {['KeyA', 'KeyD'].map((k) => (
            <div key={k} className={`flex h-14 w-14 items-center justify-center border font-mono text-lg transition-colors duration-75 ${keys[k] ? 'border-ink bg-ink text-bg' : 'border-line text-dim'}`}>
              {KEYS[k]}
            </div>
          ))}
        </div>
        <div className="text-[13px] text-dim">{focused ? '측정 중 — 영문/한글 입력 상태와 무관하게 A, D 키를 인식합니다' : '이 영역을 클릭한 뒤 A, D 키를 누르세요'}</div>
      </div>

      <div>
        <div className="mb-2 flex items-baseline justify-between font-mono text-[11px] text-dim">
          <span>OVERLAP ↑</span>
          <span>최근 {last.length} / 60회</span>
        </div>
        <div className="relative h-[180px] border-y border-line">
          <div className="absolute inset-x-0 top-1/2 h-px bg-line" />
          <div className="absolute inset-x-0 border-t border-dashed border-line" style={{ top: `${50 + (30 / SCALE) * 50}%` }} />
          <div className="absolute inset-0 flex items-stretch gap-[3px] px-1">
            {last.map((s) => {
              const h = Math.min(1, s.ms / SCALE) * 50;
              const j = judge(s).k;
              const fill = j === 'good' ? 'bg-ink' : j === 'mid' ? 'bg-ink/50' : 'bg-dim/60';
              return (
                <div key={s.id} className="relative flex-1" title={`${s.from}→${s.to} ${s.type === 'overlap' ? '겹침' : '간격'} ${s.ms}ms`}>
                  <div className={`absolute inset-x-0 ${fill}`} style={s.type === 'overlap' ? { bottom: '50%', height: `${Math.max(h, 0.6)}%` } : { top: '50%', height: `${Math.max(h, 0.6)}%` }} />
                </div>
              );
            })}
          </div>
        </div>
        <div className="mt-2 flex justify-between font-mono text-[11px] text-dim">
          <span>GAP ↓ · 점선 30ms</span>
          <span>스케일 ±{SCALE}ms</span>
        </div>
      </div>

      <dl className="grid grid-cols-2 border-l border-t border-line sm:grid-cols-4">
        {[
          ['측정', `${log.length}`, '회'],
          ['정확 비율', acc == null ? '—' : `${acc}`, '%'],
          ['평균 겹침', avg(overlaps), 'ms'],
          ['평균 간격', avg(gaps), 'ms'],
        ].map(([l, v, u]) => (
          <div key={l} className="border-b border-r border-line px-4 py-3">
            <dt className="text-[12px] text-dim">{l}</dt>
            <dd className="mt-1 font-mono text-xl text-ink">{v}<span className="ml-1 text-[12px] text-dim">{u}</span></dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <p className="max-w-[640px] text-[14px] leading-relaxed text-ink/80">{verdict}</p>
        <button type="button" onClick={() => setLog([])} className="h-10 flex-none border border-line px-4 text-[13px] text-dim hover:border-ink/40 hover:text-ink">기록 초기화</button>
      </div>

      {log.length > 0 && (
        <div className="max-h-[180px] overflow-y-auto border-t border-line">
          <table className="w-full font-mono text-[12px]">
            <tbody>
              {log.slice(-12).reverse().map((s) => (
                <tr key={s.id} className="border-b border-line/60">
                  <td className="py-1.5 text-dim">{s.from} → {s.to}</td>
                  <td className="py-1.5 text-dim">{s.type === 'overlap' ? 'OVERLAP' : 'GAP'}</td>
                  <td className="py-1.5 text-right text-ink">{s.ms.toFixed(1)} ms</td>
                  <td className="w-16 py-1.5 text-right text-dim">{judge(s).t}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
