/* FPS 기어 & 세팅 진단 로직 v2 — 순수 함수 (Node에서도 require 가능) */

const GAMES = {
  valorant: { label: 'VALORANT', yaw: 0.07, decimals: 3, fov: 103, scopeName: 'Scoped Sensitivity Multiplier' },
  cs2: { label: 'CS2', yaw: 0.022, decimals: 2, fov: 106.26, scopeName: 'zoom_sensitivity_ratio' },
};

const GRIPS = {
  palm: { label: '팜', targetCm: 52 },
  claw: { label: '클로', targetCm: 46 },
  fingertip: { label: '핑거팁', targetCm: 40 },
};

const WEIGHTS = {
  ultralight: { label: '50g 미만' },
  standard: { label: '50–65g' },
  heavy: { label: '65g 이상' },
};

const POLLING = [1000, 2000, 4000, 8000];

const KEYBOARDS = { hall: '자석축 (HE)', mechanical: '일반 기계식' };

const SYMPTOMS = {
  strafe: '카운터 스트레이핑 브레이킹 시 탄이 튐',
  jitter: '초근접/트래킹 시 에임이 미세하게 떨림',
  overflick: '플릭(끌어치기)이 타겟을 지나침',
  late: '피킹 반응 및 멈춤이 한 박자 늦음',
};

// 프로 평균대: 물리 거리(cm/360) 기준. 화면에는 eDPI로만 환산해 표시.
const PRO_CM = { min: 36, max: 58 };
const CM_K = 360 * 2.54;

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const hz = (n) => (n >= 1000 ? `${n / 1000}K` : `${n}`);

function calcEdpi(dpi, sens) {
  return dpi > 0 && sens > 0 ? dpi * sens : 0;
}
function cmFromEdpi(game, edpi) {
  return edpi > 0 ? CM_K / (edpi * GAMES[game].yaw) : 0;
}
function edpiFromCm(game, cm) {
  return CM_K / (cm * GAMES[game].yaw);
}
function proEdpiRange(game) {
  return { low: Math.round(edpiFromCm(game, PRO_CM.max)), high: Math.round(edpiFromCm(game, PRO_CM.min)) };
}
// 카운트당 회전 각도(°) — 인브라우저 에임 테스트에서 사용
function degPerCount(game, sens) {
  return sens * GAMES[game].yaw;
}
function convertSens(from, to, sens) {
  return (sens * GAMES[from].yaw) / GAMES[to].yaw;
}

/* ---------- 인게임 감도 ---------- */
function prescribeIngame({ game, dpi, sens, grip, symptoms }) {
  const g = GAMES[game];
  const has = (s) => symptoms.includes(s);
  const cm = cmFromEdpi(game, calcEdpi(dpi, sens));
  const gripCm = GRIPS[grip].targetCm;
  const notes = [];
  let target = cm;

  if (has('overflick')) {
    const cut = cm < 25 ? 0.2 : cm < PRO_CM.min ? 0.15 : cm <= PRO_CM.max ? 0.1 : 0.05;
    target = cm / (1 - cut);
    notes.push(`플릭 오버슈트 → 감도 하향. 현재 감도가 높을수록 폭을 키움 (기준 −${Math.round(cut * 100)}%).`);
  }
  if (has('late') && !has('overflick') && cm > PRO_CM.max) {
    target = cm * 0.92;
    notes.push('감도가 프로 평균대보다 낮아 피킹 후 조준 전환이 늦어짐 → 감도 +8%.');
  }
  if (has('jitter')) {
    const lo = Math.max(PRO_CM.min, gripCm - 8);
    const hi = Math.min(PRO_CM.max, gripCm + 8);
    let next = clamp(target, lo, hi);
    if (next === target) next = target + (gripCm - target) * 0.5;
    if (Math.abs(next - target) > 0.5) {
      notes.push(`미세 떨림 → ${GRIPS[grip].label} 그립 기준 프로 평균대 eDPI ${Math.round(edpiFromCm(game, hi))}–${Math.round(edpiFromCm(game, lo))}로 보정.`);
    }
    target = next;
  }
  if (!notes.length) notes.push('감도 관련 증상 없음 → 현재 감도 유지.');
  if (dpi < 800) notes.push(`DPI ${dpi} → 800 또는 1600으로 올리고 같은 eDPI로 감도를 낮추면 미세 조준 해상도가 올라감.`);
  if (dpi > 3200) notes.push('DPI 3200 초과 → 센서 스무딩 구간일 수 있어 800–1600 권장.');

  const recSens = round(CM_K / (target * dpi * g.yaw), g.decimals);
  const recEdpi = Math.round(dpi * recSens);

  // 조준경 배율 감도
  let scope = 1.0;
  let scopeWhy = '기본값 1.00 — 비조준 감도와 같은 손 감각 유지.';
  if (has('overflick')) {
    scope = 0.9;
    scopeWhy = '조준경 상태 플릭이 지나치기 쉬움 → 0.90으로 제동 여유 확보.';
  } else if (has('jitter')) {
    scope = 0.95;
    scopeWhy = '확대 시 미세 떨림이 배율만큼 커짐 → 0.95로 안정화.';
  }

  const other = game === 'valorant' ? 'cs2' : 'valorant';
  return {
    current: { sens, edpi: Math.round(calcEdpi(dpi, sens)) },
    recommended: { sens: recSens, edpi: recEdpi },
    changePct: sens > 0 ? round(((recSens - sens) / sens) * 100, 1) : 0,
    pro: proEdpiRange(game),
    scope: { name: g.scopeName, value: scope.toFixed(2), why: scopeWhy },
    converted: { game: GAMES[other].label, sens: round(convertSens(game, other, recSens), GAMES[other].decimals) },
    notes,
  };
}

/* ---------- 마우스 펌웨어 & 폼팩터 ---------- */
function prescribeMouse({ grip, weight, polling, symptoms, recCm }) {
  const has = (s) => symptoms.includes(s);

  // 폴링레이트: 증상 + PC 병목(8K는 CPU 프레임타임 스파이크 위험)
  const want = has('jitter') || has('late') ? 4000 : 2000;
  let recPoll;
  let pollWhy;
  if (polling === 8000) {
    recPoll = 4000;
    pollWhy = '8K는 CPU 인터럽트 부하로 프레임타임 스파이크 위험. 4K가 체감 이득 대비 안정적. 실측기에서 7,000Hz 이상 꾸준하고 게임 중 프레임 드랍이 없을 때만 8K 유지.';
  } else if (polling < want) {
    recPoll = want;
    pollWhy = want === 4000
      ? '떨림·반응 지연 증상 → 4K로 보고 간격 0.25ms. 240Hz 이상 모니터와 최신 6코어 이상 CPU 기준, 끊기면 2K.'
      : '1K 대비 보고 간격 1.0 → 0.5ms, CPU 부담은 낮음.';
  } else {
    recPoll = polling;
    pollWhy = '현재 폴링레이트 유지. 실측기로 실제 보고율이 설정값을 따라가는지 확인.';
  }

  const lod = recCm >= 40 || grip === 'fingertip'
    ? { value: 'Low (1mm)', why: '저감도·잦은 리프트 구간 → 마우스를 들 때 커서 흔들림 최소화.' }
    : { value: 'Mid (2mm)', why: '리프트 빈도가 낮은 고감도 구간 → 패드 표면 인식 안정성 우선.' };

  let motionSync;
  if (recPoll >= 2000) {
    motionSync = { value: 'ON', why: `${hz(recPoll)}에서 추가 지연 약 ${round(500 / recPoll, 3)}ms로 무시 가능, 보고 간격이 균일해짐.` };
  } else if (has('late')) {
    motionSync = { value: 'OFF', why: '1K에서는 약 0.5ms 지연이 추가돼 반응 지연 증상에 불리.' };
  } else {
    motionSync = { value: 'ON', why: '1K에서 보고 간격을 균일하게 맞춰 트래킹이 매끄러워짐 (지연 약 0.5ms).' };
  }

  const debounce = has('late')
    ? { value: '0–1 ms', why: '광학 스위치는 0ms 가능. 기계식 스위치는 더블클릭 방지 위해 2ms 이상.' }
    : { value: '2 ms', why: '반응성과 더블클릭 방지의 균형점. 광학 스위치면 0ms까지 내려도 무방.' };

  // 폼팩터: 안정성(오버슈트·떨림) vs 민첩성(반응 지연)
  const stab = (has('overflick') ? 2 : 0) + (has('jitter') ? 1 : 0);
  const agi = has('late') ? 2 : 0;
  const need = stab > agi ? 'stability' : agi > stab ? 'agility' : 'balanced';
  const shells = {
    palm: { stability: '인체공학 비대칭형 (후면 높은 험프)', agility: '저중심 비대칭형 경량', balanced: '인체공학 비대칭형 중형' },
    claw: { stability: '후면 험프 대칭형', agility: '후면 험프 대칭형 (좁은 허리)', balanced: '후면 험프 대칭형' },
    fingertip: { stability: '소형 대칭형 (낮은 험프, 넓은 전면)', agility: '소형 핑거팁 쉘 (짧은 길이·낮은 높이)', balanced: '소형 핑거팁 쉘' },
  };
  const lengths = { palm: '123–130 mm', claw: '117–124 mm', fingertip: '105–117 mm' };

  let recWeight = weight;
  let weightWhy = '현재 무게대 유지.';
  if (need === 'stability' && weight === 'ultralight') {
    recWeight = 'standard';
    weightWhy = '초경량은 관성이 작아 제동이 어려움 → 50–65g로 정지 안정성 확보.';
  } else if (need === 'agility' && weight === 'heavy') {
    recWeight = 'standard';
    weightWhy = '65g 이상은 출발·정지 관성이 커 반응이 늦어짐 → 50–65g 권장.';
  } else if (need === 'agility' && weight === 'standard' && grip === 'fingertip') {
    recWeight = 'ultralight';
    weightWhy = '핑거팁은 손끝 힘만 쓰므로 50g 미만에서 반응성이 가장 좋음.';
  }

  return {
    polling: { current: polling, value: recPoll, why: pollWhy },
    lod,
    motionSync,
    debounce,
    shell: { value: shells[grip][need], length: lengths[grip], need: { stability: '안정성 우선', agility: '민첩성 우선', balanced: '균형' }[need] },
    weight: { current: weight, value: recWeight, why: weightWhy },
  };
}

/* ---------- 자석축 키보드 ---------- */
function prescribeKeyboard({ game, keyboard, symptoms }) {
  const has = (s) => symptoms.includes(s);
  const rules = socdRules(game);
  if (keyboard !== 'hall') {
    return {
      type: 'mechanical',
      rules,
      notes: [
        '입력 지점 약 2.0mm 고정 → 리셋 지점까지 키를 완전히 떼야 브레이킹이 시작됨.',
        has('strafe')
          ? '탄 튐 → 반대 키를 누르기 전에 기존 키를 먼저 뗄 것. 아래 A/D 테스터에서 겹침(Overlap)이 0ms가 되도록 연습.'
          : '반대 키를 짧게 탭하는 카운터 스트레이핑 유지. A/D 테스터로 간격(Gap) 확인.',
        '키보드 디바운스 설정이 있다면 1–5ms 최소값.',
      ],
    };
  }

  const v = game === 'cs2'
    ? { ad: 0.8, ws: 1.2, rtPress: 0.15, rtRelease: 0.15, bottomDz: 0.1 }
    : { ad: 1.0, ws: 1.2, rtPress: 0.15, rtRelease: 0.15, bottomDz: 0.1 };
  const notes = [];

  if (has('late')) {
    Object.assign(v, { ad: 0.5, ws: 1.0, rtPress: 0.1, rtRelease: 0.1 });
    notes.push('반응 지연 → A/D 입력 지점을 0.5mm로 얕게, RT 0.10mm로 피킹 시작·정지를 앞당김.');
  }
  if (has('strafe')) {
    // 뗌을 더 민감하게: 손을 떼는 순간 이동 입력이 끊겨야 감속이 바로 시작됨
    v.rtRelease = 0.1;
    v.rtPress = Math.max(v.rtPress, 0.2);
    v.ad = Math.min(v.ad, 0.8);
    notes.push('브레이킹 탄 튐 → 뗌 0.10mm로 기존 키를 즉시 끊고, 누름은 0.20mm로 두어 손가락 떨림에 의한 재입력 방지.');
  }
  notes.push('W/S는 A/D보다 깊게 두어 앉기·점프 키와 섞인 오입력 방지.');
  notes.push('의도치 않은 재입력이 생기면 RT 누름을 0.25mm까지 올릴 것.');

  return { type: 'hall', values: v, rules, notes };
}

function socdRules(game) {
  if (game === 'cs2') {
    return {
      title: 'CS2 SOCD / Snap Tap',
      items: [
        'Valve 공식 매치메이킹: SOCD·Snap Tap 등 입력 자동화 감지 시 매치에서 퇴장될 수 있음.',
        'FACEIT 등 서드파티 리그·주요 대회: 사용 금지.',
        '래피드 트리거·입력 지점 조절은 허용.',
      ],
    };
  }
  return {
    title: 'VALORANT SOCD / Snap Tap',
    items: [
      'VCT 등 Riot 공식 대회: 사용 금지.',
      '랭크: SOCD 계열 기능은 제재·감지 대상이 될 수 있어 OFF 권장.',
      '래피드 트리거·입력 지점 조절은 허용.',
    ],
  };
}

/* ---------- 종합 ---------- */
function diagnose(input) {
  const ingame = prescribeIngame(input);
  const recCm = cmFromEdpi(input.game, ingame.recommended.edpi);
  const mouse = prescribeMouse({ ...input, recCm });
  const keyboard = prescribeKeyboard(input);
  return { input, ingame, mouse, keyboard };
}

function formatPrescription(rx) {
  const { input: i, ingame: s, mouse: m, keyboard: k } = rx;
  const L = [];
  L.push(`세팅 처방전 — ${GAMES[i.game].label}`);
  L.push(`입력  DPI ${i.dpi} / 감도 ${i.sens} / ${GRIPS[i.grip].label} 그립 / ${WEIGHTS[i.weight].label} / ${i.polling}Hz / ${KEYBOARDS[i.keyboard]}`);
  L.push(`증상  ${i.symptoms.length ? i.symptoms.map((x) => SYMPTOMS[x]).join(', ') : '없음'}`);
  L.push('');
  L.push('[인게임]');
  L.push(`eDPI          ${s.current.edpi} → ${s.recommended.edpi}  (프로 평균대 ${s.pro.low}–${s.pro.high})`);
  L.push(`감도          ${s.current.sens} → ${s.recommended.sens}  (${s.changePct > 0 ? '+' : ''}${s.changePct}%)`);
  L.push(`${s.scope.name}  ${s.scope.value}`);
  L.push(`${s.converted.game} 환산   ${s.converted.sens}`);
  s.notes.forEach((n) => L.push(`- ${n}`));
  L.push('');
  L.push('[마우스]');
  L.push(`폴링레이트    ${hz(m.polling.current)} → ${hz(m.polling.value)}`);
  L.push(`LOD           ${m.lod.value}`);
  L.push(`Motion Sync   ${m.motionSync.value}`);
  L.push(`디바운스      ${m.debounce.value}`);
  L.push(`쉘            ${m.shell.value} / ${m.shell.length}`);
  L.push(`무게          ${WEIGHTS[m.weight.current].label} → ${WEIGHTS[m.weight.value].label}`);
  L.push('');
  if (k.type === 'hall') {
    const v = k.values;
    L.push('[자석축 키보드]');
    L.push(`A/D 입력 지점 ${v.ad.toFixed(2)} mm`);
    L.push(`W/S 입력 지점 ${v.ws.toFixed(2)} mm`);
    L.push(`RT 누름/뗌    ${v.rtPress.toFixed(2)} / ${v.rtRelease.toFixed(2)} mm`);
    L.push(`하단 데드존   ${v.bottomDz.toFixed(2)} mm`);
  } else {
    L.push('[키보드 — 일반 기계식]');
  }
  k.notes.forEach((n) => L.push(`- ${n}`));
  L.push(`${k.rules.title}: ${k.rules.items.join(' ')}`);
  return L.join('\n');
}

const Diagnosis = {
  GAMES, GRIPS, WEIGHTS, POLLING, KEYBOARDS, SYMPTOMS, PRO_CM,
  calcEdpi, cmFromEdpi, edpiFromCm, proEdpiRange, degPerCount, convertSens, hz, round,
  prescribeIngame, prescribeMouse, prescribeKeyboard, socdRules, diagnose, formatPrescription,
};
export default Diagnosis;
