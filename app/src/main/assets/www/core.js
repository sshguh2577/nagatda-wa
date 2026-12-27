// 나갔다와 규칙 계산. 화면이나 폰 기능은 쓰지 않는다 (test/core.test.js에서 그대로 검사한다)
(function (root) {
  'use strict';
  const HOUR = 36e5, MIN = 6e4, DAY = 864e5;
  const DSH = 4; // 하루는 새벽 4시에 바뀐다
  const DOW = ['일', '월', '화', '수', '목', '금', '토'];
  const LADDER = [1.0, 1.5, 2.0, 2.2, 2.5, 2.8, 3.1, 3.5, 4.0, 4.5, 5.0, 5.5, 6.0]; // 정한 운동(km). 한 칸은 약 10~15%
  const TOTALS = [3.0, 3.5, 4.0, 4.5, 5.0, 5.5, 6.0, 7.0, 8.0]; // 하루 총 걷기(km)
  const TOTAL_AUTO_MAX = 5.0; // 저절로 올리는 건 5km(약 7천 걸음)까지
  const FLOOR_KM = 1.0, FLOOR_MAX = 2; // 힘든 날 출석 거리와 한 주에 쓸 수 있는 횟수
  const NEED_RATE = 0.75; // 보통 출석: 그날 목표의 75%
  const ADD_MAX = 1.0; // 하루에 더 얹는 거리
  const OTHER_CAP = 5.0; // 다른 운동은 하루 5km까지만 거리로 쳐 준다
  const EXT_STEPS = 3000, SAME_DAY_MAX = 4; // 외부 일정이 있는 날의 걸음, 당일 등록 횟수(한 달)
  const PASS_ANCHOR = '2026-12-27', PASS_WEEKS = 2; // 휴식권: 2주에 1장
  const NEAR_M = 200; // 사진은 출발지에서 이만큼 떨어져서
  const DUP = 8, NEAR_DUP = 12; // 사진 닮은 정도(64칸 중 다른 칸 수)

  /* ---------- 날짜 ---------- */
  const pad2 = n => (n < 10 ? '0' : '') + n;
  const fmt = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  const parts = k => { const p = k.split('-'); return [+p[0], +p[1] - 1, +p[2]]; };
  const at = (k, h, m) => { const p = parts(k); return new Date(p[0], p[1], p[2], h, m || 0).getTime(); };
  const keyOf = ms => fmt(new Date(ms - DSH * HOUR));
  const addDays = (k, n) => { const p = parts(k); return fmt(new Date(p[0], p[1], p[2] + n, 12)); };
  const dow = k => new Date(at(k, 12)).getDay();
  const dayStart = k => at(k, DSH);
  const weekStart = k => addDays(k, -dow(k));
  const diffDays = (a, b) => Math.round((at(b, 12) - at(a, 12)) / DAY);
  const weekKeys = wk => [0, 1, 2, 3, 4, 5, 6].map(i => addDays(wk, i));
  const label = (k, withDow) => { const p = parts(k); return (p[1] + 1) + '월 ' + p[2] + '일' + (withDow ? ' ' + DOW[dow(k)] + '요일' : ''); };
  const r1 = n => Math.round(n * 10) / 10;
  const r2 = n => Math.round(n * 100) / 100;
  const km1 = n => (Math.round(n * 10) / 10).toFixed(1);
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  /* ---------- 처음 상태 ---------- */
  function fresh(now) {
    const k = keyOf(now);
    return {
      v: 1, created: now, start: k,
      me: { h: 0, w: 0, stride: 0 },
      set: {
        restDow: 6, strDows: [1, 3, 5], meals: null, dawn: false, region: 'mokpo', noodleMax: 1, breaks: 2,
        n: { morning: { on: true, h: 7, m: 45 }, b1: { on: true, h: 12, m: 45 }, b2: { on: true, h: 15, m: 30 }, evening: { on: true, h: 17, m: 0 }, night: { on: true, h: 21, m: 0 }, thu: { on: true, h: 20, m: 0 }, fri: { on: true, h: 19, m: 0 } }
      },
      weeks: {}, days: {}, sessions: [], sched: [], str: { push: 0, squat: 0, plank: 0, ok: {}, ng: {}, log: [] }, tests: [], wlog: [], meta: {}
    };
  }
  // 예전 기록에 없는 칸을 채운다
  function normalize(db, now) {
    const f = fresh(now), o = Object.assign({}, f, db || {});
    o.me = Object.assign({}, f.me, o.me); o.set = Object.assign({}, f.set, o.set);
    o.set.n = Object.assign({}, f.set.n, o.set.n); o.str = Object.assign({}, f.str, o.str); o.meta = o.meta || {};
    ['weeks', 'days'].forEach(k => { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; });
    ['sessions', 'sched', 'tests', 'wlog'].forEach(k => { if (!Array.isArray(o[k])) o[k] = []; });
    return o;
  }

  /* ---------- 걸음과 거리 ---------- */
  // 한 걸음 길이(m). GPS로 잰 기록이 있으면 그것, 없으면 키의 41.4%, 키도 없으면 0.7m
  function stride(me) { return me && me.stride > 0.4 ? me.stride : me && me.h > 100 ? r2(me.h * 0.00414) : 0.7; }
  function learnStride(db) {
    const xs = db.sessions.filter(s => !s.del && s.by === 'gps' && s.steps >= 600 && s.gps >= 500 && !s.flags.length && !(s.run > s.gps * 0.2)).slice(-8).map(s => s.gps / s.steps).filter(x => x > 0.45 && x < 1.0).sort((a, b) => a - b);
    if (xs.length >= 2) db.me.stride = Math.round(xs[Math.floor(xs.length / 2)] * 1000) / 1000;
    return db.me.stride;
  }
  // 폰이 잰 값(raw)으로 인정할 거리를 정한다
  function judge(raw, strideM) {
    const flags = [], stepKm = (raw.steps || 0) * strideM / 1000, gpsKm = (raw.dist || 0) / 1000;
    let km, by;
    if (raw.kind === 'in') { km = stepKm; by = 'step'; }
    else if ((raw.fixes || 0) >= 5 && gpsKm > 0.03) {
      if (stepKm > 0.05 && gpsKm > stepKm * 1.6 + 0.05) { km = stepKm * 1.2; by = 'step'; flags.push('fast'); } // 걸음에 비해 너무 멀리 감(차, 자전거)
      else if (stepKm > 0.05 && gpsKm < stepKm * 0.6) { km = stepKm; by = 'step'; flags.push('weak'); } // GPS가 자주 끊김
      else { km = gpsKm; by = 'gps'; if (stepKm <= 0.05) flags.push('nostep'); }
    } else { km = stepKm; by = 'step'; flags.push('nogps'); }
    if ((raw.fast || 0) > 300) flags.push('ride');
    if (raw.mock) flags.push('mock');
    const sec = Math.max(1, raw.sec || 0);
    return { km: r2(raw.mock ? 0 : km), by: by, flags: flags, runKm: r2(Math.min(km, (raw.run || 0) / 1000)), pace: km > 0.05 ? Math.round(sec / km) : 0 };
  }
  // 걷기 1km에 쓰는 열량(가만히 있을 때보다 더 쓰는 양). 걷기 3.8 MET, 시속 5km 기준. 달린 거리는 약 1.4배로 본다
  function kcal(km, runKm, w) { return w > 30 ? Math.round(0.56 * w * ((km - (runKm || 0)) + (runKm || 0) * 1.6)) : 0; }

  /* ---------- 다른 운동 ---------- */
  // met: 가볍게, 보통, 힘들게. 2024 신체활동 목록(pacompendium.com) 값에 맞춘 어림값
  const ACTS = [
    { id: 'bike', name: '자전거', met: [4.0, 6.8, 8.0] },
    { id: 'hike', name: '등산', met: [5.3, 6.0, 7.0] },
    { id: 'tread', name: '러닝머신', met: [3.8, 5.8, 8.3] },
    { id: 'swim', name: '수영', met: [5.0, 6.0, 8.0] },
    { id: 'ball', name: '구기 운동', met: [5.5, 6.0, 7.0] },
    { id: 'stair', name: '계단 오르기', met: [4.5, 6.0, 8.0] },
    { id: 'etc', name: '기타', met: [3.0, 4.0, 6.0] }
  ];
  const act = id => ACTS.find(a => a.id === id) || ACTS[ACTS.length - 1];
  const eqKm = (id, min, eff) => r1(act(id).met[clamp(eff, 0, 2)] * (min / 60) / 0.76); // 걷기 1km = 3.8 MET로 12분 = 0.76

  /* ---------- 식사 ---------- */
  const SLOT = ['b', 'l', 'd'];
  const MEAL_GOOD = { rice: 1, mix: 1, noodle: 1 }; // 제대로 먹은 끼니로 치는 것
  const NEED_GOOD = 2; // 하루에 제대로 먹을 끼니
  // 그날 식사를 채웠는지: 세 끼를 다 적고, 두 끼는 제대로 먹고, 면이나 배달은 한 주에 정한 횟수까지
  function mealState(db, k) {
    const m = (db.days[k] || {}).meals || {}, v = SLOT.map(s => m[s]).filter(Boolean), o = { n: v.length, good: v.filter(x => MEAL_GOOD[x]).length, noodle: 0 };
    weekKeys(weekStart(k)).forEach(d => { if (d <= k) { const q = (db.days[d] || {}).meals || {}; SLOT.forEach(s => { if (q[s] === 'noodle') o.noodle++; }); } });
    o.over = v.indexOf('noodle') >= 0 && o.noodle > db.set.noodleMax;
    o.ok = o.n === SLOT.length && o.good >= NEED_GOOD && !o.over;
    return o;
  }
  // 몸무게가 바뀌는 빠르기로 밥 양을 정한다. 3주 넘게 재야 판단하고, 살을 뺄 필요가 없는 몸이면 줄이지 않는다
  function riceAdvice(db, nowKey) {
    const L = (db.wlog || []).filter(x => x.key >= addDays(nowKey, -42) && x.key <= nowKey).sort((a, b) => (a.key < b.key ? -1 : 1)), a = L[0], b = L[L.length - 1], wk = L.length > 1 ? diffDays(a.key, b.key) / 7 : 0;
    if (wk < 3) return { rice: 1, st: '' };
    const rate = r2((a.w - b.w) / a.w / wk * 100), bmi = db.me.h > 100 ? b.w / Math.pow(db.me.h / 100, 2) : 0;
    return { rice: rate < 0.1 && bmi >= 25 ? 0.67 : 1, st: rate > 1 ? 'fast' : rate < 0.1 ? 'same' : 'good', rate: rate, from: a, to: b };
  }

  /* ---------- 한 주의 목표 ---------- */
  const weekOf = (db, k) => db.weeks[weekStart(k)] || null;
  function goalKm(db, k) { const w = weekOf(db, k); return LADDER[w ? w.lv : 2]; }
  function totalKm(db, k) { const w = weekOf(db, k); return Math.max(TOTALS[w ? w.tot : 2], goalKm(db, k) + 1); }
  const isRest = (db, k) => dow(k) === db.set.restDow;
  const isStr = (db, k) => db.set.strDows.indexOf(dow(k)) >= 0 && !isRest(db, k);

  // 새 주가 시작되면 지난주 결과로 이번 주 거리를 정한다
  function rollWeeks(db, nowKey) {
    const wk = weekStart(nowKey);
    if (db.weeks[wk]) return null;
    const prevs = Object.keys(db.weeks).filter(k => k < wk).sort();
    if (!prevs.length) { db.weeks[wk] = { lv: db.set.lv0 == null ? 2 : db.set.lv0, tot: db.set.tot0 == null ? 2 : db.set.tot0, why: '처음 정한 거리예요.' }; return db.weeks[wk]; }
    const pk = prevs[prevs.length - 1], p = db.weeks[pk], w = weekSum(db, pk, nowKey);
    let lv = p.lv, tot = p.tot, why;
    const gap = diffDays(pk, wk) / 7;
    const last = lastActive(db, nowKey);
    if (gap > 1 || (last && diffDays(last, nowKey) >= 7)) { lv = Math.max(0, lv - 1); why = '일주일 넘게 쉬어서 한 단계 낮춰 다시 시작해요.'; }
    else if (w.active < 4) why = '지난주는 일정이나 쉬는 날이 많아서 거리를 그대로 둬요.';
    else if (w.pain) why = '아팠던 날이 있어서 거리를 그대로 둬요.';
    else if (w.done >= w.goal * 0.9 && w.att >= w.active - 1) { lv = Math.min(LADDER.length - 1, lv + 1); why = '지난주 거리를 채워서 한 단계 올렸어요.'; }
    else if (w.done < w.goal * 0.5) { lv = Math.max(0, lv - 1); why = '지난주에 절반을 못 채워서 한 단계 낮췄어요. 다시 쌓으면 돼요.'; }
    else why = '지난주에 조금 모자라서 같은 거리로 한 번 더 해요.';
    if (w.totDays >= 3) {
      if (w.totOk >= 5 && TOTALS[tot] < TOTAL_AUTO_MAX) tot++;
      else if (w.totOk <= 1 && w.totDays >= 5 && tot > 0) tot--;
    }
    db.weeks[wk] = { lv: lv, tot: tot, why: why, from: p.lv };
    return db.weeks[wk];
  }
  function lastActive(db, nowKey) { let m = ''; db.sessions.forEach(s => { if (!s.del && s.key <= nowKey && s.key > m) m = s.key; }); Object.keys(db.days).forEach(k => { if (k <= nowKey && k > m && (db.days[k].other || []).length) m = k; }); return m || null; }

  /* ---------- 하루 ---------- */
  function schedOf(db, k) { return db.sched.find(x => !x.del && x.from <= k && k <= x.to) || null; }
  const isPre = (x, k) => x.at < dayStart(k); // 그날이 시작되기 전에 적어 둔 일정인지
  function sameDayUsed(db, k) { const m = k.slice(0, 7); return db.sched.filter(x => !x.del && x.type === 'busy' && x.from.slice(0, 7) === m && !isPre(x, x.from)).length; }

  // 그날 잰 것들을 모은다
  function raw(db, k) {
    const d = db.days[k] || {}, ss = db.sessions.filter(s => s.key === k && !s.del);
    const o = { ss: ss, km: 0, runKm: 0, brk: 0, photo: false, indoor: false, oth: 0, othAll: 0, steps: d.steps ? d.steps.n : null, str: !!(d.str && d.str.done), d: d };
    ss.forEach(s => { o.km += s.km; o.runKm += s.runKm || 0; if (s.kind === 'brk' && s.ok) o.brk++; if (s.kind === 'in') o.indoor = true; if ((s.photos || []).some(p => p.ok)) o.photo = true; });
    (d.other || []).forEach(x => { o.othAll += x.eq; if (x.proof) { o.oth += x.eq; o.photo = true; } });
    o.oth = Math.min(OTHER_CAP, o.oth);
    o.ex = r2(o.km + o.oth);
    const st = stride(db.me);
    o.walk = o.steps != null ? Math.max(o.steps * st / 1000, o.km) : null; // 하루 총 걷기
    return o;
  }

  // 일정이 있는 날을 지켰는지: ok / wait(물어볼 것이 남음) / no
  function extState(db, k, x, o, nowKey) {
    if (x.type === 'sick') return 'ok';
    const moved = (o.steps != null && o.steps >= EXT_STEPS) || o.km >= 0.3 || o.brk > 0;
    if (x.type === 'trip') return (moved && (o.photo || (o.d.extPhoto && o.d.extPhoto.ok))) || (o.steps != null && o.steps >= 6000) ? 'ok' : k < nowKey ? 'idle' : 'wait';
    if (isPre(x, k)) return moved ? 'ok' : k < nowKey ? 'no' : 'wait';
    if (x.confirm === 'no') return 'no';
    if (!moved || !(o.d.extPhoto && o.d.extPhoto.ok)) return k < nowKey ? 'no' : 'wait';
    return x.confirm === 'yes' ? 'ok' : 'ask';
  }

  // 한 주를 통째로 판정한다. 돌려주는 st:
  // before future rest today att floor extra makeup ext trip idle sick ask filled pass miss wait
  function week(db, wk, nowKey) {
    const keys = weekKeys(wk), out = {}, misses = [];
    let floors = 0;
    keys.forEach(k => {
      const o = raw(db, k), x = schedOf(db, k), goal = goalKm(db, k), need = Math.max(FLOOR_KM, r2(goal * NEED_RATE));
      const good = o.ex >= need - 1e-6, low = o.ex >= FLOOR_KM - 1e-6;
      const canFloor = floors < FLOOR_MAX;
      const attended = o.photo && (good || (low && canFloor));
      const e = { key: k, o: o, x: x, goal: goal, need: canFloor ? FLOOR_KM : need, floorLeft: Math.max(0, FLOOR_MAX - floors), strNeed: isStr(db, k) && !x, total: totalKm(db, k) };
      const rest = isRest(db, k);
      if (k < db.start) e.st = 'before';
      else if (attended) { e.st = rest ? 'extra' : good ? 'att' : 'floor'; if (!good && !rest) floors++; }
      else if (k > nowKey) e.st = x ? (x.type === 'sick' ? 'sick' : 'trip') : rest ? 'rest' : 'future';
      else if (x) {
        const s = extState(db, k, x, o, nowKey);
        e.ext = s;
        if (s === 'ok') e.st = x.type === 'trip' ? 'trip' : x.type === 'sick' ? 'sick' : 'ext';
        else if (s === 'idle') e.st = 'idle';
        else if (s === 'ask') e.st = 'ask';
        else if (s === 'wait') e.st = 'today';
        else e.st = 'miss';
      } else if (rest) e.st = k === nowKey ? 'rest' : 'rest';
      else e.st = k === nowKey ? 'today' : 'miss';
      // 하루를 채우는 네 가지. 실내로 하라는 날씨였으면 거리는 1km까지만 본다
      const bad = o.ss.some(s => s.wx && s.wx.st === 'in');
      e.meal = mealState(db, k);
      e.fill = { ex: o.ex >= (bad ? FLOOR_KM : goal) - 0.02, walk: bad || (o.walk == null ? o.km : o.walk) >= e.total - 0.05, str: !e.strNeed || o.str, meal: e.meal.ok };
      e.full = attended && !rest && e.fill.ex && (e.fill.walk || o.walk == null) && e.fill.str && e.fill.meal;
      if (e.st === 'miss') misses.push(k);
      out[k] = e;
    });
    // 토요일 보충: 가장 가까운 빠진 날 하나를 채운다
    const sat = keys.find(k => isRest(db, k)), se = sat && out[sat];
    if (misses.length && se) {
      const near = misses[misses.length - 1];
      if (se.st === 'extra') { out[near].st = 'filled'; se.st = 'makeup'; misses.pop(); }
      else if (nowKey <= sat && se.st !== 'trip' && se.st !== 'sick') { out[near].st = 'wait'; se.can = true; misses.pop(); }
    }
    return { wk: wk, days: keys.map(k => out[k]), by: out, misses: misses, floors: floors };
  }
  // 휴식권까지 넣어 마지막 판정을 한다 (2주 묶음 안에서 앞 주부터 차례로)
  function weekFull(db, wk, nowKey) {
    const idx = Math.floor(diffDays(PASS_ANCHOR, wk) / 7), first = addDays(wk, -7 * (((idx % PASS_WEEKS) + PASS_WEEKS) % PASS_WEEKS));
    let left = 1, res = null;
    for (let i = 0; i < PASS_WEEKS; i++) {
      const w = week(db, addDays(first, 7 * i), nowKey);
      if (left && w.misses.length) { const k = w.misses[w.misses.length - 1]; w.by[k].st = 'pass'; w.misses.pop(); left--; }
      w.passLeft = left;
      if (w.wk === wk) { res = w; }
    }
    // 같은 묶음의 뒤 주가 쓴 것도 남은 장수에 반영한다
    res.passLeft = left;
    return res;
  }
  const DONE = { att: 1, floor: 1, extra: 1, makeup: 1, ext: 1, trip: 1 };
  function dayOf(db, k, nowKey) { return weekFull(db, weekStart(k), nowKey).by[k]; }

  function streak(db, nowKey) {
    let n = 0, wk = weekStart(nowKey), guard = 0;
    while (guard++ < 200) {
      const w = weekFull(db, wk, nowKey);
      for (let i = 6; i >= 0; i--) {
        const e = w.days[i];
        if (e.key > nowKey || e.st === 'future') continue;
        if (e.st === 'before') return n;
        if (e.st === 'miss') return n;
        if (DONE[e.st]) n++;
      }
      wk = addDays(wk, -7);
      if (addDays(wk, 6) < db.start) return n;
    }
    return n;
  }

  // 한 주 합계
  function weekSum(db, wk, nowKey) {
    const w = weekFull(db, wk, nowKey), r = { goal: 0, done: 0, att: 0, active: 0, floors: w.floors, runKm: 0, brk: 0, str: 0, strNeed: 0, totOk: 0, totDays: 0, pain: false, noodle: 0, mealOk: 0, more: 0, full: 0, w: w };
    w.days.forEach(e => {
      if (e.st === 'before') return;
      const off = e.x && e.x.type !== undefined;
      if (!isRest(db, e.key) && !off) { r.active++; r.goal += e.goal; if (e.strNeed) r.strNeed++; }
      r.done += e.o.ex; r.runKm += e.o.runKm; r.brk += e.o.brk; if (e.o.str) r.str++;
      if (DONE[e.st]) r.att++;
      if (e.x && e.x.type === 'sick') r.pain = true;
      if (e.key < nowKey && e.o.walk != null) { r.totDays++; if (e.o.walk >= e.total - 0.05) r.totOk++; }
      const m = e.o.d.meals || {}, mx = e.o.d.mx || {};
      Object.keys(m).forEach(s => { if (m[s] === 'noodle') r.noodle++; if (mx[s]) r.more++; });
      if (e.key <= nowKey) { if (e.meal.ok) r.mealOk++; if (e.full) r.full++; }
    });
    r.goal = r1(r.goal); r.done = r2(r.done); r.runKm = r2(r.runKm);
    return r;
  }

  // 남은 거리를 남은 날에 나눈다. fc = {날짜: 'go'|'care'|'in'}
  function plan(db, nowKey, fc) {
    fc = fc || {};
    const wk = weekStart(nowKey), s = weekSum(db, wk, nowKey), remain = Math.max(0, r2(s.goal - s.done));
    const list = [];
    s.w.days.forEach(e => {
      if (e.key < nowKey || e.key < db.start || (e.x && e.key >= nowKey)) return;
      const rest = isRest(db, e.key), done = e.key === nowKey ? e.o.ex : 0;
      list.push({ key: e.key, rest: rest, st: fc[e.key] || 'go', known: !!fc[e.key], base: rest ? 0 : Math.max(0, r2(e.goal - done)), goal: e.goal, add: 0, cut: 0 });
    });
    let need = r2(Math.max(0, remain - list.reduce((a, d) => a + d.base, 0)));
    const short = need;
    list.forEach(d => { if (d.st === 'in' && !d.rest) { d.cut = Math.max(0, r2(d.base - FLOOR_KM)); need = r2(need + d.cut); } });
    const pour = (f, cap) => list.filter(f).forEach(d => { if (need > 0.04) { const x = Math.min(cap(d), need); d.add = r2(d.add + x); need = r2(need - x); } });
    pour(d => d.st === 'go' && !d.rest, () => ADD_MAX);
    pour(d => d.rest && d.st !== 'in', d => d.goal);
    list.filter(d => d.cut > 0).forEach(d => { const back = Math.min(d.cut, need); d.cut = r2(d.cut - back); need = r2(need - back); }); // 못 옮긴 만큼은 실내에서
    pour(d => d.st === 'care' && !d.rest, () => ADD_MAX / 2);
    pour(d => d.rest && d.st === 'in', d => d.goal);
    list.forEach(d => { d.km = r1(Math.max(0, d.base + d.add - d.cut)); });
    return { remain: remain, short: short, left: need > 0.04 ? r1(need) : 0, days: list, sum: s };
  }

  /* ---------- 날씨 ---------- */
  const RAIN_BIG = [65, 82, 95, 96, 99], SNOW_BIG = [75, 86], FREEZE = [56, 57, 66, 67], RAIN = [51, 53, 55, 61, 63, 80, 81], SNOW = [71, 73, 77, 85];
  const has = (a, x) => a.indexOf(x) >= 0;
  const RANK = { go: 0, care: 1, 'in': 2 };
  function worse(o, st, why) { if (RANK[st] > RANK[o.st]) { o.st = st; o.why = [why]; } else if (st === o.st && st !== 'go') o.why.push(why); }
  const num = (x, d) => (typeof x === 'number' && isFinite(x) ? x : d);
  // 지금 나가도 되는지
  function stageNow(wx, now) {
    const o = { st: 'go', why: [] };
    if (!wx || !wx.current) return null;
    const c = wx.current, ap = num(c.apparent_temperature, 10), t = num(c.temperature_2m, 10), code = c.weather_code, wind = num(c.wind_speed_10m, 0), pr = num(c.precipitation, 0);
    let pastP = 0, pastS = 0, low = t, nextS = 0;
    const H = wx.hourly || {}, T = H.time || [];
    T.forEach((s, i) => {
      const h = new Date(s).getTime();
      if (h > now - DAY && h <= now) { pastP += num(H.precipitation && H.precipitation[i], 0); pastS += num(H.snowfall && H.snowfall[i], 0); if (h > now - 14 * HOUR) low = Math.min(low, num(H.temperature_2m && H.temperature_2m[i], t)); }
      else if (h > now && h <= now + 3 * HOUR) nextS += num(H.snowfall && H.snowfall[i], 0);
    });
    const pm = num(wx.pm25, 0);
    if (ap <= -10) worse(o, 'in', '체감온도가 ' + Math.round(ap) + '°예요');
    if (pastS + nextS >= 5) worse(o, 'in', '눈이 많이 쌓였어요');
    if (has(FREEZE, code)) worse(o, 'in', '닿자마자 어는 비가 와요');
    if (has(SNOW_BIG, code)) worse(o, 'in', '눈이 많이 와요');
    if (has(RAIN_BIG, code) || (pr >= 5 && !has(SNOW, code))) worse(o, 'in', code >= 95 ? '천둥번개가 쳐요' : '비가 많이 와요');
    if (wind >= 14) worse(o, 'in', '바람이 아주 세요');
    if (pm >= 76) worse(o, 'in', '초미세먼지가 매우 나빠요');
    if (ap >= 35) worse(o, 'in', '너무 더워요');
    if (o.st !== 'in') {
      if (ap <= -5) worse(o, 'care', '체감온도가 ' + Math.round(ap) + '°예요');
      if (has(SNOW, code)) worse(o, 'care', '눈이 조금 와요');
      else if (has(RAIN, code) || pr > 0) worse(o, 'care', '비가 조금 와요');
      if ((pastP > 0.3 || pastS > 0) && low <= 0 && t <= 2) worse(o, 'care', '길이 얼었을 수 있어요');
      if (wind >= 9) worse(o, 'care', '바람이 세요');
      if (pm >= 36) worse(o, 'care', '초미세먼지가 나빠요');
      if (ap >= 33) worse(o, 'care', '더워요. 해가 진 뒤가 나아요');
    }
    return o;
  }
  // 앞으로 며칠 (하루 예보)
  function stageDays(wx) {
    const D = wx && wx.daily, out = {};
    if (!D || !D.time) return out;
    D.time.forEach((k, i) => {
      const g = n => num(D[n] && D[n][i], 0), code = D.weather_code ? D.weather_code[i] : 0, hi = num(D.apparent_temperature_max && D.apparent_temperature_max[i], 10), prob = num(D.precipitation_probability_max && D.precipitation_probability_max[i], 100);
      const rain = g('precipitation_sum'), snow = g('snowfall_sum'), wind = g('wind_speed_10m_max');
      let st = 'go', icon = 'sun';
      if (snow > 0.2) icon = 'snow'; else if (rain >= 1) icon = 'rain'; else if (code >= 2) icon = 'cloud';
      if (snow >= 5 || rain - snow >= 20 || hi <= -8 || wind >= 14 || hi >= 35 || has(FREEZE, code)) st = 'in';
      else if ((prob >= 50 && (snow > 0.2 || rain >= 1)) || hi <= -3 || wind >= 10 || hi >= 33) st = 'care';
      const why = st === 'in' ? (snow >= 5 ? '눈 많이' : rain - snow >= 20 ? '비 많이' : hi <= -8 ? '많이 추움' : wind >= 14 ? '바람 아주 셈' : hi >= 35 ? '많이 더움' : '어는 비')
        : st === 'care' ? (prob >= 50 && snow > 0.2 ? '눈' : prob >= 50 && rain >= 1 ? '비' : hi <= -3 ? '추움' : wind >= 10 ? '바람 셈' : '더움') : '';
      out[k] = { st: st, icon: icon, why: why, hi: Math.round(num(D.temperature_2m_max && D.temperature_2m_max[i], 0)), lo: Math.round(num(D.temperature_2m_min && D.temperature_2m_min[i], 0)), rise: D.sunrise ? D.sunrise[i] : '', set: D.sunset ? D.sunset[i] : '' };
    });
    return out;
  }
  const stagesOnly = days => { const o = {}; Object.keys(days).forEach(k => { o[k] = days[k].st; }); return o; };

  /* ---------- 사진 ---------- */
  const POP = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
  function ham(a, b) { if (!a || !b || a.length !== b.length) return 64; let n = 0; for (let i = 0; i < a.length; i++) n += POP[parseInt(a[i], 16) ^ parseInt(b[i], 16)]; return n; }
  // 최근 30일 사진과 견준다
  function similar(db, p, nowKey) {
    let best = { d: 64, key: '' };
    const from = addDays(nowKey, -30);
    const see = (q, k) => { if (!q || q.name === p.name) return; const d = q.sha && q.sha === p.sha ? 0 : ham(q.dh, p.dh); if (d < best.d) best = { d: d, key: k }; };
    db.sessions.forEach(s => { if (s.key >= from) (s.photos || []).forEach(q => see(q, s.key)); });
    Object.keys(db.days).forEach(k => { if (k >= from) { const d = db.days[k]; see(d.extPhoto, k); (d.other || []).forEach(x => see(x.photo, k)); } });
    return best;
  }
  // 사진 한 장을 확인한다. ctx = {kind:'out'|'in'|'any', from:출발지에서 거리(m)|null}
  function checkPhoto(db, p, ctx, nowKey) {
    const bad = [], warn = [], sim = similar(db, p, nowKey);
    if (sim.d <= DUP) bad.push(sim.key === nowKey ? '오늘 찍은 다른 사진과 거의 같아요' : label(sim.key) + ' 사진과 거의 같아요');
    else if (sim.d <= NEAR_DUP) warn.push(label(sim.key) + ' 사진과 비슷해요');
    if (p.exif === 'off') bad.push('사진 속 날짜가 오늘이 아니에요');
    else if (p.exif === 'odd') warn.push('사진 속 시각이 지금과 달라요');
    if (p.sd != null && p.sd < 6) bad.push('너무 어둡거나 아무것도 안 보여요');
    if (ctx.kind === 'out') {
      if (ctx.from == null) warn.push('위치를 못 잡아서 거리는 확인 못 했어요');
      else if (ctx.from < NEAR_M) bad.push('출발한 곳에서 ' + Math.round(ctx.from) + 'm예요. ' + NEAR_M + 'm 넘게 가서 찍어 주세요');
    }
    return { ok: !bad.length, bad: bad, warn: warn, sim: sim.d };
  }

  /* ---------- 맨몸운동 ---------- */
  const PUSH_AT = [['desk', '책상 짚고', 41], ['knee', '무릎 대고', 49], ['low', '30cm 높이 짚고', 55], ['floor', '바닥에서', 64]]; // 손에 실리는 무게(몸무게의 %)
  const PUSH = []; PUSH_AT.forEach(a => [6, 8, 10].concat(a[0] === 'floor' ? [12, 15] : []).forEach(n => PUSH.push({ at: a[0], name: a[1], pct: a[2], n: n, sets: 3 })));
  const steps3 = (at, name, ns) => ns.map(n => ({ at: at, name: name, n: n, sets: 3 }));
  const SQUAT = steps3('chair', '의자에 닿기', [8, 10, 12, 15, 20]).concat(steps3('free', '의자 없이', [10, 12, 15, 20]));
  const PLANK = steps3('knee', '무릎 대고', [20, 30, 40]).concat(steps3('toe', '발끝으로', [15, 20, 30, 40, 50, 60]));
  const STR = { push: PUSH, squat: SQUAT, plank: PLANK };
  const STR_NAME = { push: '팔굽혀펴기', squat: '스쿼트', plank: '플랭크' };
  // 바닥에서 몇 개 하는지로 시작 칸을 정한다. 첫 세트를 마쳤을 때 3~6개쯤 더 할 수 있는 자리다(무게 비율과 반복 횟수로 어림)
  function pushStart(max) { const T = [[20, 13], [17, 12], [14, 11], [12, 10], [10, 9], [8, 8], [6, 7], [5, 6], [3, 5], [1, 3], [0, 2]]; return T.find(t => (max || 0) >= t[0])[1]; }
  function strStart(max) { return { push: pushStart(max), squat: max >= 10 ? 2 : max >= 3 ? 1 : 0, plank: max >= 10 ? 4 : max >= 5 ? 3 : max >= 1 ? 1 : 0 }; }
  // 예전 판은 바닥에서 몇 개를 하든 책상부터 시작하게 했다. 한 번만 맞는 자리로 올린다
  function fixStr(db) {
    if (db.meta.sv >= 1) return false;
    db.meta.sv = 1;
    const t = db.tests[db.tests.length - 1]; if (!t) return false;
    const a = strStart(t.push); let ch = false;
    ['push', 'squat', 'plank'].forEach(x => { if ((db.str[x] || 0) < a[x]) { db.str[x] = a[x]; ch = true; } });
    if (ch) { db.str.ok = {}; db.str.ng = {}; }
    return ch;
  }
  // got = 세트마다 한 양, spare = 더 할 수 있었던 정도(0: 0~1개, 1: 2~3개, 2: 4개 넘게)
  function strNext(str, ex, got, spare, hurt) {
    const list = STR[ex], i = clamp(str[ex] || 0, 0, list.length - 1), t = list[i], hit = got.length >= t.sets && got.every(x => x >= t.n);
    str.ok = str.ok || {}; str.ng = str.ng || {};
    if (hurt) { str.ok[ex] = 0; str.ng[ex] = 0; return 'hurt'; }
    if (hit && spare >= 1) {
      str.ng[ex] = 0; str.ok[ex] = (str.ok[ex] || 0) + spare; // 2~3개 남으면 두 번 이어서, 4개 넘게 남으면 바로 올린다
      if (str.ok[ex] >= 2) { str.ok[ex] = 0; if (i < list.length - 1) { str[ex] = i + 1; return 'up'; } }
      return 'good';
    }
    if (hit) { str.ng[ex] = 0; return 'same'; }
    str.ok[ex] = 0; str.ng[ex] = (str.ng[ex] || 0) + 1;
    if (str.ng[ex] >= 2) { str.ng[ex] = 0; if (i > 0) { str[ex] = i - 1; return 'down'; } }
    return 'retry';
  }

  /* ---------- 알림 ---------- */
  function alarms(db, now, wxDays) {
    const out = [], nk = keyOf(now), n = db.set.n;
    const put = (id, k, c, title, text, open, minAt) => { if (!c || !c.on) return; const t = Math.max(at(k, c.h, c.m), minAt || 0); if (t > now + 3e4) out.push({ id: id + k, at: t, title: title, text: text, open: open || 'home' }); };
    for (let i = 0; i < 8; i++) {
      const k = addDays(nk, i), w = weekFull(db, weekStart(k), nk), e = w.by[k], prev = i <= 1 ? dayOf(db, addDays(k, -1), nk) : null, goal = goalKm(db, k), wd = wxDays && wxDays[k];
      if (k < db.start || (DONE[e.st] && e.st !== 'ext' && e.st !== 'trip' && k === nk && e.full)) continue;
      const done = k === nk && DONE[e.st], d = dow(k), rest = isRest(db, k), x = e.x;
      if (x && x.type === 'sick') continue;
      if (x && x.type === 'trip') { if (!done) put('t', k, n.evening, '오늘 여행 사진 한 장', '사진 한 장과 ' + EXT_STEPS.toLocaleString() + '걸음이면 출석이에요.', 'home'); continue; }
      if (x) { // 외부 일정
        if (!isPre(x, k) && x.confirm == null) put('q', k, n.night, '정말 하루 종일 일정이었어요?', '눌러서 답해 주세요. 답이 없으면 오늘은 출석으로 안 쳐요.', 'ask');
        else if (!done) put('q', k, n.night, '5분만 걷고 올까요?', '일정이 있는 날은 ' + EXT_STEPS.toLocaleString() + '걸음이나 5분 산책이면 돼요.', 'home');
        continue;
      }
      if (rest) {
        const missed = w.days.some(y => y.st === 'wait' || y.st === 'miss');
        if (!done && missed) put('m', k, n.morning, '오늘은 보충할 수 있는 날이에요', '이번 주에 빠진 날 하나를 오늘 채울 수 있어요.', 'home', sun(wd, k, db));
        if (e.meal.n < 3) put('f', k, n.night, '오늘 먹은 걸 적어 주세요', '쉬는 날에도 세 끼를 적으면 이번 주 식사에 들어가요.', 'meal');
        continue;
      }
      const two = prev && (prev.st === 'miss' || prev.st === 'pass' || prev.st === 'wait');
      const sky = !wd ? '' : wd.st === 'in' ? ' 예보: ' + wd.why + '. 실내에서 걸어도 돼요.' : wd.st === 'care' ? ' 예보: ' + wd.why + '. 나가기 전에 날씨를 보세요.' : '';
      if (!done) {
        put('m', k, n.morning, two ? '어제 쉬었으니 오늘은 1km만 나가요' : '나갈 시간이에요', '오늘 운동은 ' + km1(goal) + 'km예요. ' + km1(e.need) + 'km를 넘기고 사진을 찍으면 출석이에요.' + sky, 'home', sun(wd, k, db));
        put('e', k, n.evening, '저녁에 나갈 기회가 남았어요', '오늘 ' + (k === nk && e.o.ex > 0 ? km1(e.o.ex) + 'km 걸었어요. ' : '') + km1(e.need) + 'km를 넘기면 출석이에요.', 'home');
        put('n', k, n.night, two ? '이틀 연속은 비우지 말아요' : '오늘 출석이 아직이에요', '1km는 12분쯤이에요. 밖이 안 좋으면 실내 걷기로 해도 돼요.', 'home');
      }
      else {
        const L = []; if (e.strNeed && !e.o.str) L.push('맨몸운동 15분'); if (e.meal.n < 3) L.push('식사 적기');
        if (L.length) put('f', k, n.night, '오늘 하루가 거의 찼어요', '남은 것: ' + L.join(', '), e.meal.n < 3 ? 'meal' : 'home');
      }
      const b = k === nk ? e.o.brk : 0;
      if (b < 1) put('b1', k, n.b1, '5분만 걷고 올까요?', '점심 뒤가 가장 밝고 따뜻해요.', 'brk');
      if (b < 2 && db.set.breaks >= 2) put('b2', k, n.b2, '잠깐 일어나서 5분만', '오래 앉아 있었으면 한 바퀴 돌고 와요.', 'brk');
      if (d === 4) put('w', k, n.thu, '이번 주 남은 거리를 볼까요?', '금요일과 토요일에 할 양을 나눠 뒀어요.', 'week');
      if (d === 5) put('r', k, n.fri, '한 주 점검할 시간이에요', '이번 주 기록을 한 장으로 만들어 보낼 수 있어요.', 'report');
    }
    return out.sort((a, b) => a.at - b.at).slice(0, 60);
  }
  // 새벽을 꺼 두면 해가 뜬 뒤에만 부른다
  function sun(wd, k, db) { if (db.set.dawn) return 0; const r = wd && wd.rise ? new Date(wd.rise).getTime() : 0; return r ? r + 5 * MIN : 0; }

  /* ---------- 한 주 점검 글 ---------- */
  const ST_NAME = { att: '출석', floor: '1km 출석', extra: '쉬는 날 운동', makeup: '보충', ext: '외부 일정', trip: '여행', idle: '여행(쉼)', sick: '아파서 쉼', ask: '확인 전', filled: '보충으로 채움', pass: '휴식권', miss: '결석', wait: '보충 기다림', rest: '쉬는 날', today: '오늘', future: '', before: '시작 전' };
  function report(db, wk, nowKey) {
    const s = weekSum(db, wk, nowKey), L = [];
    L.push('나갔다와 한 주 점검 (' + label(wk) + '~' + label(addDays(wk, 6)) + ')');
    L.push('걸은 거리 ' + km1(s.done) + ' / ' + km1(s.goal) + 'km, 출석 ' + s.att + '일, 맨몸운동 ' + s.str + ' / ' + s.strNeed + '번, 낮 산책 ' + s.brk + '번');
    s.w.days.forEach(e => {
      if (e.st === 'before' || e.st === 'future') return;
      const bits = [];
      if (e.o.km > 0) bits.push(km1(e.o.km) + 'km');
      (e.o.d.other || []).forEach(x => bits.push(act(x.act).name + ' ' + x.min + '분' + (x.proof ? '' : '(확인 없음)')));
      if (e.o.steps != null) bits.push(e.o.steps.toLocaleString() + '걸음');
      if (e.x && e.x.type === 'busy') bits.push('외부 일정: ' + (e.x.why || '이유 없음') + (isPre(e.x, e.key) ? '' : ' (당일 등록)'));
      const fl = []; e.o.ss.forEach(x => x.flags.forEach(f => { if (FLAG[f] && fl.indexOf(FLAG[f]) < 0) fl.push(FLAG[f]); }));
      if (fl.length) bits.push('확인할 것: ' + fl.join(', '));
      L.push(DOW[dow(e.key)] + ' ' + (ST_NAME[e.st] || '') + (e.full ? ' (꽉 참)' : '') + (bits.length ? ' · ' + bits.join(', ') : ''));
    });
    L.push('식사를 채운 날 ' + s.mealOk + '일, 네 가지를 다 한 날 ' + s.full + '일' + (s.noodle ? ', 면·배달 ' + s.noodle + '번' : '') + (s.more ? ', 정량보다 많이 ' + s.more + '끼' : ''));
    return L.join('\n');
  }
  const FLAG = { fast: '걸음에 비해 너무 멀리 감', weak: 'GPS가 끊김', nogps: '위치를 못 잡음', nostep: '걸음이 안 잡힘', ride: '차처럼 빠른 구간', mock: '가짜 위치', clock: '폰 시계가 다름', cut: '중간에 끊김', sh: '삼성헬스 걸음과 많이 다름' };

  root.NCore = {
    HOUR, MIN, DAY, DSH, DOW, LADDER, TOTALS, FLOOR_KM, FLOOR_MAX, ADD_MAX, EXT_STEPS, SAME_DAY_MAX, NEAR_M, ACTS, STR, STR_NAME, PUSH_AT, ST_NAME, FLAG, DONE,
    keyOf, addDays, dow, dayStart, weekStart, weekKeys, diffDays, label, at, km1, r1, r2, clamp, fresh, normalize, stride, learnStride, judge, kcal, act, eqKm, goalKm, totalKm, isRest, isStr, rollWeeks,
    schedOf, isPre, sameDayUsed, raw, week: weekFull, dayOf, streak, weekSum, plan, stageNow, stageDays, stagesOnly, ham, similar, checkPhoto, pushStart, strStart, fixStr, strNext, SLOT, mealState, riceAdvice, alarms, report
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.NCore;
})(typeof window !== 'undefined' ? window : globalThis);
