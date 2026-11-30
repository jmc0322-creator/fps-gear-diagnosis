import React, { useEffect, useRef, useState } from 'react';

/*
 폴링레이트 실측
 - Chrome/Edge: pointerrawupdate (OS가 보낸 원시 이벤트를 합치지 않고 전달)
 - 그 외: pointermove + getCoalescedEvents() 로 프레임 사이에 합쳐진 이벤트까지 모두 수집
 - Hz = 최근 100ms 창 안의 이벤트 수 ÷ 0.1s (타임스탬프 해상도가 낮아도 정확)
 - 드랍/스파이크 = 움직이는 중 보고 간격이 중앙값의 4배를 넘는 구간
*/
const WINDOW = 100; // ms
const HISTORY = 6000; // 그래프 표시 구간 ms
const SAMPLE = 50; // 샘플링 간격 ms

export default function PollingTester({ expected }) {
  const area = useRef(null);
  const cvs = useRef(null);
  const data = useRef({ ts: [], samples: [], drops: [], lastSample: 0 });
  const [stats, setStats] = useState({ now: 0, avg: 0, max: 0, jitter: 0, drops: 0, api: '' });
  const [active, setActive] = useState(false);

  useEffect(() => {
    const el = area.current;
    const raw = 'onpointerrawupdate' in window;
    const add = (t) => {
      const d = data.current;
      const prev = d.ts[d.ts.length - 1];
      d.ts.push(t);
      if (prev != null && d.ts.length > 20) {
        const iv = t - prev;
        const med = median(intervals(d.ts.slice(-200)));
        if (med > 0 && iv > med * 4 && iv < 60) d.drops.push(t);
      }
    };
    const onRaw = (e) => add(e.timeStamp);
    const onMove = (e) => {
      const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      if (list.length) list.forEach((c) => add(c.timeStamp));
      else add(e.timeStamp);
    };
    const type = raw ? 'pointerrawupdate' : 'pointermove';
    const fn = raw ? onRaw : onMove;
    el.addEventListener(type, fn);
    setStats((s) => ({ ...s, api: raw ? 'pointerrawupdate' : 'pointermove + getCoalescedEvents' }));

    let raf;
    let lastUi = 0;
    const loop = (now) => {
      const d = data.current;
      // 오래된 타임스탬프 정리
      const cut = now - HISTORY - 200;
      let i = 0;
      while (i < d.ts.length && d.ts[i] < cut) i++;
      if (i) d.ts.splice(0, i);
      while (d.drops.length && d.drops[0] < now - HISTORY) d.drops.shift();

      if (now - d.lastSample >= SAMPLE) {
        d.lastSample = now;
        const last = d.ts[d.ts.length - 1];
        let rate = 0;
        if (last != null && now - last < 40) {
          let n = 0;
          for (let j = d.ts.length - 1; j >= 0 && d.ts[j] >= now - WINDOW; j--) n++;
          rate = (n * 1000) / WINDOW;
        }
        d.samples.push({ t: now, v: rate });
        while (d.samples.length && d.samples[0].t < now - HISTORY) d.samples.shift();
      }
      draw(cvs.current, d, now, expected);

      if (now - lastUi > 200) {
        lastUi = now;
        const moving = d.samples.filter((s) => s.v > 0);
        const iv = intervals(d.ts.slice(-400)).filter((x) => x < 40);
        const m = iv.length ? iv.reduce((a, b) => a + b, 0) / iv.length : 0;
        const sd = iv.length ? Math.sqrt(iv.reduce((a, b) => a + (b - m) ** 2, 0) / iv.length) : 0;
        const cur = d.samples.length ? d.samples[d.samples.length - 1].v : 0;
        setActive(cur > 0);
        setStats((s) => ({
          ...s,
          now: cur,
          avg: moving.length ? moving.reduce((a, b) => a + b.v, 0) / moving.length : 0,
          max: moving.length ? Math.max(...moving.map((x) => x.v)) : 0,
          jitter: sd,
          drops: d.drops.length,
        }));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener(type, fn);
    };
  }, [expected]);

  const ratio = stats.avg && expected ? stats.avg / expected : 0;
  let verdict = '아래 영역 안에서 마우스를 빠르게 원을 그리며 3초 이상 움직이세요.';
  if (stats.avg > 0) {
    if (ratio >= 0.9) verdict = `설정값(${expected} Hz)에 근접하게 보고되고 있음.`;
    else if (ratio >= 0.6) verdict = `설정값의 ${Math.round(ratio * 100)}% 수준. 더 빠르게 움직이거나 USB 포트(메인보드 후면 직결)와 무선 수신기 위치를 확인.`;
    else verdict = `설정값보다 크게 낮음(${Math.round(ratio * 100)}%). 브라우저가 이벤트를 제한하거나 PC가 해당 폴링을 처리하지 못하는 상태일 수 있음. 4K/8K라면 한 단계 낮추는 것을 권장.`;
    if (stats.drops > 5) verdict += ` 최근 6초간 보고 누락 ${stats.drops}회 감지 → CPU 부하나 USB 대역폭 병목 의심.`;
  }

  return (
    <div className="space-y-6">
      <div ref={area} className="relative h-[300px] cursor-crosshair touch-none select-none border border-line sm:h-[340px]">
        <canvas ref={cvs} className="absolute inset-0 h-full w-full" />
        <div className="pointer-events-none absolute left-4 top-3 font-mono text-[11px] text-dim">
          {active ? 'MEASURING' : 'MOVE MOUSE HERE'} · 기준선 {expected} Hz
        </div>
        <div className="pointer-events-none absolute right-4 top-3 text-right font-mono">
          <div className="text-[34px] leading-none text-ink">{Math.round(stats.now)}</div>
          <div className="mt-1 text-[11px] text-dim">Hz · 100ms 창</div>
        </div>
      </div>

      <dl className="grid grid-cols-2 border-l border-t border-line sm:grid-cols-4">
        {[
          ['평균', Math.round(stats.avg), 'Hz'],
          ['최대', Math.round(stats.max), 'Hz'],
          ['간격 지터', stats.jitter.toFixed(3), 'ms'],
          ['보고 누락', stats.drops, '회'],
        ].map(([l, v, u]) => (
          <div key={l} className="border-b border-r border-line px-4 py-3">
            <dt className="text-[12px] text-dim">{l}</dt>
            <dd className="mt-1 font-mono text-xl text-ink">{v}<span className="ml-1 text-[12px] text-dim">{u}</span></dd>
          </div>
        ))}
      </dl>

      <p className="max-w-[720px] text-[14px] leading-relaxed text-ink/80">{verdict}</p>
      <p className="font-mono text-[11px] leading-relaxed text-dim">
        API: {stats.api}. 브라우저는 이벤트 타임스탬프 정밀도를 제한하므로 4K 이상은 근사치이며, Firefox·Safari는 1K 부근에서 제한될 수 있음.
      </p>
    </div>
  );
}

function intervals(ts) {
  const out = [];
  for (let i = 1; i < ts.length; i++) out.push(ts[i] - ts[i - 1]);
  return out;
}
function median(a) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
}

function draw(c, d, now, expected) {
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
  g.clearRect(0, 0, W, H);
  const top = 56;
  const bottom = H - 24;
  const peak = Math.max(expected * 1.25, ...d.samples.map((s) => s.v), 1200);
  const y = (v) => bottom - (v / peak) * (bottom - top);
  const x = (t) => W - ((now - t) / HISTORY) * W;

  // 가로 눈금
  g.font = '10px "JetBrains Mono", monospace';
  g.fillStyle = '#71717A';
  g.strokeStyle = '#1c1c1f';
  g.lineWidth = 1;
  const step = peak > 6000 ? 2000 : peak > 3000 ? 1000 : 500;
  for (let v = step; v < peak; v += step) {
    g.beginPath();
    g.moveTo(0, Math.round(y(v)) + 0.5);
    g.lineTo(W, Math.round(y(v)) + 0.5);
    g.stroke();
    g.fillText(`${v}`, 8, y(v) - 4);
  }
  // 기준선
  g.setLineDash([4, 4]);
  g.strokeStyle = '#71717A';
  g.beginPath();
  g.moveTo(0, Math.round(y(expected)) + 0.5);
  g.lineTo(W, Math.round(y(expected)) + 0.5);
  g.stroke();
  g.setLineDash([]);

  // 드랍 표시
  g.fillStyle = '#71717A';
  d.drops.forEach((t) => g.fillRect(x(t) - 0.5, bottom + 6, 1, 10));

  // 측정 곡선
  g.strokeStyle = '#FAFAFA';
  g.lineWidth = 1.5;
  g.beginPath();
  let started = false;
  d.samples.forEach((s) => {
    const px = x(s.t);
    const py = y(s.v);
    if (!started) {
      g.moveTo(px, py);
      started = true;
    } else g.lineTo(px, py);
  });
  g.stroke();
}
