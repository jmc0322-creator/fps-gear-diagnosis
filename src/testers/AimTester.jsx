import React, { useEffect, useRef, useState } from 'react';

/*
 15초 플릭 / 트래킹 테스트
 - 포인터 잠금(unadjustedMovement: 원시 입력) 시 마우스 카운트 × (감도 × yaw) = 회전 각도(°)
   → 게임과 같은 손 이동 거리로 처방 감도를 체험
 - 캔버스 가로 = 게임 수평 FOV. 타깃은 각도 좌표로 배치
 - 포인터 잠금이 막힌 환경에서는 커서 모드(감도 미적용)로 동작
*/
const DURATION = 15000;
const R_FLICK = 1.5; // 타깃 반경 (°)
const R_TRACK = 2.2;
const LABELS = { au: '히트 수', bu: '정확도 %', cu: '평균 처치 ms', du: '오버슈트 %' };
const LABELS_T = { au: '온타깃 %', bu: '평균 오차 °' };

export default function AimTester({ game, fov, sensCur, sensRec, yaw, dpi }) {
  const wrap = useRef(null);
  const cvs = useRef(null);
  const eng = useRef(null);
  const [mode, setMode] = useState('flick');
  const [which, setWhich] = useState('rec');
  const [phase, setPhase] = useState('idle'); // idle | running | done
  const [hud, setHud] = useState({ left: DURATION, score: '' });
  const [lockState, setLockState] = useState('');
  const [results, setResults] = useState({});

  const sens = which === 'rec' ? sensRec : sensCur;
  const dpc = sens * yaw;

  // 렌더 루프 + 입력
  useEffect(() => {
    const c = cvs.current;
    let raf;
    const loop = (now) => {
      const e = eng.current;
      if (e && e.running) {
        step(e, now);
        const left = Math.max(0, DURATION - (now - e.t0));
        if (now - e.lastHud > 100) {
          e.lastHud = now;
          setHud({ left, score: e.mode === 'flick' ? `${e.hits} HIT` : `${Math.round((e.onT / Math.max(1, e.total)) * 100)}% ON` });
        }
        if (left <= 0) finish();
      }
      render(c, eng.current, fov);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const onMove = (ev) => {
      const e = eng.current;
      if (!e || !e.running) return;
      if (e.locked) {
        e.aim.yaw += ev.movementX * e.dpc;
        e.aim.pitch += ev.movementY * e.dpc;
        e.aim.pitch = Math.max(-80, Math.min(80, e.aim.pitch));
      } else {
        const r = c.getBoundingClientRect();
        const ppd = r.width / fov;
        e.aim.yaw = (ev.clientX - r.left - r.width / 2) / ppd;
        e.aim.pitch = (ev.clientY - r.top - r.height / 2) / ppd;
      }
      if (e.mode === 'flick' && e.target) trackOvershoot(e);
    };
    const onDown = (ev) => {
      const e = eng.current;
      if (!e || !e.running || ev.button !== 0) return;
      if (e.mode !== 'flick') return;
      const d = dist(e.aim, e.target);
      if (d <= R_FLICK) {
        e.hits++;
        e.times.push(performance.now() - e.spawnT);
        if (e.target.over) e.overs++;
        spawn(e, fov);
      } else e.misses++;
    };
    const onLockChange = () => {
      const e = eng.current;
      if (e && e.running && document.pointerLockElement !== c && e.locked) finish(true);
    };
    c.addEventListener('pointermove', onMove);
    c.addEventListener('mousedown', onDown);
    document.addEventListener('pointerlockchange', onLockChange);
    return () => {
      cancelAnimationFrame(raf);
      c.removeEventListener('pointermove', onMove);
      c.removeEventListener('mousedown', onDown);
      document.removeEventListener('pointerlockchange', onLockChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fov]);

  async function start() {
    const c = cvs.current;
    let locked = false;
    try {
      let p;
      try {
        p = c.requestPointerLock({ unadjustedMovement: true });
      } catch {
        p = c.requestPointerLock();
      }
      if (p && p.then) await p;
      locked = document.pointerLockElement === c;
      if (!locked) {
        await new Promise((r) => setTimeout(r, 120));
        locked = document.pointerLockElement === c;
      }
    } catch {
      try {
        const p2 = c.requestPointerLock();
        if (p2 && p2.then) await p2;
        locked = document.pointerLockElement === c;
      } catch {
        locked = false;
      }
    }
    setLockState(locked ? '포인터 잠금 · 원시 입력 · 감도 적용' : '커서 모드 · 포인터 잠금이 차단되어 감도 미적용');
    const now = performance.now();
    const e = {
      running: true, mode, which, locked, dpc, t0: now, lastHud: 0,
      aim: { yaw: 0, pitch: 0 }, target: null,
      hits: 0, misses: 0, overs: 0, times: [],
      onT: 0, total: 0, errSum: 0, lastStep: now, vel: 0, turnAt: 0,
    };
    if (mode === 'flick') spawn(e, fov);
    else e.target = { yaw: 0, pitch: 0 };
    eng.current = e;
    setPhase('running');
  }

  function finish(aborted) {
    const e = eng.current;
    if (!e || !e.running) return;
    e.running = false;
    if (document.pointerLockElement) document.exitPointerLock();
    setPhase('done');
    if (aborted) {
      setHud((h) => ({ ...h, score: '중단됨' }));
      return;
    }
    const key = `${e.mode}-${e.which}`;
    const r = e.mode === 'flick'
      ? {
          a: `${e.hits}`, au: '히트',
          b: `${e.hits + e.misses ? Math.round((e.hits / (e.hits + e.misses)) * 100) : 0}`, bu: '% 정확도',
          c: `${e.times.length ? Math.round(e.times.reduce((x, y) => x + y, 0) / e.times.length) : 0}`, cu: 'ms 평균 처치',
          d: `${e.hits ? Math.round((e.overs / e.hits) * 100) : 0}`, du: '% 오버슈트',
        }
      : {
          a: `${Math.round((e.onT / Math.max(1, e.total)) * 100)}`, au: '% 온타깃',
          b: `${(e.errSum / Math.max(1, e.total)).toFixed(2)}`, bu: '° 평균 오차',
        };
    r.locked = e.locked;
    setResults((s) => ({ ...s, [key]: r }));
  }

  const Seg = ({ v, set, opts }) => (
    <div className="flex border border-line">
      {opts.map(([k, l]) => (
        <button key={k} type="button" disabled={phase === 'running'} onClick={() => set(k)} className={`h-9 px-3 text-[13px] transition-colors ${v === k ? 'bg-ink text-bg' : 'text-dim hover:text-ink'}`}>
          {l}
        </button>
      ))}
    </div>
  );

  const rCur = results[`${mode}-cur`];
  const rRec = results[`${mode}-rec`];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Seg v={mode} set={setMode} opts={[['flick', '플릭'], ['track', '트래킹']]} />
        <Seg v={which} set={setWhich} opts={[['rec', `권장 ${sensRec}`], ['cur', `현재 ${sensCur}`]]} />
        <span className="font-mono text-[12px] text-dim">{dpi} DPI · {(dpc).toFixed(4)}°/count · FOV {fov}°</span>
      </div>

      <div ref={wrap} className="relative h-[320px] select-none border border-line sm:h-[420px]">
        <canvas ref={cvs} className={`absolute inset-0 h-full w-full ${phase === 'running' ? 'cursor-none' : ''}`} />
        <div className="pointer-events-none absolute left-4 top-3 font-mono text-[12px] text-dim">{phase === 'running' ? (hud.left / 1000).toFixed(1) + 's' : ''}</div>
        <div className="pointer-events-none absolute right-4 top-3 font-mono text-[12px] text-ink">{phase === 'running' ? hud.score : ''}</div>
        {phase !== 'running' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-bg/80">
            <button type="button" onClick={start} className="h-11 bg-ink px-6 text-[14px] font-medium text-bg hover:bg-white">
              {phase === 'done' ? '다시 시작' : '15초 테스트 시작'}
            </button>
            <div className="max-w-[420px] px-6 text-center text-[13px] leading-relaxed text-dim">
              {mode === 'flick' ? '나타나는 원을 조준해 좌클릭.' : '움직이는 원 위에 조준점을 계속 유지.'} 시작하면 포인터가 잠기고, Esc로 중단합니다.
            </div>
          </div>
        )}
      </div>
      {lockState && <div className="font-mono text-[11px] text-dim">{lockState}</div>}

      <div className="border-t border-line">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-line text-left text-[12px] text-dim">
              <th className="py-2 font-normal">{mode === 'flick' ? '플릭' : '트래킹'} 결과</th>
              <th className="py-2 text-right font-normal">현재 {sensCur}</th>
              <th className="py-2 text-right font-normal">권장 {sensRec}</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {(mode === 'flick' ? [['a', 'au'], ['b', 'bu'], ['c', 'cu'], ['d', 'du']] : [['a', 'au'], ['b', 'bu']]).map(([k, u]) => (
              <tr key={k} className="border-b border-line/60">
                <td className="py-2 font-sans text-dim">{(mode === 'flick' ? LABELS : LABELS_T)[u]}</td>
                <td className="py-2 text-right text-ink">{rCur ? rCur[k] : '—'}</td>
                <td className="py-2 text-right text-ink">{rRec ? rRec[k] : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-[12px] leading-relaxed text-dim">
          현재·권장 감도로 한 번씩 실행해 비교하세요. 감도 체감은 포인터 잠금 상태에서만 정확하며, Windows 포인터 가속(포인터 정확도 향상)이 꺼져 있어야 합니다.
        </p>
      </div>
    </div>
  );
}

function dist(a, b) {
  return Math.hypot(a.yaw - b.yaw, a.pitch - b.pitch);
}

function spawn(e, fov) {
  const ang = Math.random() * Math.PI * 2;
  const r = fov * (0.08 + Math.random() * 0.24);
  const t = { yaw: e.aim.yaw + Math.cos(ang) * r, pitch: e.aim.pitch + Math.sin(ang) * r * 0.45, over: false };
  t.pitch = Math.max(-25, Math.min(25, t.pitch));
  if (!e.locked) {
    t.yaw = Math.max(-fov * 0.42, Math.min(fov * 0.42, t.yaw));
    t.pitch = Math.max(-12, Math.min(12, t.pitch));
  }
  t.sYaw = e.aim.yaw;
  t.sPitch = e.aim.pitch;
  t.D = Math.hypot(t.yaw - t.sYaw, t.pitch - t.sPitch);
  e.target = t;
  e.spawnT = performance.now();
}

// 시작점→타깃 방향으로 타깃을 반경 이상 지나치면 오버슈트
function trackOvershoot(e) {
  const t = e.target;
  if (t.over || !t.D) return;
  const ux = (t.yaw - t.sYaw) / t.D;
  const uy = (t.pitch - t.sPitch) / t.D;
  const p = (e.aim.yaw - t.sYaw) * ux + (e.aim.pitch - t.sPitch) * uy;
  if (p > t.D + R_FLICK) t.over = true;
}

function step(e, now) {
  const dt = Math.min(50, now - e.lastStep) / 1000;
  e.lastStep = now;
  if (e.mode !== 'track') return;
  if (now > e.turnAt) {
    const sp = 18 + Math.random() * 30; // °/s
    e.vel = (Math.random() < 0.5 ? -1 : 1) * sp;
    e.turnAt = now + 350 + Math.random() * 900;
  }
  const t = e.target;
  t.yaw += e.vel * dt;
  if (Math.abs(t.yaw - e.aim.yaw) > 30 || Math.abs(t.yaw) > 40) e.vel = -Math.sign(t.yaw) * Math.abs(e.vel);
  t.pitch = Math.sin(now / 900) * 3;
  const d = dist(e.aim, t);
  e.total++;
  e.errSum += d;
  if (d <= R_TRACK) e.onT++;
}

function render(c, e, fov) {
  if (!c) return;
  const dpr = window.devicePixelRatio || 1;
  const W = c.clientWidth;
  const H = c.clientHeight;
  if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
  }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#09090B';
  g.fillRect(0, 0, W, H);
  const ppd = W / fov;
  const cx = W / 2;
  const cy = H / 2;
  const aim = e ? e.aim : { yaw: 0, pitch: 0 };
  const locked = e && e.locked;
  // 화면 중심 = 시선. 커서 모드에서는 시선 고정, 조준점이 움직임
  const view = locked ? aim : { yaw: 0, pitch: 0 };
  const sx = (yaw) => cx + (yaw - view.yaw) * ppd;
  const sy = (pitch) => cy + (pitch - view.pitch) * ppd;

  // 10° 월드 그리드 — 회전이 눈에 보이도록
  g.strokeStyle = '#18181B';
  g.lineWidth = 1;
  const y0 = Math.floor((view.yaw - fov / 2) / 10) * 10;
  for (let a = y0; a <= view.yaw + fov / 2 + 10; a += 10) {
    const x = Math.round(sx(a)) + 0.5;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, H);
    g.stroke();
  }
  const vh = H / ppd / 2;
  const p0 = Math.floor((view.pitch - vh) / 10) * 10;
  for (let a = p0; a <= view.pitch + vh + 10; a += 10) {
    const y = Math.round(sy(a)) + 0.5;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
  }
  g.strokeStyle = '#27272A';
  g.beginPath();
  g.moveTo(0, Math.round(sy(0)) + 0.5);
  g.lineTo(W, Math.round(sy(0)) + 0.5);
  g.stroke();

  if (!e || !e.running) return;
  const t = e.target;
  if (t) {
    const r = (e.mode === 'flick' ? R_FLICK : R_TRACK) * ppd;
    const on = dist(aim, t) <= (e.mode === 'flick' ? R_FLICK : R_TRACK);
    g.beginPath();
    g.arc(sx(t.yaw), sy(t.pitch), r, 0, Math.PI * 2);
    g.fillStyle = on ? '#FAFAFA' : '#d4d4d8';
    g.fill();
  }
  // 조준점
  const ax = locked ? cx : sx(aim.yaw);
  const ay = locked ? cy : sy(aim.pitch);
  g.fillStyle = '#FAFAFA';
  g.strokeStyle = '#09090B';
  g.lineWidth = 3;
  const s = 6;
  [[-s - 3, 0, s, 0], [3, 0, s, 0], [0, -s - 3, 0, s], [0, 3, 0, s]].forEach(([dx, dy, w, h]) => {
    g.strokeRect(ax + dx - 1, ay + dy - 1, Math.max(w, 2), Math.max(h, 2));
  });
  g.fillStyle = '#FAFAFA';
  [[-s - 3, -1, s, 2], [3, -1, s, 2], [-1, -s - 3, 2, s], [-1, 3, 2, s]].forEach(([dx, dy, w, h]) => g.fillRect(ax + dx, ay + dy, w, h));
}
