(function () {
  'use strict';
  const C = NCore, R = NArt, I = R.ICON, A = window.Android || {};
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const call = (n, ...a) => { try { return A[n] ? A[n](...a) : undefined; } catch (e) { return undefined; } };
  const json = (s, d) => { try { return s ? JSON.parse(s) : d; } catch (e) { return d; } };
  const now = () => Date.now() + (window.__shift || 0);
  const two = n => (n < 10 ? '0' : '') + n;
  const hm = ms => { const d = new Date(ms); return two(d.getHours()) + ':' + two(d.getMinutes()); };
  const mmss = s => Math.floor(s / 60) + ':' + two(Math.floor(s % 60));
  const mins = s => { const m = Math.max(1, Math.round(s / 60)); return m >= 60 ? Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + m % 60 + '분' : '') : m + '분'; };
  const up1 = v => (Math.ceil(Math.max(0, v) * 10 - 1e-6) / 10).toFixed(1);
  const comma = n => Math.round(n).toLocaleString('ko-KR');
  const REGIONS = { mokpo: { name: '목포', lat: 34.81, lon: 126.39 } };
  const MEALS = { rice: ['밥', '천원 조식, 학식, 집밥, 국밥'], mix: ['쉐이크와 밥', '쉐이크에 밥 반 공기나 계란, 과일을 더함'], shake: ['쉐이크만', '하루에 한 끼까지가 좋아요'], light: ['간단히', '빵, 과일, 삼각김밥'], noodle: ['면이나 배달', '짜장면, 라면, 치킨, 햄버거'], none: ['안 먹음', ''] };
  const SLOTS = [['b', '아침'], ['l', '점심'], ['d', '저녁']];
  const RICE = { same: '3주 넘게 몸무게가 그대로라 밥을 3분의 2공기로 줄여요.', fast: '몸무게가 너무 빨리 줄어요. 밥 한 공기를 다 먹고, 쉐이크만 먹는 끼니를 없애요.', good: '알맞게 줄고 있어요. 지금 양을 지켜요.' };
  // 한 끼 정량. 질병관리청 식생활평가지수에서 19~64세 남자가 만점을 받는 하루 횟수(고기·생선·달걀·콩 5번, 채소 8번)를 세 끼로 나눴다
  const amount = v => ({ rice: '밥 ' + (C.riceAdvice(db, nk).rice < 1 ? '3분의 2공기' : '한 공기') + ', 고기나 생선은 손바닥만큼(계란이면 두 개), 채소 반찬은 김치 말고 한두 접시예요. 국은 건더기부터 먹어요.', mix: '쉐이크 한 잔에 밥 반 공기나 고구마 하나, 계란 하나, 채소나 과일을 조금 더해요.', noodle: '한 그릇이에요. 곱빼기와 공깃밥은 빼고, 국물은 남겨요.' }[v] || '');
  const DAY_MISS = ['하늘이 반쯤 나오게', '표지판이나 간판 하나', '내 신발과 걷는 길', '나무나 풀', '물이 있는 곳(바다, 개천, 웅덩이)', '길이 멀리 이어진 모습', '건물 하나를 통째로', '횡단보도나 신호등', '벤치나 의자', '계단이나 오르막'];
  const NIGHT_MISS = ['불 켜진 가로등', '불 켜진 간판', '신호등', '내 신발과 걷는 길', '창문에 불이 켜진 건물', '밝은 곳에 있는 표지판'];

  let db, nk, tab = 'home', mon = null, wkOff = 0, stat = {}, live = null, timer = 0, upd = null, pend = null, tmp = {}, back = [];

  /* ---------- 저장과 알림 ---------- */
  let alT = 0;
  const wxDays = () => (db.meta.wx ? C.stageDays(db.meta.wx.data) : {});
  function pushAlarms() { clearTimeout(alT); if (db.meta.on) call('setAlarms', JSON.stringify(C.alarms(db, now(), wxDays()))); }
  function save() {
    db.meta.saved = now();
    if (call('saveData', JSON.stringify(db)) === false) toast('저장을 못 했어요. 폰 저장 공간을 확인해 주세요');
    clearTimeout(alT); alT = setTimeout(pushAlarms, 500);
  }
  const day = k => db.days[k] || (db.days[k] = {});
  let toT = 0;
  function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toT); toT = setTimeout(() => e.classList.remove('on'), 2600); }

  /* ---------- 날씨와 하늘 ---------- */
  const wxNow = () => (db.meta.wx && now() - db.meta.wx.t < 3 * C.HOUR ? db.meta.wx.data : null);
  const stage = () => { const w = wxNow(); return w ? C.stageNow(w, now()) : null; };
  function sunOf(k) { const d = wxDays()[k]; return { up: d && d.rise ? new Date(d.rise).getTime() : C.at(k, 7, 35), down: d && d.set ? new Date(d.set).getTime() : C.at(k, 17, 40) }; }
  function tod() {
    const t = now(), d = new Date(t), k = d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()), s = sunOf(k);
    if (t < s.up - 50 * C.MIN || t > s.down + 45 * C.MIN) return 'night';
    if (t < s.up + 25 * C.MIN) return 'dawn';
    return t > s.down - 30 * C.MIN ? 'dusk' : 'day';
  }
  const SNOWY = [71, 73, 75, 77, 85, 86];
  function sky() {
    const w = wxNow(), c = w && w.current; if (!c) return 'cloud';
    const x = c.weather_code;
    return SNOWY.indexOf(x) >= 0 ? 'snow' : x >= 51 ? 'rain' : x >= 2 ? 'cloud' : 'sun';
  }
  const SKY_KO = { sun: '맑음', cloud: '흐림', rain: '비', snow: '눈' };
  function whiteGround() {
    const w = wxNow(); if (!w || !w.hourly) return sky() === 'snow';
    let s = 0; w.hourly.time.forEach((t, i) => { const h = new Date(t).getTime(); if (h <= now() && h > now() - 36 * C.HOUR) s += w.hourly.snowfall[i] || 0; });
    return sky() === 'snow' || (s >= 1 && w.current.temperature_2m < 5);
  }
  function getWeather(force) {
    const r = REGIONS[db.set.region] || REGIONS.mokpo;
    if (force || !db.meta.wx || now() - db.meta.wx.t > 30 * C.MIN) call('weather', r.lat, r.lon);
  }

  /* ---------- 걸음 합치기 ---------- */
  function setSteps(k, o) {
    const s = Object.assign({}, (db.days[k] || {}).steps, o), c = [s.sh, s.app].filter(x => x > 0);
    s.n = c.length ? Math.max.apply(null, c) : s.all > 0 ? s.all : null;
    if (s.n == null) { if (db.days[k]) delete db.days[k].steps; return; }
    day(k).steps = s;
  }
  function onSteps(m) { Object.keys(m).forEach(k => { if (k >= C.addDays(nk, -10) && k <= nk) setSteps(k, { app: m[k].n || 0, p: m[k].p ? 1 : 0, capp: m[k].c || 0, cp: m[k].cp ? 1 : 0 }); }); }
  function askHealth() {
    if (!stat.hcOk) return;
    const from = C.addDays(nk, -7);
    tmp.win = db.sessions.filter(s => !s.del && s.shs == null && s.key >= from && s.kind !== 'in').slice(-10);
    call('health', JSON.stringify({ from: from, windows: tmp.win.map(s => [s.t0, s.t1]) }));
  }
  function onHealth(h) {
    db.meta.hc = { t: now(), ok: !!h.ok, why: h.why || '', msg: h.msg || '' };
    if (h.ok) {
      Object.keys(h.days || {}).forEach(k => { if (k <= nk) setSteps(k, { sh: h.days[k].sh || 0, all: h.days[k].all || 0 }); });
      (h.windows || []).forEach((v, i) => {
        const s = (tmp.win || [])[i]; if (!s || v == null || v < 1) return;
        s.shs = v; if (s.steps > 300 && v < s.steps * 0.5 && s.flags.indexOf('sh') < 0) s.flags.push('sh');
      });
      tmp.ses = (h.sessions || []).map(x => Object.assign({ key: C.keyOf(x.t0), min: Math.round((x.t1 - x.t0) / C.MIN) }, x));
      const any = Object.keys(h.days || {}).some(k => h.days[k].sh > 0); if (any) db.meta.shSeen = now();
    }
    save(); draw();
  }
  function sync() { stat = json(call('status'), stat) || {}; onSteps(json(call('stepDays'), {}) || {}); askHealth(); getWeather(); }
  const lateNow = () => new Date(now()).getHours() < C.DSH;

  /* ---------- 제목과 도움말 ---------- */
  const H = (t, small, g) => '<h2><span>' + t + (g ? '<button class="q" data-act="help" data-g="' + g + '" aria-label="' + t + ' 설명 보기">?</button>' : '') + '</span>' + (small ? '<small>' + small + '</small>' : '') + '</h2>';
  const ye = w => w + ((w.charCodeAt(w.length - 1) - 0xAC00) % 28 ? '이에요' : '예요');

  /* ---------- 표지판 ---------- */
  const row = (name, v, unit) => { const d = v <= 0.001; return '<div class="br' + (d ? ' done' : '') + '">' + (d ? I.check : I.up) + '<b>' + name + '</b><span class="v num">' + (d ? '도착' : typeof v === 'number' ? up1(v) + '<i>' + (unit || 'km') + '</i>' : v) + '</span></div>'; };
  function left(e, p, km) {
    const me = p.days.find(d => d.key === e.key), done = C.DONE[e.st];
    return { att: done ? 0 : Math.max(0, e.need - e.o.ex - km), goal: Math.max(0, (me ? me.km : e.goal - e.o.ex) - km), tot: Math.max(0, e.total - Math.max(e.o.walk == null ? e.o.km : e.o.walk, km && db.cur ? (db.cur.walk0 || 0) + km : 0)), me: me };
  }
  function board(e, p, km, photo) {
    const L = left(e, p, km), rest = C.isRest(db, e.key);
    let h;
    if (e.x && e.x.type !== 'sick' && !e.o.ex && !km) {
      const st = e.o.steps || 0, need = Math.max(0, C.EXT_STEPS - st), ph = e.o.d.extPhoto && e.o.d.extPhoto.ok;
      h = '<div class="br' + (need ? '' : ' done') + '">' + (need ? I.up : I.check) + '<b>걸음</b><span class="v num">' + (need ? comma(need) : '도착') + '</span></div>';
      if (e.x.type === 'trip' || !C.isPre(e.x, e.key)) h += '<div class="br' + (ph ? ' done' : '') + '">' + (ph ? I.check : I.up) + '<b>사진</b><span class="v num">' + (ph ? '도착' : '1<i>장</i>') + '</span></div>';
    } else if (rest && !e.can && !C.DONE[e.st]) h = '<div class="br"><span></span><b>쉬는 날</b><span></span></div>' + row('하루 전체', L.tot);
    else {
      const wait = !C.DONE[e.st] && L.att <= 0.001 && !photo;
      h = (wait ? '<div class="br">' + I.up + '<b>' + (e.can ? '보충' : '출석') + '</b><span class="v num" style="font:700 17px/1 system-ui">사진만</span></div>' : row(e.can ? '보충' : '출석', L.att)) + (rest ? '' : row('오늘 운동', L.goal)) + row('하루 전체', L.tot);
    }
    return '<div class="board"><div>' + h + '</div></div>';
  }
  function wxPlate() {
    const w = wxNow(), s = stage(); if (!w || !s) return '<div class="aux">날씨를 아직 못 받았어요</div>';
    const c = w.current, t = Math.round(c.temperature_2m) + '°', f = Math.round(c.apparent_temperature);
    const ic = s.st === 'in' ? I.stop : s.st === 'care' ? I.care : '', sm = '<small>지금 ' + t + ', 체감 ' + f + '°</small>';
    return '<div class="aux">' + ic + '<span>' + (s.st === 'go' ? '나가기 좋아요' : s.why.slice(0, 2).map(esc).join('<br>')) + sm + '</span></div>';
  }

  /* ---------- 오늘 ---------- */
  function fcNow() { const o = C.stagesOnly(wxDays()), s = stage(); if (s) o[nk] = s.st; return o; }
  function sentence(e, L, p) {
    const y = C.dayOf(db, C.addDays(nk, -1), nk).st, rest = C.isRest(db, nk);
    if (e.st === 'before') return '출석은 내일부터 시작해요. 지금 나가서 채우면 오늘이 첫날이에요.';
    if (e.x && e.x.type === 'sick') return '오늘은 쉬는 날로 적어 뒀어요. 나아지면 다시 걸어요.';
    if (e.full) return '오늘 할 걸 다 했어요.';
    if (e.st === 'makeup') return '빠진 날 하나를 채웠어요.';
    if (C.DONE[e.st] && L.goal > 0.04 && !rest && !e.x) return '출석했어요. 목표까지 ' + up1(L.goal) + 'km 남았어요.';
    if (C.DONE[e.st] && !rest && !e.x) { const l = [!e.fill.walk && '하루 전체 거리', !e.fill.str && '맨몸운동', !e.fill.meal && '식사'].filter(Boolean); return '출석했어요.' + (l.length ? ' 오늘 남은 건 ' + ye(l.join(', ')) + '.' : ''); }
    if (C.DONE[e.st]) return '오늘 출석했어요.';
    if (e.x) return e.x.type === 'trip' ? '여행 중이에요. 사진 한 장과 3,000걸음이면 출석이에요.' : '하루 종일 일정이 있는 날이에요. 3,000걸음이나 5분 산책이면 돼요.';
    if (e.can) { const m = C.week(db, C.weekStart(nk), nk).days.find(d => d.st === 'wait'); return C.km1(e.need) + 'km 걷고 사진을 찍으면 ' + (m ? C.DOW[C.dow(m.key)] + '요일이' : '빠진 날이') + ' 채워져요.'; }
    if (rest) return '쉬는 날이에요. 가볍게 걷는 건 좋아요.';
    if (!e.o.photo && e.o.ex >= e.need) return '거리는 채웠어요. 다시 나가서 사진을 찍으면 출석이에요.';
    if (e.o.ex > 0.04) return C.km1(e.o.ex) + 'km 걸었어요. ' + up1(e.need - e.o.ex) + 'km만 더 걸으면 출석 거리예요.';
    if (nk > db.start && (y === 'miss' || y === 'pass' || y === 'wait')) return '어제 쉬었으니 오늘은 1km만이라도 나가요.';
    if (!e.floorLeft) return '이번 주 1km 출석은 다 썼어요. 오늘은 ' + C.km1(e.need) + 'km부터 출석이에요.';
    return C.km1(e.need) + 'km를 넘기고 사진을 찍으면 출석이에요.';
  }
  function notes(e, L) {
    let h = '';
    const n = (cls, html) => { h += '<div class="note ' + cls + '">' + html + '</div>'; };
    if (upd) n('g', '<b>새 버전 ' + esc(upd.name) + '이 나왔어요</b><p class="sub">' + esc(upd.note) + '</p><div class="row"><button class="btn sm sign" data-act="up-get">받아서 설치</button><button class="btn sm line" data-act="up-later">나중에</button></div>');
    const ask = [nk, C.addDays(nk, -1)].map(k => C.schedOf(db, k)).find(x => x && x.type === 'busy' && x.confirm == null && !C.isPre(x, x.from) && (x.from < nk || new Date(now()).getHours() >= 20 || new Date(now()).getHours() < C.DSH));
    if (ask) n('', '<b>정말 하루 종일 일정이었어요?</b><p>' + esc(ask.why) + '</p><div class="row"><button class="btn sm sign" data-act="ext-yes" data-id="' + ask.id + '">네, 하루 종일이었어요</button><button class="btn sm line" data-act="ext-no" data-id="' + ask.id + '">아니요</button></div>');
    if (e.x && e.x.type !== 'sick' && (e.x.type === 'trip' || !C.isPre(e.x, nk)) && !(e.o.d.extPhoto && e.o.d.extPhoto.ok) && !e.o.photo) n('b', '<b>' + (e.x.type === 'trip' ? '오늘 여행 사진 한 장' : '일정 사진 한 장') + '</b><p class="sub">있는 곳이 보이게 찍어 주세요. 사람 얼굴은 빼고요.</p><div class="row"><button class="btn sm sign" data-act="ext-photo">' + I.cam + '사진 찍기</button></div>');
    if (stat.sdk && (!stat.loc || !stat.step)) n('r', '<b>거리를 재려면 권한이 필요해요</b><p class="sub">' + (!stat.loc ? '위치 ' : '') + (!stat.step ? '신체 활동(걸음) ' : '') + '권한이 꺼져 있어요.</p><div class="row"><button class="btn sm sign" data-act="req" data-w="' + (!stat.loc ? 'loc' : 'step') + '">켜기</button></div>');
    else if (stat.sdk && !stat.notif && !db.meta.noNotif) n('', '<b>알림이 꺼져 있어요</b><div class="row"><button class="btn sm sign" data-act="req" data-w="notif">켜기</button><button class="btn sm line" data-act="no-notif">안 켤래요</button></div>');
    const w = db.weeks[C.weekStart(nk)];
    if (w && w.from != null && !w.seen) n('g', '<b>이번 주는 하루 ' + C.km1(C.goalKm(db, nk)) + 'km예요</b><p>' + esc(w.why) + '</p><div class="row"><button class="btn sm line" data-act="wk-ok">알겠어요</button></div>');
    if (db.meta.svNote) { const u = C.STR.push[db.str.push]; n('g', '<b>팔굽혀펴기 시작 자세를 올렸어요</b><p>책상은 너무 쉬워서, 바닥에서 ' + (db.tests.slice(-1)[0] || {}).push + '개 한다고 적은 것에 맞춰 ' + u.name + ' ' + u.n + '개부터 해요. 안 맞으면 운동 화면에서 한 칸씩 바꿔요.</p><div class="row"><button class="btn sm line" data-act="sv-ok">알겠어요</button></div>'); }
    if (L.me && L.me.add > 0.04 && !C.DONE[e.st]) n('b', '이번 주 모자란 거리에서 ' + C.km1(L.me.add) + 'km를 오늘에 더했어요.');
    else if (L.me && L.me.cut > 0.04) n('b', '밖이 안 좋아서 ' + C.km1(L.me.cut) + 'km는 마른 날로 옮겼어요.');
    return h;
  }
  // 하루를 채우는 네 가지
  function cells(e) {
    const f = e.fill, a = [['오늘 운동', f.ex], ['하루 전체', f.walk]]; if (e.strNeed) a.push(['맨몸운동', f.str]); a.push(['식사', f.meal, e.meal.n < 3 ? e.meal.n + '/3' : '']);
    return { n: a.filter(x => x[1]).length, all: a.length, html: '<div class="four">' + a.map(x => '<div class="' + (x[1] ? 'ok' : '') + '">' + (x[1] ? I.check : '<i></i>') + '<span>' + x[0] + (!x[1] && x[2] ? ' <small class="num">' + x[2] + '</small>' : '') + '</span></div>').join('') + '</div>' };
  }
  function fillBox(e) {
    if (e.st === 'before' || e.x || C.isRest(db, e.key)) return '';
    const c = cells(e); return '<section class="sec">' + H(e.full ? '오늘 하루가 꽉 찼어요' : '하루 채우기', c.n + ' / ' + c.all, 'fill') + c.html + '</section>';
  }
  function roadList(e) {
    const n = db.set.n, L = [], t = new Date(now()), cur = t.getHours() < C.DSH ? 1440 : t.getHours() * 60 + t.getMinutes();
    const item = (min, o) => L.push(Object.assign({ min: min }, o));
    const main = e.o.ss.filter(s => s.kind !== 'brk'), brk = e.o.ss.filter(s => s.kind === 'brk'), clk = c => two(c.h) + ':' + two(c.m), mn = c => c.h * 60 + c.m;
    e.o.ss.slice().sort((a, b) => a.t0 - b.t0).forEach(s => { const d = new Date(s.t0); item(d.getHours() * 60 + d.getMinutes() + (d.getHours() < C.DSH ? 1440 : 0), { ok: s.kind !== 'brk' || s.ok, time: hm(s.t0), t: (s.kind === 'in' ? '실내 걷기' : s.kind === 'brk' ? '5분 산책' : '밖에서 걷기') + ' ' + C.km1(s.km) + 'km', x: mins(s.sec) + (s.kind === 'brk' ? (s.ok ? '' : ', 4분이 안 돼서 산책으로는 안 쳤어요') : (s.photos || []).some(p => p.ok) ? ', 사진 있음' : ', 사진 없음'), act: 'ses', id: s.id, b: '보기' }); });
    (e.o.d.other || []).forEach((x, i) => item(x.min0 || 1200, { ok: true, time: '', t: C.act(x.act).name + ' ' + x.min + '분', x: x.proof ? '걷기 ' + C.km1(x.eq) + 'km만큼으로 쳤어요' : '확인할 게 없어서 거리에는 안 넣었어요', act: 'oth-del', id: i, b: '지우기' }));
    const dn = C.DONE[e.st], rest = C.isRest(db, nk);
    if (!main.length && !dn && !(e.x && e.x.type) && (!rest || e.can)) item(mn(n.morning), { time: clk(n.morning), t: '아침에 나가기', x: '못 나가면 저녁에도 할 수 있어요' });
    if (!e.x || e.x.type !== 'sick') {
      for (let i = brk.filter(s => s.ok).length; i < Math.min(2, db.set.breaks); i++) { const c = i ? n.b2 : n.b1; item(mn(c), { time: clk(c), t: '5분 산책', x: i ? '오래 앉아 있었으면 한 바퀴' : '점심 뒤가 가장 밝고 따뜻해요', act: 'brk', b: '걷기' }); }
      if (C.isStr(db, nk) || e.o.str) { const s = e.o.d.str; item(1020, { ok: e.o.str, time: '', t: '맨몸운동', x: e.o.str ? '팔굽혀펴기 ' + s.push.join(', ') + '개, 스쿼트 ' + s.squat.join(', ') + '개, 플랭크 ' + s.plank.join(', ') + '초' : '팔굽혀펴기, 스쿼트, 플랭크. 15분쯤이에요', act: 'str', b: e.o.str ? '고치기' : '하기' }); }
    }
    if (!main.length && !dn && !e.x && !rest) item(mn(n.evening), { time: clk(n.evening), t: '저녁에 나가기', x: '해가 지면 밝은 옷으로, 가로등 있는 길로 가요' });
    L.sort((a, b) => a.min - b.min);
    const nx = L.filter(x => !x.ok), at = nx.find(x => x.min >= cur - 90) || nx[nx.length - 1];
    if (!L.length) return '';
    return '<section class="sec"><h2>오늘의 길</h2><div class="road">' + L.map(x => '<div class="stop' + (x.ok ? ' ok' : x === at ? ' now' : '') + '"><div class="t">' + (x.time ? '<span class="num">' + x.time + '</span>' : '') + esc(x.t) + '</div>' + (x.x ? '<div class="x">' + esc(x.x) + '</div>' : '') + (x.act ? '<button class="btn sm' + (x.ok ? ' line' : '') + '" data-act="' + x.act + '" data-id="' + (x.id == null ? '' : x.id) + '">' + x.b + '</button>' : '') + '</div>').join('') + '</div></section>';
  }
  const mealPlan = k => { const p = db.set.meals; return p ? (C.dow(k) === 0 || C.dow(k) === 6 ? p.we : p.wd) || {} : {}; };
  const mealsOf = k => (db.days[k] || {}).meals || {}, blank = k => SLOTS.filter(x => !mealsOf(k)[x[0]]);
  function mealHint(k) {
    const q = C.mealState(db, k);
    if (q.over) return '<p class="bad">이번 주 면이나 배달이 ' + q.noodle + '번째라 오늘 식사는 못 채웠어요. 출석과 이어 가기는 그대로예요.</p>';
    if (q.ok) return '<p class="good">오늘 식사를 채웠어요.</p>';
    if (q.n === 3) return '<p>제대로 먹은 끼니가 ' + q.good + '번이라 못 채웠어요. 쉐이크나 빵에 밥이나 계란을 더했으면 쉐이크와 밥으로 고쳐 주세요.</p>';
    return '<p class="sub">세 끼를 적고, 그중 두 끼를 제대로 먹으면 채워져요.</p>';
  }
  function mealsBox() {
    const m = mealsOf(nk), mx = (db.days[nk] || {}).mx || {}, s = C.weekSum(db, C.weekStart(nk), nk), pl = mealPlan(nk), h = lateNow() ? 24 : new Date(now()).getHours(), due = SLOTS.filter((x, i) => pl[x[0]] && !m[x[0]] && h >= [7, 12, 18][i]);
    const y = C.addDays(nk, -1), late = y >= db.start ? blank(y) : [];
    return '<section class="sec">' + H('식사', '이번 주 면이나 배달 ' + s.noodle + ' / ' + db.set.noodleMax + '번', 'food') + '<div class="meals">' + SLOTS.map(x => '<button class="meal' + (m[x[0]] ? ' on' + (m[x[0]] === 'noodle' ? ' n' : '') : '') + '" data-act="meal" data-k="' + nk + '" data-s="' + x[0] + '"><span>' + x[1] + '</span><b>' + (m[x[0]] ? MEALS[m[x[0]]][0] : '적기') + '</b>' + (mx[x[0]] ? '<span>정량보다 많이</span>' : !m[x[0]] && pl[x[0]] ? '<span>계획 ' + MEALS[pl[x[0]]][0] + '</span>' : '') + '</button>').join('') + '</div>' + (due.length ? '<button class="btn sm" style="width:100%;margin-top:8px" data-act="meal-plan">' + due.map(x => x[1]).join(', ') + ' 계획대로 먹었어요</button>' : '') +
      '<div class="hint">' + mealHint(nk) + '</div>' + (late.length ? '<button class="btn sm line" style="width:100%;margin-top:8px" data-act="meal" data-k="' + y + '" data-s="' + late[0][0] + '">어제 ' + late.map(x => x[1]).join(', ') + ' 적기</button>' : '') + '</section>';
  }
  // 삼성헬스와 견줄 때는 달력 날짜(0시~24시)로 센 걸음을 쓴다
  const ownSteps = s => (s && s.capp > 0 ? s.capp : (s && s.app) || 0);
  function diffText(s) {
    if (!s) return ['', ''];
    const a = ownSteps(s), part = s.capp > 0 ? s.cp : s.p; if (part || !(a > 0) || !(s.sh > 0)) return ['', '']; // 중간부터 센 날은 견주지 않는다
    const d = Math.round((a - s.sh) / s.sh * 100);
    return [(d > 0 ? '+' : '') + d + '%', Math.abs(d) >= 30 && Math.abs(a - s.sh) >= 1000 ? 'bad' : ''];
  }
  function stepsBox(e) {
    const s = e.o.d.steps || {}, d = diffText(s);
    const sh = !stat.hc ? '이 폰은 헬스 커넥트를 못 써요' : !stat.hcOk ? '아직 연결 안 함' : s.sh > 0 ? comma(s.sh) + '걸음' : db.meta.hc && !db.meta.hc.ok && db.meta.hc.why === 'fail' ? '못 읽었어요' : '아직 안 넘어옴';
    return '<section class="sec">' + H('걸음 비교', e.o.walk != null ? '오늘 ' + C.km1(e.o.walk) + 'km' : '', 'steps') + '<div class="list"><div class="li"><div class="m"><b>이 앱</b>' + (ownSteps(s) > 0 && (s.capp > 0 ? s.cp : s.p) ? '<span class="sub">중간부터 세서 덜 나올 수 있어요</span>' : '') + '</div><span class="val">' + (ownSteps(s) > 0 ? comma(ownSteps(s)) + '걸음' : '아직 없음') + '</span></div>' +
      '<button class="li" data-act="' + (stat.hc && !stat.hcOk ? 'hc' : 'hc-sync') + '"><div class="m"><b>삼성헬스</b>' + (stat.hcOk && !(s.sh > 0) ? '<span class="sub">며칠 늦어도 지난 7일 치를 채워요</span>' : d[0] ? '<span class="sub ' + d[1] + '">앱과 ' + d[0] + ' 차이</span>' : '') + '</div><span class="val">' + sh + '</span>' + I.next + '</button></div></section>';
  }
  function home() {
    const e = C.dayOf(db, nk, nk), p = C.plan(db, nk, fcNow()), L = left(e, p, 0), s = stage(), t = tod(), sk = sky(), n = C.streak(db, nk), on = live && live.on;
    const mood = on ? 'walk' : C.DONE[e.st] ? 'done' : t === 'night' && new Date(now()).getHours() < 5 ? 'sleep' : 'stand';
    const bad = s && s.st === 'in', more = C.DONE[e.st] && L.goal <= 0.04;
    const go = on ? '<button class="btn go" data-act="walk">걷는 중이에요. 보기</button>' : bad
      ? '<button class="btn go" data-act="start" data-k="in">실내에서 걷기</button><button class="btn alt" data-act="start" data-k="out">그래도 밖으로</button>'
      : '<button class="btn go" data-act="start" data-k="out">' + (more ? '더 걷기' : '나가기') + '</button><button class="btn alt" data-act="start" data-k="in">실내에서</button>';
    bars(R.skyColor(sk, t), t !== 'night');
    return '<div class="hero ' + t + '">' + R.scene(sk, t, whiteGround()) + '<div class="top"><span class="d">' + C.label(nk, true) + '</span><span class="s">' + (lateNow() ? '새벽 4시에 날이 바뀌어요' : n > 1 ? n + '일 이어 가는 중' : esc((REGIONS[db.set.region] || {}).name || '')) + '</span></div>' +
      R.ball(mood, sk === 'rain' ? 'umbrella' : '') + '<div class="post">' + board(e, p, 0) + wxPlate() + '</div><div class="gobar">' + go + '</div></div>' +
      '<p class="say">' + esc(sentence(e, L, p)) + '</p>' + notes(e, L) + fillBox(e) + roadList(e) + mealsBox() + stepsBox(e) +
      '<section class="sec" style="padding-bottom:28px"><div class="list"><button class="li" data-act="other"><div class="m"><b>다른 운동 적기</b><span class="sub">자전거, 등산, 수영, 구기 운동</span></div>' + I.next + '</button><button class="li" data-act="sched"><div class="m"><b>일정 적기</b><span class="sub">하루 종일 밖에 있는 날, 여행, 아픈 날</span></div>' + I.next + '</button></div></section>';
  }
  function bars(top, dark) {
    const night = matchMedia('(prefers-color-scheme: dark)').matches;
    call('bars', top || (night ? '#16191C' : '#EDF0F1'), night ? '#22282C' : '#FFFFFF', top ? dark : !night);
  }

  /* ---------- 출석 ---------- */
  function cal() {
    if (!mon) mon = nk.slice(0, 7);
    const first = mon + '-01', y = +mon.slice(0, 4), m = +mon.slice(5), last = C.addDays(C.addDays(first, 32).slice(0, 7) + '-01', -1);
    let h = '', att = 0;
    for (let wk = C.weekStart(first); wk <= last; wk = C.addDays(wk, 7)) C.week(db, wk, nk).days.forEach(e => {
      const inM = e.key.slice(0, 7) === mon, d = +e.key.slice(8), st = e.st;
      if (inM && C.DONE[st] && e.key <= nk) att++;
      const mark = { att: 1, floor: 1, extra: 1, makeup: 1, ext: 1, trip: e.key <= nk, filled: 1, pass: 1, sick: 1, idle: 1 }[st];
      const mini = mark ? (e.o.ex > 0.04 ? C.km1(e.o.ex) : '') : { miss: '결석', wait: '보충', ask: '확인', rest: '쉼', trip: '여행', today: e.o.ex > 0.04 ? C.km1(e.o.ex) : '' }[st] || '';
      h += '<button class="cd' + (inM ? '' : ' out') + (e.key === nk ? ' t' : '') + '" data-act="day" data-k="' + e.key + '" aria-label="' + C.label(e.key, true) + ' ' + (C.ST_NAME[st] || '') + '"><span class="n">' + d + '</span>' + (mark ? R.stamp(st, e.full, e.key) : '') + (mini ? '<span class="mini' + (st === 'miss' ? ' bad' : '') + (mark ? ' num" style="margin-top:0' : '') + '">' + mini + '</span>' : '') + '</button>';
    });
    const w = C.week(db, C.weekStart(nk), nk), p = C.plan(db, nk, fcNow()), D = wxDays();
    const plan = p.days.map(d => {
      const f = D[d.key], x = [];
      if (d.key === nk) x.push('오늘');
      if (d.rest) x.push(d.km > 0.04 ? '보충하는 날' : '쉬는 날');
      if (f && f.why) x.push(f.why); if (d.st === 'in' && !d.rest) x.push('실내에서');
      if (d.add > 0.04 && !d.rest) x.push(C.km1(d.add) + 'km 더함');
      return '<div class="wk"><b>' + C.DOW[C.dow(d.key)] + ' ' + +d.key.slice(8) + '</b>' + (f ? I[f.icon] : '<span></span>') + '<span class="sub">' + (f ? f.lo + '~' + f.hi + '° ' : '') + x.join(', ') + '</span><span class="num">' + (d.km > 0.04 ? C.km1(d.km) + '<i>km</i>' : '') + '</span></div>';
    }).join('');
    return '<div class="head"><h1>' + y + '년 ' + m + '월</h1><div class="mv"><button data-act="mon" data-d="-1" aria-label="지난달">' + I.back + '</button><button data-act="mon" data-d="1" aria-label="다음 달">' + I.next + '</button></div></div>' +
      '<div class="big3"><div><b>' + C.streak(db, nk) + '<i>일</i></b><span>이어 가는 중</span></div><div><b>' + att + '<i>일</i></b><span>이달 출석</span></div><div><b>' + w.passLeft + '<i>장</i></b><span>휴식권</span></div></div>' +
      '<div class="cal">' + C.DOW.map(x => '<div class="w">' + x + '</div>').join('') + h + '</div>' +
      '<section class="sec">' + H('이번 주 남은 길', C.km1(p.remain) + 'km', 'grow') + (plan || '<p class="sub">이번 주는 끝났어요.</p>') + nextWeek() + (p.left ? '<p class="sub" style="padding-top:8px">하루에 1km 넘게 몰아서 더하지 않아요. 남는 ' + C.km1(p.left) + 'km는 다음 주로 넘기지 않고 지워요.</p>' : '') + '</section>' +
      '<section class="sec" style="padding-bottom:28px"><button class="btn" style="width:100%" data-act="sched">일정 적기</button></section>';
  }

  function nextWeek() {
    const w = db.weeks[C.weekStart(nk)] || { lv: 2, tot: 2 }, a = C.LADDER[w.lv + 1], cur = C.totalKm(db, nk), t = C.TOTALS[w.tot] < 5 ? Math.max(C.TOTALS[w.tot + 1], C.goalKm(db, nk) + 1) : 0;
    return '<p class="sub" style="padding-top:10px">' + (a ? '이번 주 거리의 90%를 채우고 빠진 날이 하루 이하면 다음 주 오늘 운동은 ' + C.km1(a) + 'km가 돼요. ' : '') + (t > cur ? '하루 전체는 5일 이상 채우면 ' + C.km1(t) + 'km가 돼요.' : a && a + 1 > cur ? '하루 전체도 ' + C.km1(a + 1) + 'km가 돼요.' : '') + '</p>';
  }

  /* ---------- 기록 ---------- */
  function pics(list) { return list.length ? '<div class="pics">' + list.map(p => '<button data-act="pic" data-n="' + p.name + '" data-id="' + (p.sid || '') + '"><img alt="' + C.label(p.key) + ' 사진" src="' + (call('photo', p.name, true) || '') + '"><span>' + (+p.key.slice(5, 7)) + '.' + (+p.key.slice(8)) + '</span></button>').join('') + '</div>' : ''; }
  function allPics() {
    const o = []; db.sessions.forEach(s => { if (!s.del) (s.photos || []).forEach(p => o.push({ name: p.name, key: s.key, sid: s.id, t: p.t || s.t0 })); });
    Object.keys(db.days).forEach(k => { const d = db.days[k]; if (d.extPhoto) o.push({ name: d.extPhoto.name, key: k, t: d.extPhoto.t }); (d.other || []).forEach(x => { if (x.photo) o.push({ name: x.photo.name, key: k, t: x.photo.t }); }); });
    return o.sort((a, b) => b.t - a.t);
  }
  function log() {
    const wk = C.addDays(C.weekStart(nk), 7 * wkOff), s = C.weekSum(db, wk, nk), top = Math.max(3, ...s.w.days.map(e => Math.max(e.goal, e.o.ex))) * 1.14;
    const bar = s.w.days.map(e => {
      const g = !C.isRest(db, e.key) && e.key >= db.start && !e.x, h1 = e.o.km / top * 100, h2 = e.o.oth / top * 100;
      return '<div class="bar">' + (g ? '<span class="g" style="bottom:' + (e.goal / top * 100) + '%"></span>' : '') + (e.o.ex > 0.04 ? (h1 + h2 > 16 ? '<em style="bottom:calc(' + (h1 + h2) + '% - 19px)' + (h2 > 0 ? ';color:#1B2023' : '') + '">' : '<em class="up" style="bottom:calc(' + (h1 + h2) + '% + 3px)">') + C.km1(e.o.ex) + '</em>' : '') + (h2 > 0 ? '<i class="o" style="height:' + h2 + '%"></i>' : '') + '<i style="height:' + h1 + '%"></i></div>';
    }).join('');
    const kc = db.me.w > 30 ? C.kcal(s.w.days.reduce((a, e) => a + e.o.km, 0), s.runKm, db.me.w) : 0, m = {};
    s.w.days.forEach(e => { const x = e.o.d.meals || {}; Object.keys(x).forEach(k => { m[x[k]] = (m[x[k]] || 0) + 1; }); });
    const cmp = s.w.days.filter(e => e.key <= nk && e.o.d.steps).map(e => { const x = e.o.d.steps, d = diffText(x); return '<tr><td>' + C.DOW[C.dow(e.key)] + ' ' + +e.key.slice(8) + '</td><td>' + (ownSteps(x) > 0 ? comma(ownSteps(x)) + ((x.capp > 0 ? x.cp : x.p) ? '*' : '') : '없음') + '</td><td>' + (x.sh > 0 ? comma(x.sh) : '없음') + '</td><td class="' + d[1] + '">' + (d[0] || '') + '</td></tr>'; }).join('');
    const pl = C.STR.push[db.str.push], T = db.tests.slice(-4).reverse(), best = db.sessions.filter(x => !x.del && x.by === 'gps' && x.km >= 1 && !x.flags.length && x.sec).map(x => x.sec / x.km).sort((a, b) => a - b)[0];
    const P = allPics(), wl = db.wlog.slice().sort((a, b) => (a.key < b.key ? -1 : 1)), rice = C.riceAdvice(db, nk);
    const seg = (name, L, t) => '<div class="bal"><b>' + name + '</b><span class="segs">' + L.map(v => '<i class="' + v + '"></i>').join('') + '</span><span class="num">' + L.filter(v => v === 'on').length + '<small> / ' + L.length + t + '</small></span></div>', W = s.w.days.filter(e => e.st !== 'before'), mk = (ok, e) => (ok ? 'on' : e.key < nk ? 'no' : '');
    const bal = [['걷기', W.filter(e => !C.isRest(db, e.key)).map(e => mk(C.DONE[e.st] || e.st === 'filled', e)), '일'], ['맨몸운동', W.filter(e => e.strNeed).map(e => mk(e.o.str, e)), '번'], ['식사', W.map(e => mk(e.meal.ok, e)), '일']].filter(x => x[1].length);
    return '<div class="head"><h1>' + (wkOff === 0 ? '이번 주' : wkOff === -1 ? '지난주' : C.label(wk) + ' 주') + '</h1><div class="mv"><button data-act="wk" data-d="-1" aria-label="앞 주">' + I.back + '</button><button data-act="wk" data-d="1" aria-label="다음 주"' + (wkOff >= 0 ? ' disabled style="opacity:.3"' : '') + '>' + I.next + '</button></div></div>' +
      '<div class="big3"><div><b>' + C.km1(s.done) + '<i>km</i></b><span>목표 ' + C.km1(s.goal) + 'km</span></div><div><b>' + s.att + '<i>일</i></b><span>출석</span></div><div><b>' + s.str + '<i>번</i></b><span>맨몸운동</span></div></div>' +
      '<section class="sec"><div class="bars">' + bar + '</div><div class="bx">' + s.w.days.map(e => '<span>' + C.DOW[C.dow(e.key)] + '</span>').join('') + '</div><p class="sub" style="padding-top:8px">검은 줄이 그날 목표예요.' + (s.runKm > 0.1 ? ' 달린 거리는 ' + C.km1(s.runKm) + 'km예요.' : '') + (kc ? ' 걸어서 쓴 열량은 어림잡아 ' + comma(kc) + 'kcal예요.' : '') + '</p>' + (s.runKm > 3 && db.me.h > 100 && db.me.w / Math.pow(db.me.h / 100, 2) >= 30 ? '<p class="bad" style="padding-top:4px">이번 주에 3km 넘게 달렸어요. 무릎을 위해 남은 날은 걸어요.</p>' : '') + '</section>' +
      (bal.length ? '<section class="sec">' + H('이번 주 균형', '네 가지를 다 한 날 ' + s.full + '일', 'fill').replace('이번 주 균형', wkOff ? '그 주의 균형' : '이번 주 균형') + bal.map(x => seg(x[0], x[1], x[2])).join('') + '</section>' : '') +
      '<section class="sec"><button class="btn sign" style="width:100%" data-act="report">한 주 점검표 보내기</button></section>' +
      '<section class="sec">' + H('걸음 비교', '', 'steps') + (cmp ? '<table><tr><th>날짜</th><th>이 앱</th><th>삼성헬스</th><th>차이</th></tr>' + cmp + '</table><p class="sub" style="padding-top:6px">0시부터 24시까지 센 걸음이에요. *는 중간부터 세서 덜 나온 날이에요.</p>' : '<p class="sub">아직 센 걸음이 없어요.</p>') + '</section>' +
      '<section class="sec">' + H('식사', s.more ? '정량보다 많이 ' + s.more + '끼' : '', 'food') + '<p>' + (Object.keys(m).length ? Object.keys(MEALS).filter(k => m[k]).map(k => MEALS[k][0] + ' ' + m[k] + '번').join(', ') : '<span class="sub">아직 적은 게 없어요.</span>') + '</p></section>' +
      '<section class="sec">' + H('체력', '', 'str') + '<div class="list"><button class="li" data-act="weight"><div class="m"><b>몸무게</b><span class="sub">' + (wl.length > 1 ? C.label(wl[0].key) + ' ' + wl[0].w + 'kg에서 ' + C.label(wl[wl.length - 1].key) + ' ' + wl[wl.length - 1].w + 'kg' : wl.length ? C.label(wl[0].key) + ' ' + wl[0].w + 'kg' : '한 주에 한 번 적으면 밥 양을 맞춰 줘요') + (RICE[rice.st] ? '<br>' + RICE[rice.st] : '') + '</span></div>' + I.next + '</button><button class="li" data-act="str"><div class="m"><b>팔굽혀펴기</b><span class="sub">' + pl.name + ' ' + pl.n + '개씩 3세트. 몸무게의 ' + pl.pct + '%</span></div>' + I.next + '</button><button class="li" data-act="test"><div class="m"><b>체력 재기</b><span class="sub">' + (T.length ? T.map(x => C.label(x.key) + ' 바닥 ' + x.push + '개').join(', ') : '4주마다 한 번 재면 나아진 게 보여요') + '</span></div>' + I.next + '</button>' + (best ? '<div class="li"><div class="m"><b>가장 빠른 1km</b></div><span class="val">' + mmss(best) + '</span></div>' : '') + '</div></section>' +
      '<section class="sec" style="padding-bottom:28px"><h2>사진 <small>' + (P.length ? P.length + '장' : '') + '</small></h2>' + (pics(P.slice(0, 12)) || '<p class="sub">걷는 동안 찍은 사진이 여기에 모여요.</p>') + '</section>';
  }

  /* ---------- 설정 ---------- */
  const sw = (on, act, extra) => '<button class="sw" role="switch" aria-checked="' + !!on + '" data-act="' + act + '" ' + (extra || '') + '></button>';
  const li = (act, name, sub, val, bad) => '<button class="li" data-act="' + act + '"><div class="m"><b>' + name + '</b>' + (sub ? '<span class="sub">' + sub + '</span>' : '') + '</div>' + (val ? '<span class="val' + (bad ? ' bad' : '') + '">' + val + '</span>' : '') + I.next + '</button>';
  const ALN = [['morning', '아침에 나가기'], ['b1', '낮 산책 첫 번째'], ['b2', '낮 산책 두 번째'], ['evening', '저녁에 나가기'], ['night', '출석 확인'], ['thu', '목요일 남은 거리'], ['fri', '금요일 한 주 점검']];
  function setp() {
    const n = db.set.n, ok = (v, w) => li('req" data-w="' + w[0], w[1], w[2], v ? '켜짐' : '꺼짐', !v);
    return '<div class="head"><h1>설정</h1></div>' +
      '<section class="sec"><h2>몸과 거리</h2><div class="list">' + li('body', '키와 몸무게', '어림값이면 돼요', db.me.h ? db.me.h + 'cm, ' + db.me.w + 'kg' : '안 적음') + li('dist', '하루 거리', '오늘 운동과 하루 전체', C.km1(C.goalKm(db, nk)) + ' / ' + C.km1(C.totalKm(db, nk)) + 'km') + li('strday', '맨몸운동 하는 날', '', db.set.strDows.map(d => C.DOW[d]).join(', ')) + li('mp-open', '식사 계획', '평일과 주말에 무엇을 먹을지', db.set.meals ? '정함' : '안 정함') + '</div></section>' +
      '<section class="sec"><h2>알림</h2><div class="list">' + ALN.map(x => '<div class="li"><button class="m" data-act="time" data-n="' + x[0] + '"><b>' + x[1] + '</b><span class="sub">' + two(n[x[0]].h) + ':' + two(n[x[0]].m) + '</span></button>' + sw(n[x[0]].on, 'al-sw', 'data-n="' + x[0] + '" aria-label="' + x[1] + '"') + '</div>').join('') +
      '<div class="li"><div class="m"><b>해 뜨기 전에도 부르기</b><span class="sub">꺼 두면 아침 알림은 해가 뜬 뒤에만 와요</span></div>' + sw(db.set.dawn, 'dawn', 'aria-label="해 뜨기 전에도 부르기"') + '</div>' + li('al-test', '알림 시험하기', '') + '</div></section>' +
      '<section class="sec"><h2>폰 권한</h2><div class="list">' + ok(stat.loc, ['loc', '위치', '걷는 동안 거리를 재요']) + ok(stat.step, ['step', '신체 활동', '걸음을 세요']) + ok(stat.notif, ['notif', '알림', '']) + ok(stat.battery, ['battery', '배터리 제한 없음', '켜 두면 화면을 꺼도 덜 끊겨요']) + li(stat.hc && !stat.hcOk ? 'hc' : 'hc-help', '삼성헬스', '헬스 커넥트로 걸음을 읽어요', !stat.hc ? '못 씀' : stat.hcOk ? '연결됨' : '연결 안 함', !stat.hcOk) + '</div></section>' +
      '<section class="sec"><h2>기록 지키기</h2><div class="list">' + li('bk-out', '백업 파일 저장', '사진은 빼고 기록만 담겨요') + li('bk-in', '백업 불러오기', '') + li('bk-auto', '자동 저장본', '날마다 하나씩 10일 치를 둬요') + '</div></section>' +
      '<section class="sec"><h2>설명서</h2><div class="list">' + ['fill', 'use', 'grow', 'days', 'food', 'str', 'steps', 'why'].map(g => li('g" data-g="' + g, NGuide[g].title, NGuide[g].sub)).join('') + '</div></section>' +
      '<section class="sec" style="padding-bottom:28px"><h2>앱</h2><div class="list">' + li('up-check', '새 버전 확인', '', stat.name ? esc(stat.name) : '') + li('g" data-g="privacy', '기록과 사진을 다루는 방법', '') + li('g" data-g="news', '바뀐 점', '') + '</div></section>';
  }

  const PAGES = { home: home, cal: cal, log: log, set: setp };
  function draw(topScroll) {
    if (!db.meta.on) return;
    const v = $('#view'), y = v.scrollTop;
    if (tab !== 'home') bars('');
    v.innerHTML = PAGES[tab]();
    document.querySelectorAll('.tabs button').forEach(b => { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    v.scrollTop = topScroll ? 0 : y; past = false;
    if (tab === 'home' && v.scrollTop > 330) { past = true; bars(''); }
  }

  /* ---------- 창 ---------- */
  function sheet(html, hold) { const s = $('#sheet'); s.innerHTML = html; s.hidden = false; s.scrollTop = 0; $('#shade').hidden = false; tmp.hold = !!hold; }
  function closeSheet() { $('#sheet').hidden = true; $('#shade').hidden = true; $('#sheet').innerHTML = ''; tmp.hold = false; }
  const isOpen = id => !$(id).hidden;
  function page(title, html, name) { const p = $('#page'); p.innerHTML = '<div class="ph"><button data-act="page-close" aria-label="닫기">' + I.back + '</button><h1>' + title + '</h1></div><div class="pb">' + html + '</div>'; p.hidden = false; p.scrollTop = 0; tmp.page = name || ''; bars(''); }
  function closePage() { $('#page').hidden = true; $('#page').innerHTML = ''; tmp.page = ''; clearInterval(tmp.pt); draw(); }
  const btns = (...b) => '<div class="row">' + b.join('') + '</div>';
  const B = (act, label, cls, extra) => '<button class="btn ' + (cls || '') + '" data-act="' + act + '" ' + (extra || '') + '>' + label + '</button>';

  /* ---------- 나가기 ---------- */
  function start(kind, o) {
    o = o || {};
    if (live && live.on) { openWalk(); return; }
    stat = json(call('status'), stat) || {};
    const s = stage();
    if (kind !== 'in' && !stat.loc && !o.noloc) { pend = { kind: kind, o: o }; sheet('<h2>위치 권한이 필요해요</h2><p>얼마나 멀리 갔는지 재는 데 써요. 다음 화면에서 <b>앱 사용 중에만 허용</b>과 <b>정확한 위치</b>를 골라 주세요.</p>' + btns(B('req', '권한 켜기', 'go', 'data-w="loc"'), B('start-noloc', '걸음으로만 재기', 'line', 'data-k="' + kind + '"'))); return; }
    if (!stat.step && !o.nostep) { pend = { kind: kind, o: o }; sheet('<h2>신체 활동 권한이 필요해요</h2><p>폰이 센 걸음을 읽는 데 써요. ' + (kind === 'in' ? '실내에서는 걸음으로 거리를 재서 꼭 있어야 해요.' : '차를 탄 거리와 걸은 거리를 가려내요.') + '</p>' + btns(B('req', '권한 켜기', 'go', 'data-w="step"'), kind === 'in' ? B('shut', '닫기', 'line') : B('start-nostep', '없이 시작', 'line', 'data-k="' + kind + '"'))); return; }
    if (kind !== 'in' && stat.loc && !stat.locOn && !o.locoff) { sheet('<h2>폰의 위치가 꺼져 있어요</h2><p>위치를 켜야 거리를 잴 수 있어요. 켠 다음 다시 나가기를 눌러 주세요.</p>' + btns(B('req', '위치 켜기', 'go', 'data-w="locon"'), B('start-locoff', '걸음으로만 재기', 'line', 'data-k="' + kind + '"'))); return; }
    if (kind === 'in' && !(s && s.st === 'in') && !o.why) {
      sheet('<h2>' + (s && s.st === 'go' ? '지금은 나가기 괜찮아요' : '밖에 나가기 어려운가요?') + '</h2><p>' + (s ? '날씨만 보면 ' + (s.st === 'go' ? '밖에서 걸어도 돼요.' : '조심하면 나갈 수 있어요.') : '날씨를 아직 못 받았어요.') + ' 실내에서 걷는 까닭을 골라 주세요. 점검표에 함께 적혀요.</p><div class="opts c2">' + ['길이 미끄러워요', '비나 눈이 와요', '너무 늦었어요', '몸이 안 좋아요', '짐이나 헬스장에 있어요', '그 밖에'].map(x => '<button class="opt" data-act="start-in" data-y="' + x + '">' + x + '</button>').join('') + '</div>' + B('start', '밖으로 나갈게요', 'go wide', 'data-k="out"'));
      return;
    }
    if (kind === 'out' && s && s.st === 'in' && !o.sure) { sheet('<h2>지금은 밖이 위험할 수 있어요</h2><p>' + esc(s.why.join('. ')) + '. 실내에서 걸어도 똑같이 출석이에요.</p>' + btns(B('start', '실내에서 걷기', 'go', 'data-k="in"'), B('start-sure', '그래도 나가기', 'line'))); return; }
    closeSheet();
    const e = C.dayOf(db, nk, nk), p = C.plan(db, nk, fcNow()), L = left(e, p, 0), night = tod() === 'night', id = 's' + now().toString(36);
    const set = night ? NIGHT_MISS : DAY_MISS, used = db.sessions.slice(-4).map(x => x.mission);
    let pick = set.filter(x => used.indexOf(x) < 0); if (!pick.length) pick = set;
    const mission = kind === 'in' ? '걷는 자리에서 손가락 ' + (1 + Math.floor(Math.random() * 5)) + '개를 펴고' : pick[Math.floor(Math.random() * pick.length)];
    const r = call('startWalk', JSON.stringify({ kind: kind, stride: C.stride(db.me), floor: kind === 'brk' ? 0 : L.att * 1000, goal: kind === 'brk' ? 0 : L.goal * 1000 }));
    if (r !== 'ok') { toast(r === 'loc' || r === 'step' ? '권한이 없어서 시작을 못 했어요' : '시작을 못 했어요. 앱을 껐다 켜 주세요'); return; }
    db.cur = { id: id, kind: kind, key: C.keyOf(now()), t0: now(), mission: mission, photos: [], bad: 0, walk0: e.o.walk == null ? e.o.km : e.o.walk, wx: s ? { st: s.st, why: s.why.slice(0, 2) } : null, why: o.why || '' };
    save(); call('clock'); openWalk();
  }
  function openWalk() {
    if (!db.cur) return;
    $('#walk').hidden = false; tmp.wh = ''; tmp.stepsAt = [0, now()]; tick();
    clearInterval(timer); timer = setInterval(tick, 1000);
    bars(R.skyColor(sky(), tod()), tod() !== 'night');
  }
  function closeWalk() { $('#walk').hidden = true; $('#walk').innerHTML = ''; clearInterval(timer); timer = 0; draw(); }
  const liveKm = () => (live && live.on ? C.judge(live, C.stride(db.me)).km : 0);
  function gpsText() {
    if (!live) return '';
    if (live.lost) return '폰이 앱을 멈춰서 다시 이어 재고 있어요';
    if (live.kind === 'in') return live.step ? '' : '걸음 센서를 못 쓰고 있어요';
    if (!stat.loc || !stat.locOn) return '위치 없이 걸음으로만 재고 있어요';
    if (live.fixAge < 0) return live.weak ? '위치가 아직 흐려요. 하늘이 보이는 곳으로 가 주세요' : '위치를 찾는 중이에요';
    if (live.fixAge > 40) return '위치가 끊겼어요. 걸음으로 이어서 재요';
    if (live.fast > 300) return '차처럼 빠른 구간은 거리에 안 넣어요';
    return '';
  }
  function tick() {
    live = json(call('walkState'), { on: false });
    const cur = db.cur; if (!cur) { closeWalk(); return; }
    if (!live.on) { if (!tmp.ending) recover(); return; }
    if (live.lost) { call('resumeWalk'); }
    const e = C.dayOf(db, nk, nk), p = C.plan(db, nk, fcNow()), km = liveKm(), ph = cur.photos.some(x => x.ok), brk = cur.kind === 'brk', W = $('#walk');
    const moving = live.steps > tmp.stepsAt[0] || live.idle < 6; if (live.steps > tmp.stepsAt[0]) tmp.stepsAt = [live.steps, now()];
    const remain = Math.max(0, 300 - live.sec);
    const sign = brk ? '<div class="board blue"><div>' + '<div class="br' + (remain ? '' : ' done') + '">' + (remain ? I.up : I.check) + '<b>5분 산책</b><span class="v num">' + (remain ? mmss(remain) : '도착') + '</span></div></div></div>' : board(e, p, km, ph || e.o.photo).replace('class="board"', 'class="board' + (cur.kind === 'in' ? ' blue' : '') + '"');
    if (brk && !remain && !cur.buzz) { cur.buzz = 1; call('vibrate', 500); }
    const last = cur.photos[cur.photos.length - 1];
    const miss = brk ? '' : '<div class="miss">' + (last ? '<img alt="찍은 사진" src="' + (tmp['i' + last.name] || (tmp['i' + last.name] = call('photo', last.name, true) || '')) + '">' : '') + '<div class="m">' + (ph ? '<small>사진 확인됐어요</small>한 장 더 찍어도 돼요' : '<small>오늘 찍을 것</small>' + esc(cur.mission) + (cur.kind === 'in' ? ' 찍기' : '')) + '</div><button class="btn sm ' + (ph ? '' : 'go') + '" data-act="shoot">' + I.cam + (ph ? '더' : '찍기') + '</button></div>';
    const g = gpsText(), pace = km > 0.1 ? mmss(live.sec / km) : '-:--';
    const key = [cur.kind, ph, last && last.name].join();
    if (tmp.wh !== key) {
      tmp.wh = key;
      const t = tod(), white = whiteGround(), night = t === 'night';
      W.innerHTML = '<div class="wtop" style="background:' + (cur.kind === 'in' ? 'var(--soft)' : R.skyColor(sky(), t)) + '">' + R.far(sky(), t, white, cur.kind === 'in') + '<svg class="rd" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true"><path d="M0,40H400V200H0Z" fill="' + (cur.kind === 'in' ? '#C9B79A' : white ? (night ? '#8E9DB5' : '#F4F7F8') : night ? '#2C3A3A' : '#A9B99B') + '"/><path d="M172,40H228L390,200H10Z" fill="' + (cur.kind === 'in' ? '#B79F7C' : '#3B4247') + '"/><path class="dash" d="M200,40V200" stroke="#F7B500" stroke-width="7" stroke-dasharray="22 18"/></svg><div class="post" id="w-s"></div>' + R.ball('walk', '') + '</div>' +
        '<div class="wbot"><div class="w3"><div><b id="w-k"></b><span>km</span></div><div><b id="w-t"></b><span>시간</span></div><div><b id="w-n"></b><span>걸음</span></div></div><div class="gps" id="w-g"></div>' + miss + '<button class="btn end" data-act="end">다녀왔어요</button><button class="btn min" data-act="walk-min">다른 화면 보기</button></div>';
    }
    W.classList.toggle('still', !moving);
    if (tmp.ws !== sign || !$('#w-s').innerHTML) { $('#w-s').innerHTML = sign; tmp.ws = sign; }
    $('#w-k').textContent = km.toFixed(2); $('#w-t').textContent = live.sec >= 3600 ? Math.floor(live.sec / 3600) + ':' + two(Math.floor(live.sec / 60) % 60) : mmss(live.sec);
    $('#w-n').textContent = comma(live.steps); $('#w-g').textContent = g || (km > 0.1 ? '1km에 ' + pace : '');
  }
  // 재던 기록이 끊겼을 때: 남아 있는 결과를 살린다
  function recover() {
    const r = json(call('takeLastWalk'), null);
    if (r && r.t0 && db.cur) { finish(r); return; }
    if (db.cur && now() - db.cur.t0 > 20000) { db.cur.photos.forEach(p => call('deletePhoto', p.name)); db.cur = null; save(); closeWalk(); sheet('<h2>재던 기록이 사라졌어요</h2><p>폰이 앱을 강제로 끈 것 같아요. 설정의 <b>배터리 제한 없음</b>을 켜 두면 덜 끊겨요.</p>' + btns(B('req', '제한 없음 켜기', 'go', 'data-w="battery"'), B('shut', '닫기', 'line'))); }
  }
  function endSheet() {
    const km = liveKm(), cur = db.cur, ph = cur.photos.some(p => p.ok);
    if (cur.kind === 'brk') { if (live.sec < 240) sheet('<h2>아직 ' + mmss(live.sec) + '이에요</h2><p>4분이 넘어야 5분 산책으로 쳐요.</p>' + btns(B('end-now', '여기까지만', 'line'), B('shut', '계속 걷기', 'go'))); else endNow(); return; }
    const e = C.dayOf(db, nk, nk), need = C.DONE[e.st] ? 0 : Math.max(0, e.need - e.o.ex - km);
    sheet('<h2>' + C.km1(km) + 'km 걸었어요</h2>' + (need > 0.001 ? '<p>출석까지 ' + up1(need) + 'km 남았어요.</p>' : '') + (!ph && !e.o.photo ? '<p class="bad">사진이 아직 없어요. 지금 찍어야 출석이 돼요.</p>' : '') +
      (!ph && !e.o.photo ? btns(B('shoot', I.cam + '사진 찍기', 'go'), B('end-now', '사진 없이 끝내기', 'line')) : btns(B('end-now', '끝내기', 'go'), B('shut', '계속 걷기', 'line'))) + (km < 0.05 ? B('end-drop', '지우고 끝내기', 'line wide') : ''));
  }
  function endNow() { tmp.ending = true; sheet('<h2>마무리하는 중이에요</h2><p>잠깐만 기다려 주세요.</p>', true); call('stopWalk'); }
  function finish(r) {
    const cur = db.cur; tmp.ending = false; live = { on: false }; call('takeLastWalk');
    if (!cur) { closeSheet(); closeWalk(); return; }
    if (r.lost || !r.t0) { db.cur = null; save(); closeSheet(); closeWalk(); toast('기록을 못 받았어요'); return; }
    const before = C.DONE[C.dayOf(db, C.keyOf(cur.t0), nk).st], j = C.judge(Object.assign({}, r, { kind: cur.kind }), C.stride(db.me));
    if (j.km < 0.05 && !cur.photos.some(p => p.ok)) { cur.photos.forEach(p => call('deletePhoto', p.name)); db.cur = null; save(); closeSheet(); closeWalk(); toast('거의 안 움직여서 적지 않았어요'); return; }
    const s = { id: cur.id, key: C.keyOf(cur.t0), kind: cur.kind, t0: r.t0, t1: r.t1, sec: r.sec, steps: r.steps || 0, gps: Math.round(r.dist || 0), run: Math.round(r.run || 0), far: Math.round(r.max || 0), km: j.km, runKm: j.runKm, by: j.by, flags: j.flags, photos: cur.photos, mission: cur.mission, wx: cur.wx, why: cur.why, bad: cur.bad };
    if (r.cut) s.flags.push('cut'); if (r.auto) s.auto = 1;
    if (Math.abs(db.meta.clock || 0) > 10 * C.MIN) s.flags.push('clock');
    if (cur.kind === 'brk') s.ok = s.sec >= 240 && (s.km >= 0.2 || s.steps >= 300);
    db.sessions.push(s); db.cur = null; if (s.kind !== 'brk' && s.key < db.start && s.km >= C.FLOOR_KM && s.photos.some(p => p.ok)) db.start = s.key; C.learnStride(db); save(); closeWalk();
    const e = C.dayOf(db, s.key, nk), dn = C.DONE[e.st];
    if (s.kind === 'brk') { closeSheet(); toast(s.ok ? '5분 산책을 적었어요' : '짧아서 산책으로는 안 쳤어요'); call('sampleSteps'); sync(); return; }
    const got = dn && !before, bits = [mins(s.sec), comma(s.steps) + '걸음']; if (j.pace && s.km >= 0.3) bits.push('1km에 ' + mmss(j.pace));
    sheet((got ? '<div style="width:132px;margin:0 auto 6px">' + R.stamp(e.st, e.full, s.key).replace('class="stamp', 'style="max-width:none;width:100%" class="stamp') + '</div>' : '') + '<h2>' + C.km1(s.km) + 'km 다녀왔어요</h2><p>' + bits.join(', ') + '</p>' + (got ? '<p class="good">오늘 출석이에요.</p>' : !dn ? '<p>' + esc(sentence(e, left(e, C.plan(db, nk, fcNow()), 0))) + '</p>' : '') + s.flags.filter(f => C.FLAG[f]).map(f => '<p class="sub">' + flagText(f) + '</p>').join('') + (e.strNeed && !e.o.str && s.key === nk ? btns(B('str', '맨몸운동 하기', 'go'), B('shut', '나중에', 'line')) : btns(B('shut', '확인', 'go'))));
    if (got) call('vibrate', 120); setTimeout(() => { call('sampleSteps'); sync(); }, 1200);
  }
  const flagText = f => ({ fast: '걸음에 비해 너무 멀리 가서 걸음만큼만 쳤어요.', weak: '위치가 자주 끊겨서 걸음으로 거리를 계산했어요.', nogps: '위치를 못 잡아서 걸음으로 거리를 계산했어요.', nostep: '걸음이 안 잡혀서 위치로만 쟀어요.', ride: '차처럼 빠른 구간은 뺐어요.', mock: '가짜 위치 앱이 켜져 있어서 거리를 안 쳤어요.', clock: '폰 시계가 실제 시각과 달라요.', cut: '중간에 끊긴 구간이 있어요.', sh: '삼성헬스 걸음과 많이 달라요.' }[f] || '');

  /* ---------- 사진 ---------- */
  function shoot(ctx) { db.meta.pctx = Object.assign({ key: nk, at: now() }, ctx); save(); call('takePhoto'); }
  function onPhoto(p) {
    const x = db.meta.pctx || {}; db.meta.pctx = null;
    if (!p.ok) { save(); if (p.why === 'none') toast('카메라 앱을 못 열었어요'); else if (p.why === 'fail') toast('사진을 못 읽었어요. 다시 찍어 주세요'); return; }
    const cur = db.cur, w = x.t === 'walk' && cur, from = w && live && live.from >= 0 ? live.from : null;
    // 아직 저장 안 한 사진(걷는 중)도 견줄 수 있게 잠깐 넣는다
    const probe = w && cur.photos.length ? Object.assign({}, db, { sessions: db.sessions.concat({ key: nk, photos: cur.photos.filter(q => q.ok) }) }) : db;
    const r = C.checkPhoto(probe, p, { kind: w ? (cur.kind === 'in' ? 'in' : 'out') : 'any', from: from }, nk);
    const q = { name: p.name, sha: p.sha, dh: p.dh, t: p.t, ok: r.ok, sim: r.sim }; if (p.exif !== 'ok') q.ex = p.exif; if (from != null) q.from = Math.round(from); if (p.exif === 'none') r.warn.push('사진에 날짜 정보가 없어요');
    if (!r.ok) { if (cur) cur.bad = (cur.bad || 0) + 1; save(); const img = call('photo', p.name, true); call('deletePhoto', p.name); sheet('<h2>다시 찍어 주세요</h2>' + r.bad.map(b => '<p class="bad">' + esc(b) + '</p>').join('') + (img ? '<img class="photo" alt="찍은 사진" src="' + img + '">' : '') + btns(B(x.t === 'walk' ? 'shoot' : x.t === 'ext' ? 'ext-photo' : 'oth-photo', I.cam + '다시 찍기', 'go'), B('shut', '나중에', 'line'))); return; }
    if (w) { cur.photos.push(q); save(); tmp.wh = ''; if (isOpen('#walk')) tick(); }
    else if (x.t === 'ext') { day(x.key || nk).extPhoto = q; save(); draw(); }
    else if (x.t === 'other') { tmp.oth = Object.assign(tmp.oth || { act: 'bike', min: 30, eff: 1 }, { photo: q, proof: 'photo' }); save(); otherSheet(); return; }
    else { call('deletePhoto', p.name); save(); return; }
    const img = call('photo', p.name, true);
    sheet('<h2>사진 확인됐어요</h2>' + (w && from != null ? '<p>출발한 곳에서 ' + comma(from) + 'm 떨어진 데서 찍었어요.</p>' : '') + r.warn.map(b => '<p class="sub">' + esc(b) + '</p>').join('') + (img ? '<img class="photo" alt="찍은 사진" src="' + img + '">' : '') + btns(B('shut', w ? '계속 걷기' : '확인', 'go')));
  }

  /* ---------- 식사 ---------- */
  const slotName = (k, slot) => (k === nk ? '' : '어제 ') + SLOTS.find(x => x[0] === slot)[1];
  function mealSheet(k, slot) {
    k = k || nk; const m = mealsOf(k), at = 'data-k="' + k + '" data-s="' + slot + '"';
    sheet('<h2>' + slotName(k, slot) + '</h2><div class="opts">' + Object.keys(MEALS).map(v => '<button class="opt" aria-pressed="' + (m[slot] === v) + '" data-act="meal-set" ' + at + ' data-v="' + v + '">' + MEALS[v][0] + (MEALS[v][1] ? '<small>' + MEALS[v][1] + '</small>' : '') + '</button>').join('') + '</div>' + (m[slot] ? B('meal-set', '지우기', 'line wide', at + ' data-v=""') : '') + B('help', '정량과 규칙 보기', 'wide', 'data-g="food"'));
  }
  function mealSet(k, slot, v, sure) {
    const d = day(k), m = d.meals || {}, at = 'data-k="' + k + '" data-s="' + slot + '"', cnt = C.weekSum(db, C.weekStart(k), nk).noodle - (m[slot] === 'noodle' ? 1 : 0), shakes = SLOTS.filter(x => x[0] !== slot && m[x[0]] === 'shake').length;
    if (v === 'noodle' && cnt >= db.set.noodleMax && !sure) { sheet('<h2>이번 주 ' + (cnt + 1) + '번째예요</h2><p>면이나 배달은 한 주에 ' + db.set.noodleMax + '번으로 정했어요. 아직 안 먹었으면 학식이나 집밥으로 바꿔 봐요.</p><p>이미 먹었으면 그대로 적어요. 그날 식사 칸만 못 채우고, 출석과 이어 가기는 그대로예요.</p>' + btns(B('meal-set', '그대로 적기', 'line', at + ' data-v="noodle" data-sure="1"'), B('shut', '바꿔 볼게요', 'go'))); return; }
    if (v === 'shake' && shakes >= 1 && !sure) { sheet('<h2>쉐이크만 먹은 게 ' + (shakes + 1) + '번째예요</h2><p>쉐이크만 두 끼면 하루에 먹는 양이 모자라요. 밥 반 공기나 계란, 과일을 더해 보세요.</p>' + btns(B('meal-set', '쉐이크만 먹었어요', 'line', at + ' data-v="shake" data-sure="1"'), B('meal-set', '더해서 먹었어요', 'go', at + ' data-v="mix"'))); return; }
    if (d.mx) delete d.mx[slot];
    if (v) m[slot] = v; else delete m[slot];
    d.meals = m; save();
    if (amount(v)) sheet('<h2>' + slotName(k, slot) + ', 얼마나 먹었어요?</h2>' + (v === 'rice' ? '<div class="tray">' + R.tray() + '</div>' : '') + '<p><b>정량</b> ' + amount(v) + '</p>' + btns(B('amt', '정량쯤이에요', 'go', at), B('amt', '더 먹었어요', 'line', at + ' data-m="1"')));
    else mealDone(k);
  }
  function mealDone(k) {
    draw(); const l = k === nk ? [] : blank(k);
    if (l.length) { mealSheet(k, l[0][0]); return; }
    closeSheet(); if (C.mealState(db, k).ok) toast((k === nk ? '오늘' : '어제') + ' 식사를 채웠어요');
  }

  function planSheet() {
    const p = tmp.mp || db.set.meals || { wd: {}, we: {} }, sel = (g, x) => '<label class="f" style="margin-top:8px">' + x[1] + '<select class="in" data-g="' + g + '" data-s="' + x[0] + '"><option value="">정하지 않음</option>' + Object.keys(MEALS).filter(k => k !== 'none').map(k => '<option value="' + k + '"' + ((p[g] || {})[x[0]] === k ? ' selected' : '') + '>' + MEALS[k][0] + '</option>').join('') + '</select></label>';
    tmp.mp = null;
    sheet('<h2>식사 계획</h2><p class="sub">적어 두면 오늘 화면에서 한 번만 눌러 적을 수 있어요. 하루 두 끼는 밥이나 쉐이크와 밥으로 잡아요.</p>' + B('mp-auto', '추천 계획 넣기', 'wide') + '<div style="display:grid;grid-template-columns:1fr 1fr;gap:0 12px"><div><label class="f">평일</label>' + SLOTS.map(x => sel('wd', x)).join('') + '</div><div><label class="f">주말</label>' + SLOTS.map(x => sel('we', x)).join('') + '</div></div>' + btns(B('mp-save', '저장', 'go'), B('shut', '닫기', 'line')));
  }

  /* ---------- 다른 운동 ---------- */
  function hcFor(actId) { return (tmp.ses || []).filter(s => s.key === nk && s.type === actId && !(day(nk).other || []).some(o => o.t0 === s.t0)).sort((a, b) => b.min - a.min)[0]; }
  function otherSheet() {
    const o = tmp.oth || (tmp.oth = { act: 'bike', min: 30, eff: 1, proof: '' }), h = hcFor(o.act), eq = C.eqKm(o.act, o.min, o.eff);
    sheet('<h2>다른 운동 적기</h2><div class="opts c3">' + C.ACTS.map(x => '<button class="opt" aria-pressed="' + (x.id === o.act) + '" data-act="oth" data-f="act" data-v="' + x.id + '">' + x.name + '</button>').join('') + '</div>' +
      '<label class="f">시간</label><div class="step" style="margin-top:4px"><button data-act="oth-m" data-d="-5" aria-label="5분 줄이기">' + I.minus + '</button><output>' + o.min + '<i>분</i></output><button data-act="oth-m" data-d="5" aria-label="5분 늘리기">' + I.plus + '</button></div>' +
      '<label class="f">세기</label><div class="opts c3" style="margin-top:6px">' + ['가볍게', '보통', '힘들게'].map((x, i) => '<button class="opt" aria-pressed="' + (o.eff === i) + '" data-act="oth" data-f="eff" data-v="' + i + '">' + x + '</button>').join('') + '</div>' +
      '<label class="f">확인할 것</label>' + (h && o.proof !== 'sh' ? B('oth-sh', '삼성헬스 기록 쓰기 (' + h.min + '분)', 'sign wide') : '') + (o.proof === 'sh' ? '<p class="good">삼성헬스 기록 ' + o.min + '분으로 확인됐어요.</p>' : o.photo ? '<p class="good">사진으로 확인됐어요.</p>' : B('oth-photo', I.cam + '사진 찍기', 'wide')) +
      '<p style="margin-top:14px">' + (o.proof ? '걷기 <b class="num">' + C.km1(Math.min(5, eq)) + '</b>km만큼으로 쳐요.' + (eq > 5 ? ' 하루에 5km까지만 쳐요.' : '') : '사진이나 삼성헬스 기록이 없으면 적어 두기만 하고, 거리와 출석에는 안 넣어요.') + '</p>' + btns(B('oth-save', '적기', 'go'), B('oth-shut', '닫기', 'line')));
  }
  function otherSave() {
    const o = tmp.oth, d = day(nk), t = new Date(now());
    (d.other = d.other || []).push({ act: o.act, min: o.min, eff: o.eff, eq: C.eqKm(o.act, o.min, o.eff), proof: o.proof || '', photo: o.photo || null, t0: o.t0 || null, t: now(), min0: t.getHours() * 60 + t.getMinutes() + (t.getHours() < C.DSH ? 1440 : 0) });
    tmp.oth = null; save(); closeSheet(); draw(); toast('적었어요');
  }

  /* ---------- 일정 ---------- */
  const TYPES = { busy: ['하루 종일 일정', '전날까지 적으면 3,000걸음이나 5분 산책으로 출석이에요. 오늘 것을 적으면 사진과 밤 확인이 필요해요.'], trip: ['여행이나 탐방', '날마다 사진 한 장과 3,000걸음이면 출석이에요. 못 걸은 날은 결석이 아니라 쉰 날로 남아요.'], sick: ['아픔', '아픈 날은 쉬는 날로 쳐요. 사흘 넘게 이어지면 병원에 가 보세요.'] };
  function schedSheet() {
    const o = tmp.sc || (tmp.sc = { type: 'busy', from: nk, to: nk, why: '' }), used = C.sameDayUsed(db, nk), same = o.type === 'busy' && o.from === nk;
    const next = db.sched.filter(x => !x.del && x.to >= nk).sort((a, b) => (a.from < b.from ? -1 : 1));
    sheet('<h2>일정 적기</h2><div class="opts c3">' + Object.keys(TYPES).map(k => '<button class="opt" aria-pressed="' + (o.type === k) + '" data-act="sc" data-v="' + k + '">' + TYPES[k][0] + '</button>').join('') + '</div><p class="sub" style="margin-top:10px">' + TYPES[o.type][1] + '</p>' +
      '<label class="f">' + (o.type === 'trip' ? '떠나는 날' : '날짜') + '<input class="in" type="date" id="sc-from" min="' + nk + '" value="' + o.from + '"></label>' + (o.type !== 'busy' ? '<label class="f">' + (o.type === 'trip' ? '돌아오는 날' : '언제까지') + '<input class="in" type="date" id="sc-to" min="' + nk + '" value="' + o.to + '"></label>' : '') +
      '<label class="f">무슨 일인가요?<input class="in" id="sc-why" maxlength="30" value="' + esc(o.why) + '" placeholder="' + (o.type === 'trip' ? '예: 전공탐방' : o.type === 'sick' ? '예: 감기' : '예: 학과 행사') + '"></label>' + (same ? '<p class="sub" style="margin-top:8px">이번 달 당일 등록 ' + used + ' / ' + C.SAME_DAY_MAX + '번</p>' : '') + btns(B('sc-save', '적기', 'go'), B('shut', '닫기', 'line')) +
      (next.length ? '<label class="f">적어 둔 일정</label><div class="list" style="background:var(--soft);margin-top:6px">' + next.map(x => '<div class="li"><div class="m"><b>' + esc(x.why || TYPES[x.type][0]) + '</b><span class="sub">' + C.label(x.from) + (x.to !== x.from ? '~' + C.label(x.to) : '') + '</span></div>' + B('sc-del', '지우기', 'sm line', 'data-id="' + x.id + '"') + '</div>').join('') + '</div>' : ''));
  }
  function schedRead() { const o = tmp.sc; if (!o) return; const f = $('#sc-from'), t = $('#sc-to'), w = $('#sc-why'); if (f) o.from = f.value || nk; if (t) o.to = t.value || o.from; if (w) o.why = w.value.trim(); if (o.type === 'busy' || o.to < o.from) o.to = o.from; }
  function schedSave() {
    schedRead(); const o = tmp.sc;
    if (o.from < nk) { toast('지난 날은 적을 수 없어요'); return; }
    if (o.why.length < 2) { toast('무슨 일인지 두 글자 넘게 적어 주세요'); return; }
    if (C.diffDays(o.from, o.to) > 20) { toast('21일까지만 한 번에 적을 수 있어요'); return; }
    if (o.type === 'busy' && o.from === nk && C.sameDayUsed(db, nk) >= C.SAME_DAY_MAX) { toast('이번 달 당일 등록은 다 썼어요'); return; }
    if (db.sched.some(x => !x.del && x.from <= o.to && x.to >= o.from)) { toast('그날에 이미 적은 일정이 있어요'); return; }
    db.sched.push({ id: 'x' + now().toString(36), type: o.type, from: o.from, to: o.to, why: o.why, at: now() }); tmp.sc = null; save(); closeSheet(); draw(); toast('일정을 적었어요');
  }

  /* ---------- 맨몸운동 ---------- */
  const HOW = {
    desk: '책상이나 싱크대처럼 안 밀리는 곳을 짚고, 몸을 한 줄로 펴서 해요.', knee0: '무릎을 바닥에 대고, 어깨부터 무릎까지 한 줄로 해요.', low: '계단 둘째 칸이나 낮은 의자처럼 30cm쯤 되는 단단한 곳을 짚고 해요.', floor: '바닥에서 가슴이 주먹 하나 높이까지 내려가게 해요.',
    chair: '의자 앞에 서서 엉덩이가 의자에 살짝 닿으면 일어나요. 무릎은 발끝 쪽으로 가게 해요.', free: '의자 없이 허벅지가 바닥과 나란해질 때까지 앉아요. 무릎이 아프면 덜 앉아요.',
    knee: '팔꿈치와 무릎을 대고 배에 힘을 줘요. 허리가 꺼지면 거기까지만 해요.', toe: '팔꿈치와 발끝으로 버텨요. 머리부터 발뒤꿈치까지 한 줄로 하고, 허리가 꺼지면 거기까지만 해요.'
  }, how = (x, t) => HOW[x === 'push' && t.at === 'knee' ? 'knee0' : t.at];
  function strPage() {
    const d = day(nk).str, s = tmp.st || (tmp.st = d ? { push: d.push.slice(), squat: d.squat.slice(), plank: d.plank.slice(), sp: Object.assign({}, d.sp), edit: true } : { push: [], squat: [], plank: [], sp: {} });
    const lv = d && d.lv ? d.lv : db.str;
    page('맨몸운동', '<p>마지막에 2~3개쯤 더 할 수 있으면 딱 맞아요. 세트 사이는 2분쯤 쉬어요.</p>' + B('help', '단계가 어떻게 바뀌는지 보기', 'sm', 'data-g="str" style="margin-top:10px"') + ['push', 'squat', 'plank'].map(x => {
      const t = C.STR[x][lv[x]], u = x === 'plank' ? '초' : '개', got = s[x], ok = got.length >= t.sets;
      return '<div class="ex' + (ok && s.sp[x] != null ? ' ok' : '') + '"><h3>' + C.STR_NAME[x] + ', ' + t.name + '</h3><p>' + t.n + u + '씩 ' + t.sets + '세트</p><p class="sub">' + how(x, t) + '</p>' + (!s.edit && !got.length ? '<div class="lvb">' + B('st-lv', '한 칸 쉽게', 'sm line', 'data-x="' + x + '" data-d="-1"' + (lv[x] <= 0 ? ' disabled' : '')) + B('st-lv', '한 칸 어렵게', 'sm line', 'data-x="' + x + '" data-d="1"' + (lv[x] >= C.STR[x].length - 1 ? ' disabled' : '')) + '</div>' : '') + '<div class="sets">' + [0, 1, 2].map(i => {
        const v = got[i]; return '<div class="set' + (v != null ? ' on' : '') + '"><span>' + (i + 1) + '세트</span><b>' + (v != null ? v : t.n) + '</b>' + (v != null ? '<div class="pm"><button data-act="st-d" data-x="' + x + '" data-i="' + i + '" data-d="-1" aria-label="줄이기">' + I.minus + '</button><button data-act="st-d" data-x="' + x + '" data-i="' + i + '" data-d="1" aria-label="늘리기">' + I.plus + '</button></div>' : i === got.length ? B(x === 'plank' ? 'st-go' : 'st-ok', x === 'plank' ? '재기' : '했어요', 'sm go', 'data-x="' + x + '" style="margin-top:4px;padding:0 12px"') : '') + '</div>';
      }).join('') + '</div>' + (ok ? '<label class="f">마지막 세트에서 얼마나 더 할 수 있었나요?</label><div class="opts c3" style="margin-top:6px">' + (x === 'plank' ? ['거의 못 해요', '5초쯤', '10초 넘게'] : ['0~1개', '2~3개', '4개 넘게']).map((q, i) => '<button class="opt" aria-pressed="' + (s.sp[x] === i) + '" data-act="st-sp" data-x="' + x + '" data-v="' + i + '">' + q + '</button>').join('') + '</div><button class="opt" style="width:100%;margin-top:8px" aria-pressed="' + (s.sp[x] === 9) + '" data-act="st-sp" data-x="' + x + '" data-v="9">하다가 아팠어요</button>' : '') + '</div>';
    }).join('') + '<div class="row" style="margin-top:18px">' + B('st-save', '적기', 'go', ['push', 'squat', 'plank'].every(x => s[x].length >= 3 && s.sp[x] != null) ? '' : 'disabled') + '</div>', 'str');
  }
  function strRedraw() { const y = $('#page').scrollTop; strPage(); $('#page').scrollTop = y; }
  function plankGo() {
    const s = tmp.st, d = day(nk).str, n = C.STR.plank[(d && d.lv ? d.lv : db.str).plank].n; let t = -3; clearInterval(tmp.pt); call('keepScreen', true);
    const show = () => sheet('<h2>' + (t < 0 ? '자세 잡기' : '플랭크') + '</h2><p style="text-align:center"><b class="num" style="font-size:88px;line-height:1.2">' + (t < 0 ? -t : t) + '</b></p><p class="sub" style="text-align:center">목표 ' + n + '초</p>' + btns(B('plank-stop', t < 0 ? '그만두기' : '여기까지', 'go')), true);
    show(); tmp.plank = () => { clearInterval(tmp.pt); call('keepScreen', false); closeSheet(); if (t > 0) { s.plank.push(Math.min(t, n * 2)); strRedraw(); } };
    tmp.pt = setInterval(() => { t++; if (t === 0) { call('vibrate', 120); t = 0; } if (t === n) call('vibrate', 500); show(); }, 1000);
  }
  function strSave() {
    const s = tmp.st, d = day(nk), first = !d.str, res = {}, old = d.str;
    // 고칠 때는 그날 시작하던 단계로 되돌린 뒤 다시 계산한다
    if (old && old.back) db.str = Object.assign(db.str, JSON.parse(JSON.stringify(old.back)));
    const backUp = JSON.parse(JSON.stringify({ push: db.str.push, squat: db.str.squat, plank: db.str.plank, ok: db.str.ok, ng: db.str.ng })), lv = { push: db.str.push, squat: db.str.squat, plank: db.str.plank };
    ['push', 'squat', 'plank'].forEach(x => { res[x] = C.strNext(db.str, x, s[x], s.sp[x] === 9 ? 0 : s.sp[x], s.sp[x] === 9); });
    d.str = { done: true, push: s.push, squat: s.squat, plank: s.plank, sp: s.sp, lv: lv, back: backUp, t: old ? old.t : now() };
    db.str.log = (db.str.log || []).filter(l => l.k !== nk).concat({ k: nk, lv: lv }).slice(-120); tmp.st = null; save(); closePage();
    const T = x => C.STR[x][db.str[x]], u = x => (x === 'plank' ? '초' : '개');
    const line = x => ({ up: C.STR_NAME[x] + '는 다음부터 ' + T(x).name + ' ' + T(x).n + u(x) + '씩이에요.', down: C.STR_NAME[x] + '는 한 칸 낮춰서 ' + T(x).name + ' ' + T(x).n + u(x) + '씩 해요.', hurt: C.STR_NAME[x] + '는 아팠으니 다음에 더 가볍게 하고, 계속 아프면 쉬어요.' }[res[x]]);
    const msg = ['push', 'squat', 'plank'].map(line).filter(Boolean);
    if (first || msg.length) sheet('<h2>맨몸운동을 적었어요</h2>' + (msg.length ? msg.map(m => '<p>' + m + '</p>').join('') : '<p>다음에도 같은 개수로 한 번 더 해요.</p>') + btns(B('shut', '확인', 'go')));
  }

  /* ---------- 하루 보기 ---------- */
  function daySheet(k) {
    const e = C.dayOf(db, k, nk), o = e.o, f = wxDays()[k];
    if (k > nk) { const x = e.x; sheet('<h2>' + C.label(k, true) + '</h2>' + (x ? '<p>' + esc(x.why) + ' (' + TYPES[x.type][0] + ')</p>' : C.isRest(db, k) ? '<p>쉬는 날이에요.</p>' : '<p>오늘 운동 ' + C.km1(C.goalKm(db, k)) + 'km' + (C.isStr(db, k) ? ', 맨몸운동' : '') + '</p>') + (f ? '<p class="sub">' + f.lo + '~' + f.hi + '°, ' + SKY_KO[f.icon] + '</p>' : '') + btns(B('sched', '일정 적기', '', 'data-k="' + k + '"'), B('shut', '닫기', 'line'))); return; }
    const P = []; o.ss.forEach(s => (s.photos || []).forEach(p => P.push({ name: p.name, key: k, sid: s.id }))); if (o.d.extPhoto) P.push({ name: o.d.extPhoto.name, key: k });
    const m = o.d.meals || {};
    sheet('<h2>' + C.label(k, true) + '</h2><p><b>' + (C.ST_NAME[e.st] || '') + (e.full ? ', 네 가지를 다 채움' : '') + '</b></p>' + (e.x ? '<p>' + esc(e.x.why) + '</p>' : '') +
      (e.x || C.isRest(db, k) || e.st === 'before' ? '' : cells(e).html) + '<p class="sub" style="margin-top:10px">' + [o.ex > 0.04 ? '운동 ' + C.km1(o.ex) + ' / ' + C.km1(e.goal) + 'km' : '', o.walk != null ? '하루 전체 ' + C.km1(o.walk) + 'km (' + comma(o.steps || 0) + '걸음)' : '', o.brk ? '5분 산책 ' + o.brk + '번' : '', o.str ? '맨몸운동 함' : ''].filter(Boolean).join('. ') + '</p>' +
      (Object.keys(m).length ? '<p class="sub">' + SLOTS.filter(s => m[s[0]]).map(s => s[1] + ' ' + MEALS[m[s[0]]][0]).join(', ') + '</p>' : '') + (P.length ? '<div style="margin-top:12px">' + pics(P) + '</div>' : '') +
      (o.ss.length ? '<div class="list" style="background:var(--soft);margin-top:12px">' + o.ss.map(s => '<button class="li" data-act="ses" data-id="' + s.id + '"><div class="m"><b>' + hm(s.t0) + ' ' + (s.kind === 'in' ? '실내' : s.kind === 'brk' ? '5분 산책' : '밖') + ' ' + C.km1(s.km) + 'km</b><span class="sub">' + mins(s.sec) + '</span></div>' + I.next + '</button>').join('') + '</div>' : '') + (k >= C.addDays(nk, -1) && k >= db.start ? B('meal', '식사 적기', 'wide', 'data-k="' + k + '" data-s="' + (blank(k)[0] || SLOTS[0])[0] + '"') : '') + btns(B('shut', '닫기', 'line')));
  }
  function sesSheet(id) {
    const s = db.sessions.find(x => x.id === id); if (!s) return;
    const p = (s.photos || [])[s.photos.length - 1], img = p && call('photo', p.name, false);
    sheet('<h2>' + C.km1(s.km) + 'km</h2><p>' + C.label(s.key, true) + ' ' + hm(s.t0) + '~' + hm(s.t1) + '</p><p class="sub">' + [mins(s.sec), comma(s.steps) + '걸음', s.kind === 'in' ? '' : '위치로 ' + C.km1(s.gps / 1000) + 'km', s.runKm > 0.05 ? '달리기 ' + C.km1(s.runKm) + 'km' : '', s.shs ? '삼성헬스 ' + comma(s.shs) + '걸음' : ''].filter(Boolean).join(', ') + '</p>' + (s.why ? '<p class="sub">실내에서 걸은 까닭: ' + esc(s.why) + '</p>' : '') + s.flags.map(f => '<p class="sub">' + flagText(f) + '</p>').join('') + (p ? '<p class="sub">찍을 것: ' + esc(s.mission) + '</p>' : '') + (img ? '<img class="photo" alt="그날 찍은 사진" src="' + img + '">' : '') + btns(B('shut', '닫기', 'line'), B('ses-del', '지우기', 'red', 'data-id="' + s.id + '"')));
  }

  /* ---------- 점검표 ---------- */
  function reportText(wk) {
    const s = C.weekSum(db, wk, nk), L = [C.report(db, wk, nk)], ms = [], lv = db.str;
    s.w.days.forEach(e => e.o.ss.forEach(x => { const p = (x.photos || []).find(q => q.ok); if (p) ms.push(C.DOW[C.dow(e.key)] + ' ' + x.mission + (p.sim < 20 ? ' (지난 사진과 ' + p.sim + '칸 차이)' : '') + (x.why ? ' [실내: ' + x.why + ']' : '')); }));
    if (ms.length) L.push('사진에 있어야 할 것: ' + ms.join(' / '));
    const cmp = s.w.days.filter(e => e.o.d.steps && diffText(e.o.d.steps)[0]).map(e => C.DOW[C.dow(e.key)] + ' ' + diffText(e.o.d.steps)[0]); if (cmp.length) L.push('앱과 삼성헬스 걸음 차이: ' + cmp.join(', '));
    L.push(['push', 'squat', 'plank'].map(x => { const t = C.STR[x][lv[x]]; return C.STR_NAME[x] + ' ' + t.name + ' ' + t.n + (x === 'plank' ? '초' : '개'); }).join(', '));
    const wl = db.wlog.slice().sort((a, b) => (a.key < b.key ? -1 : 1)).slice(-4); if (wl.length) L.push('몸무게 ' + wl.map(x => C.label(x.key) + ' ' + x.w + 'kg').join(', '));
    return L.join('\n');
  }
  const loadImg = src => new Promise(ok => { if (!src) { ok(null); return; } const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  async function reportImage(wk) {
    const s = C.weekSum(db, wk, nk), W = 1080, c = document.createElement('canvas'); c.width = W; c.height = 1500; const g = c.getContext('2d');
    try { await Promise.all([document.fonts.load('800 60px Overpass'), document.fonts.load('700 30px Overpass')]); } catch (e) { /* 글꼴이 없어도 그린다 */ }
    const T = (t, x, y, f, col, al) => { g.font = f; g.fillStyle = col || '#1B2023'; g.textAlign = al || 'left'; g.fillText(t, x, y); }, K = 'system-ui, sans-serif';
    const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    g.fillStyle = '#EDF0F1'; g.fillRect(0, 0, W, 1500);
    g.fillStyle = '#0B7A4B'; rr(40, 40, 1000, 270, 26); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 6; rr(54, 54, 972, 242, 18); g.stroke();
    T('나갔다와 한 주 점검', 92, 122, '700 38px ' + K, '#fff'); T(C.label(wk) + '~' + C.label(C.addDays(wk, 6)), 988, 122, '600 34px ' + K, '#fff', 'right');
    T(C.km1(s.done), 92, 252, '800 118px Overpass', '#fff'); const w1 = g.measureText(C.km1(s.done)).width; T('/ ' + C.km1(s.goal) + 'km', 92 + w1 + 22, 248, '700 46px Overpass', '#fff');
    T('출석 ' + s.att + '일', 988, 206, '700 44px ' + K, '#fff', 'right'); T('맨몸운동 ' + s.str + '번, 낮 산책 ' + s.brk + '번', 988, 254, '600 32px ' + K, '#fff', 'right');
    for (let i = 0; i < 7; i++) {
      const e = s.w.days[i], col = i % 4, x = 40 + col * 253, y = i < 4 ? 344 : 850, ph = [].concat.apply([], e.o.ss.map(q => q.photos || [])).filter(p => p.ok)[0] || (e.o.d.extPhoto && e.o.d.extPhoto.ok ? e.o.d.extPhoto : null);
      g.fillStyle = '#fff'; rr(x, y, 241, 480, 16); g.fill();
      T(C.DOW[i] + ' ' + +e.key.slice(8), x + 16, y + 44, '700 31px ' + K); T(C.ST_NAME[e.st] || '', x + 225, y + 44, '700 26px ' + K, e.st === 'miss' ? '#C62A22' : C.DONE[e.st] ? '#0B7A4B' : '#566168', 'right');
      const img = ph ? await loadImg(call('photo', ph.name, false)) : null;
      g.save(); g.beginPath(); g.rect(x + 12, y + 62, 217, 250); g.clip();
      if (img) { const k = Math.max(217 / img.width, 250 / img.height); g.drawImage(img, x + 12 + (217 - img.width * k) / 2, y + 62 + (250 - img.height * k) / 2, img.width * k, img.height * k); } else { g.fillStyle = '#E1E7E9'; g.fillRect(x + 12, y + 62, 217, 250); T('사진 없음', x + 120, y + 196, '600 26px ' + K, '#7C878D', 'center'); }
      g.restore();
      T(e.o.ex > 0.04 ? C.km1(e.o.ex) + 'km' : '-', x + 16, y + 362, '800 42px Overpass'); T(e.o.steps != null ? comma(e.o.steps) + '걸음' : '', x + 16, y + 400, '600 26px ' + K, '#566168');
      const fl = []; e.o.ss.forEach(q => q.flags.forEach(f => { if (C.FLAG[f] && fl.indexOf(C.FLAG[f]) < 0) fl.push(C.FLAG[f]); })); if (fl.length) T(fl[0].slice(0, 11) + (fl.length > 1 ? ' 외 ' + (fl.length - 1) : ''), x + 16, y + 438, '700 23px ' + K, '#C62A22'); else if (e.x) T((e.x.why || '').slice(0, 9), x + 16, y + 438, '600 24px ' + K, '#1D5FAF');
      const mi = (e.o.ss.find(q => (q.photos || []).some(p => p.ok)) || {}).mission; if (mi) T(mi.slice(0, 11), x + 16, y + 466, '500 20px ' + K, '#566168');
    }
    const x = 40 + 3 * 253, m = {}; s.w.days.forEach(e => { const q = e.o.d.meals || {}; Object.keys(q).forEach(k => { m[q[k]] = (m[q[k]] || 0) + 1; }); });
    g.fillStyle = '#3B4247'; rr(x, 850, 241, 480, 16); g.fill(); T('식사', x + 16, 896, '700 30px ' + K, '#fff'); T(s.mealOk + '일 채움', x + 222, 896, '700 26px ' + K, '#F7B500', 'right'); Object.keys(MEALS).forEach((k, i) => { T(MEALS[k][0], x + 16, 948 + i * 42, '600 26px ' + K, '#fff'); T(String(m[k] || 0), x + 222, 950 + i * 42, '700 28px Overpass', '#F7B500', 'right'); });
    const pu = C.STR.push[db.str.push]; T('팔굽혀펴기', x + 16, 1222, '700 26px ' + K, '#fff'); T(pu.name, x + 16, 1259, '600 25px ' + K, '#fff'); T(pu.n + '개씩 3세트', x + 16, 1295, '600 25px ' + K, '#F7B500');
    T('빨간 글씨는 다시 볼 것, 회색 글씨는 그날 찍기로 한 것이에요.', 40, 1384, '500 28px ' + K, '#566168'); T('나갔다와 ' + (stat.name || ''), 1040, 1384, '600 26px ' + K, '#566168', 'right');
    const cut = document.createElement('canvas'); cut.width = W; cut.height = 1420; cut.getContext('2d').drawImage(c, 0, 0);
    return cut.toDataURL('image/jpeg', 0.88);
  }
  async function report() {
    const wk = C.addDays(C.weekStart(nk), 7 * (tab === 'log' ? wkOff : 0)); sheet('<h2>점검표를 만드는 중이에요</h2>', true);
    let img = ''; try { img = await reportImage(wk); } catch (e) { img = ''; }
    tmp.rep = { img: img, text: reportText(wk), name: 'nagatda-' + wk + '.jpg' };
    sheet('<h2>한 주 점검표</h2><p>클로드 채팅에 보내면 사진이 그날 것인지, 다음 주에 뭘 바꿀지 같이 볼 수 있어요. 사진이 들어 있으니 보낼 곳을 확인해 주세요.</p>' + (img ? '<img class="photo" alt="한 주 점검표" src="' + img + '">' : '<p class="bad">그림을 못 만들었어요. 글로 보낼 수 있어요.</p>') + btns(img ? B('rep-img', '그림과 글 보내기', 'go') : '', B('rep-txt', '글만 보내기', 'line')) + B('shut', '닫기', 'line wide'));
  }

  /* ---------- 설정 창 ---------- */
  const stepper = (id, v, u, a, b, st) => '<div class="step" data-id="' + id + '" data-a="' + a + '" data-b="' + b + '" data-st="' + st + '"><button data-act="num" data-d="-1" aria-label="줄이기">' + I.minus + '</button><output data-v="' + v + '">' + v + '<i>' + u + '</i></output><button data-act="num" data-d="1" aria-label="늘리기">' + I.plus + '</button></div>';
  const numOf = id => +$('[data-id="' + id + '"] output').dataset.v;
  function numStep(b) { const w = b.parentNode, o = w.querySelector('output'), v = C.clamp(+o.dataset.v + b.dataset.d * w.dataset.st, +w.dataset.a, +w.dataset.b); o.dataset.v = v; o.firstChild.nodeValue = v; }
  function bodySheet() { sheet('<h2>키와 몸무게</h2><p class="sub">걸음 길이와 열량을 어림하는 데만 써요. 폰 밖으로 안 나가요.</p><label class="f">키</label>' + stepper('h', db.me.h || 172, 'cm', 130, 210, 1) + '<label class="f">몸무게</label>' + stepper('w', db.me.w || 75, 'kg', 35, 200, 1) + btns(B('body-save', '저장', 'go'), B('shut', '닫기', 'line'))); }
  function distSheet() {
    const w = db.weeks[C.weekStart(nk)];
    sheet('<h2>하루 거리</h2><p class="sub">주마다 저절로 조금씩 바뀌어요. 직접 바꾸면 이번 주부터 바로 들어가요.</p><label class="f">오늘 운동</label><div class="opts c5" style="margin-top:6px">' + C.LADDER.slice(0, 10).map((x, i) => '<button class="opt" aria-pressed="' + (w.lv === i) + '" data-act="lv" data-v="' + i + '">' + C.km1(x) + '</button>').join('') + '</div><label class="f">하루 전체 <small>오늘 운동까지 더한 거리예요</small></label><div class="opts c5" style="margin-top:6px">' + C.TOTALS.map((x, i) => '<button class="opt" aria-pressed="' + (w.tot === i) + '" data-act="tt" data-v="' + i + '">' + C.km1(x) + '</button>').join('') + '</div>' + btns(B('shut', '닫기', 'line')));
  }
  function setLv(i, sure) {
    const w = db.weeks[C.weekStart(nk)];
    if (i > w.lv + 1 && !sure) { sheet('<h2>한 번에 ' + (i - w.lv) + '칸을 올릴까요?</h2><p>갑자기 많이 늘리면 무릎과 발목이 버티지 못할 수 있어요. 한 칸씩 올리는 게 나아요.</p>' + btns(B('dist', '돌아가기', 'go'), B('lv', '그래도 올리기', 'line', 'data-v="' + i + '" data-sure="1"'))); return; }
    w.lv = i; save(); draw(); distSheet();
  }
  function timeSheet(n) { const c = db.set.n[n]; sheet('<h2>' + ALN.find(x => x[0] === n)[1] + '</h2><label class="f">시각<input class="in" type="time" id="tm" value="' + two(c.h) + ':' + two(c.m) + '"></label>' + btns(B('time-save', '저장', 'go', 'data-n="' + n + '"'), B('shut', '닫기', 'line'))); }
  function hcSheet() {
    const w = !stat.samsung ? '<p class="bad">이 폰에 삼성헬스 앱이 없어요.</p>' : '';
    sheet('<h2>삼성헬스 잇기</h2>' + w + '<p><b>1.</b> 삼성헬스에서 오른쪽 위 점 세 개, 설정, 헬스 커넥트, 앱 권한, <b>Samsung Health</b> 순서로 들어가 <b>모두 허용</b>해 주세요.</p>' + B('req', '삼성헬스 열기', 'wide', 'data-w="samsung"') + '<p style="margin-top:14px"><b>2.</b> 이 앱이 걸음과 운동 기록을 읽게 허용해 주세요.</p>' + B('req', stat.hcOk ? '권한 다시 보기' : '읽기 허용하기', 'go wide', 'data-w="' + (stat.hcOk ? 'hcset' : 'hc') + '"') + '<p class="sub" style="margin-top:12px">걸음은 저절로 넘어오는데, 늦을 때가 있어요. 처음 허용한 뒤에는 하루 넘게 걸리기도 해요. 안 바뀌면 삼성헬스를 한 번 열었다 돌아오세요. 매일 열지 않아도 지난 7일 치는 나중에 채워요.</p>' + B('shut', '닫기', 'line wide'));
  }
  function testSheet() { const f = C.STR.push[db.str.push]; sheet('<h2>체력 재기</h2><p>바닥 팔굽혀펴기를 자세가 무너지기 전까지 몇 개 할 수 있는지 적어요. 4주마다 한 번이면 돼요.</p><label class="f">바닥 팔굽혀펴기</label>' + stepper('tp', (db.tests.slice(-1)[0] || {}).push || 5, '개', 0, 80, 1) + '<p class="sub" style="margin-top:10px">지금 하는 단계는 ' + f.name + ' ' + f.n + '개예요. 이 값으로 단계가 바뀌지는 않아요.</p>' + btns(B('test-save', '적기', 'go'), B('shut', '닫기', 'line'))); }
  function restore(txt, label) {
    const o = json(txt, null), d = o && o.app === 'nagatda' ? o.db : o;
    if (!d || !Array.isArray(d.sessions) || !d.days) { sheet('<h2>이 앱의 백업 파일이 아니에요</h2>' + btns(B('shut', '확인', 'go'))); return; }
    tmp.rs = d; sheet('<h2>이 기록으로 바꿀까요?</h2><p>' + esc(label) + '</p><p>걷기 ' + d.sessions.length + '번, 시작한 날 ' + C.label(d.start || nk) + '. 지금 기록은 자동 저장본에 한 번 남겨 둬요.</p>' + btns(B('rs-go', '바꾸기', 'go'), B('shut', '그만두기', 'line')));
  }

  /* ---------- 처음 켰을 때 ---------- */
  function onboard() {
    const o = tmp.ob || (tmp.ob = { i: 0, h: 172, w: 75, p: 5, lv: 2, hurt: null }), T = 5;
    const S = [
      () => '<h1>밖에 나가서 걷고,<br>사진 한 장 찍으면 출석이에요</h1><div style="position:relative;height:188px;margin:18px -18px 14px;overflow:hidden">' + R.scene('sun', 'day', true) + '<div style="position:absolute;left:50%;bottom:26px;margin-left:-56px;width:112px">' + R.ball('done') + '</div></div><ul><li>목표는 시간이 아니라 거리(km)예요.</li><li>날씨가 나쁘면 실내에서 걷거나 다른 날로 나눠요.</li><li>삼성헬스 걸음과 날마다 견줘요.</li></ul>',
      () => '<h1>몸에 맞게 시작할게요</h1><p class="sub" style="margin-top:6px">어림값이면 돼요. 이 폰 안에만 있어요.</p><label class="f">키</label>' + stepper('h', o.h, 'cm', 130, 210, 1) + '<label class="f">몸무게</label>' + stepper('w', o.w, 'kg', 35, 200, 1) + '<label class="f">바닥 팔굽혀펴기를 몇 개 할 수 있나요?</label>' + stepper('p', o.p, '개', 0, 60, 1) + '<label class="f">걷거나 뛸 때 가슴이 아프거나 어지러운 적이 있나요?</label><div class="opts c2" style="margin-top:6px"><button class="opt" aria-pressed="' + (o.hurt === false) + '" data-act="ob-h" data-v="0">없어요</button><button class="opt" aria-pressed="' + (o.hurt === true) + '" data-act="ob-h" data-v="1">있어요</button></div>' + (o.hurt ? '<p class="bad" style="margin-top:8px">운동을 시작하기 전에 병원에서 먼저 확인받는 게 좋아요. 그때까지는 1km를 천천히 걸어요.</p>' : ''),
      () => '<h1>하루에 얼마나 걸을까요?</h1><p style="margin-top:8px">2.0km는 빠르게 걸어 25분쯤이에요. 잘 채우면 주마다 조금씩 늘어요.</p><div class="opts c3">' + [1, 2, 4].map(i => '<button class="opt" aria-pressed="' + (o.lv === i) + '" data-act="ob-lv" data-v="' + i + '">' + C.km1(C.LADDER[i]) + 'km<small>' + { 1: '가볍게', 2: '보통', 4: '넉넉히' }[i] + '</small></button>').join('') + '</div><h3>하루 전체는 4.0km</h3><p>위에서 고른 운동 거리에, 학교에 오가고 5분 산책한 것까지 모두 더한 거리예요.</p><h3>월, 수, 금은 맨몸운동</h3><p>팔굽혀펴기, 스쿼트, 플랭크를 15분쯤 해요. ' + C.STR.push[C.pushStart(o.p)].name + ' ' + C.STR.push[C.pushStart(o.p)].n + '개씩부터예요.</p><h3>식사</h3><p>세 끼를 눌러서 적어요. 두 끼는 제대로 먹고, 면이나 배달은 한 주에 한 번까지예요.</p><h3>토요일은 쉬는 날</h3><p>빠진 날이 있으면 토요일에 하나를 채울 수 있어요.</p>',
      () => '<h1>권한 세 가지가 필요해요</h1><div class="list" style="margin-top:14px">' + [['loc', '위치', '걷는 동안 거리를 재요'], ['step', '신체 활동', '걸음을 세요'], ['notif', '알림', '나갈 시간을 알려 줘요']].map(x => '<button class="li" data-act="req" data-w="' + x[0] + '"><div class="m"><b>' + x[1] + '</b><span class="sub">' + x[2] + '</span></div><span class="val' + (stat[x[0]] ? '' : ' bad') + '">' + (stat[x[0]] ? '켜짐' : '켜기') + '</span></button>').join('') + '</div><p class="sub" style="margin-top:12px">위치는 <b>앱 사용 중에만 허용</b>과 <b>정확한 위치</b>로 골라 주세요.</p>',
      () => '<h1>삼성헬스와 이어 둘까요?</h1><p style="margin-top:8px">이 앱이 센 걸음과 삼성헬스 걸음을 날마다 견줘요. 나중에 설정에서 해도 돼요.</p><p style="margin-top:16px"><b>1.</b> 삼성헬스 설정의 헬스 커넥트, 앱 권한, <b>Samsung Health</b>에서 <b>모두 허용</b>해요.</p>' + B('req', '삼성헬스 열기', 'line wide', 'data-w="samsung" style="width:100%;margin-top:8px"') + '<p style="margin-top:16px"><b>2.</b> 이 앱이 읽게 허용해요.</p>' + B('req', stat.hcOk ? '허용했어요' : '읽기 허용하기', (stat.hcOk ? 'line' : 'sign') + ' wide', 'data-w="hc" style="width:100%;margin-top:8px"' + (stat.hcOk || !stat.hc ? ' disabled' : '')) + (stat.sdk && !stat.hc ? '<p class="sub" style="margin-top:8px">이 폰은 안드로이드 14보다 낮아서 헬스 커넥트를 못 써요. 앱이 센 걸음만 써요.</p>' : '')
    ];
    const p = $('#page'); p.hidden = false; bars('');
    p.innerHTML = '<div class="onb"><div class="dots">' + S.map((_, i) => '<i class="' + (i <= o.i ? 'on' : '') + '"></i>').join('') + '</div><div class="pb">' + S[o.i]() + '</div><div class="foot"><div class="row">' + (o.i ? B('ob-back', '이전', 'line') : '') + B('ob-next', o.i === T - 1 ? '시작하기' : '다음', 'go') + '</div></div></div>'; p.scrollTop = 0;
  }
  function obRead() { const o = tmp.ob; if (o.i === 1) { o.h = numOf('h'); o.w = numOf('w'); o.p = numOf('p'); } }
  function obDone() {
    const o = tmp.ob; db.me.h = o.h; db.me.w = o.w; Object.assign(db.str, C.strStart(o.p)); db.meta.sv = 1; db.set.lv0 = o.hurt ? 0 : o.lv; const hr = new Date(now()).getHours(); db.start = hr >= C.DSH && hr < 18 ? nk : C.addDays(nk, 1); db.created = now(); db.weeks = {}; C.rollWeeks(db, nk);
    db.tests.push({ key: nk, push: o.p }); db.meta.on = true; tmp.ob = null; $('#page').hidden = true; $('#page').innerHTML = ''; save(); draw(true); sync();
  }

  /* ---------- 누르는 것들 ---------- */
  const ACT = {
    tab: b => { tab = b.dataset.tab; if (tab === 'log') wkOff = 0; if (tab === 'cal') mon = nk.slice(0, 7); draw(true); },
    shade: () => { if (!tmp.hold) { tmp.oth = null; tmp.sc = null; closeSheet(); } }, shut: () => { tmp.sc = null; closeSheet(); if (tmp.page !== 'str') draw(); },
    'page-close': closePage,
    start: b => start(b.dataset.k), 'start-in': b => start('in', { why: b.dataset.y }), 'start-sure': () => start('out', { sure: 1 }),
    'start-noloc': b => start(b.dataset.k, Object.assign({}, pend && pend.o, { noloc: 1 })), 'start-nostep': b => start(b.dataset.k, Object.assign({}, pend && pend.o, { nostep: 1 })), 'start-locoff': b => start(b.dataset.k, { locoff: 1 }),
    brk: () => start('brk'), walk: openWalk, 'walk-min': closeWalk, end: endSheet, 'end-now': endNow,
    'end-drop': () => { call('cancelWalk'); db.cur.photos.forEach(p => call('deletePhoto', p.name)); db.cur = null; live = { on: false }; save(); closeSheet(); closeWalk(); },
    shoot: () => { closeSheet(); shoot({ t: 'walk' }); }, 'ext-photo': () => { closeSheet(); shoot({ t: 'ext' }); }, 'oth-photo': () => { closeSheet(); shoot({ t: 'other' }); },
    req: b => { const w = b.dataset.w; if (isOpen('#sheet') && !pend) closeSheet(); call('request', w); }, 'no-notif': () => { db.meta.noNotif = 1; save(); draw(); }, 'wk-ok': () => { db.weeks[C.weekStart(nk)].seen = 1; save(); draw(); },
    'ext-yes': b => { db.sched.find(x => x.id === b.dataset.id).confirm = 'yes'; save(); draw(); toast('일정으로 적었어요'); },
    'ext-no': b => { db.sched.find(x => x.id === b.dataset.id).confirm = 'no'; save(); draw(); toast('솔직하게 답해 줘서 고마워요. 1km는 12분쯤이에요'); },
    meal: b => mealSheet(b.dataset.k, b.dataset.s), 'meal-set': b => mealSet(b.dataset.k || nk, b.dataset.s, b.dataset.v, b.dataset.sure),
    amt: b => { const d = day(b.dataset.k); if (b.dataset.m) (d.mx = d.mx || {})[b.dataset.s] = 1; else if (d.mx) delete d.mx[b.dataset.s]; save(); mealDone(b.dataset.k); },
    help: b => { const x = NGuide[b.dataset.g]; sheet('<h2>' + x.title + '</h2><div class="pb">' + x.html + '</div>' + btns(B('shut', '닫기', 'line'))); },
    'mp-auto': () => { tmp.mp = { wd: { b: 'rice', l: 'rice', d: 'mix' }, we: { b: 'rice', l: 'mix', d: 'mix' } }; planSheet(); }, 'sv-ok': () => { delete db.meta.svNote; save(); draw(); },
    weight: () => { const l = db.wlog.slice(-1)[0]; sheet('<h2>몸무게</h2><p class="sub">한 주에 한 번, 아침에 같은 체중계로 재면 돼요. 3주가 넘으면 그걸 보고 밥 양을 맞춰요. 이 폰 안에만 있어요.</p>' + stepper('wg', l ? l.w : db.me.w || 75, 'kg', 35, 200, 0.5) + btns(B('weight-save', '적기', 'go'), B('shut', '닫기', 'line'))); },
    'weight-save': () => { const w = C.r1(numOf('wg')); db.me.w = w; db.wlog = db.wlog.filter(x => x.key !== nk).concat({ key: nk, w: w }); save(); closeSheet(); draw(); toast('몸무게를 적었어요'); },
    'st-lv': b => { const x = b.dataset.x; db.str[x] = C.clamp(db.str[x] + +b.dataset.d, 0, C.STR[x].length - 1); db.str.ok[x] = 0; db.str.ng[x] = 0; save(); strRedraw(); },
    'meal-plan': () => { const d = day(nk), m = d.meals || (d.meals = {}), pl = mealPlan(nk), h = lateNow() ? 24 : new Date(now()).getHours(); SLOTS.forEach((x, i) => { if (pl[x[0]] && !m[x[0]] && h >= [7, 12, 18][i]) m[x[0]] = pl[x[0]]; }); save(); draw(); toast('계획대로 적었어요'); }, 'mp-open': planSheet, 'mp-save': () => { const p = { wd: {}, we: {} }; document.querySelectorAll('#sheet select').forEach(e => { if (e.value) p[e.dataset.g][e.dataset.s] = e.value; }); db.set.meals = p; save(); closeSheet(); draw(); toast('식사 계획을 저장했어요'); },
    other: () => { tmp.oth = null; otherSheet(); }, oth: b => { const o = tmp.oth, f = b.dataset.f; o[f] = f === 'eff' ? +b.dataset.v : b.dataset.v; if (f === 'act' && o.proof === 'sh') { o.proof = o.photo ? 'photo' : ''; o.t0 = null; } otherSheet(); },
    'oth-m': b => { tmp.oth.min = C.clamp(tmp.oth.min + +b.dataset.d, 5, 480); if (tmp.oth.proof === 'sh') { tmp.oth.proof = tmp.oth.photo ? 'photo' : ''; tmp.oth.t0 = null; } otherSheet(); },
    'oth-sh': () => { const h = hcFor(tmp.oth.act); Object.assign(tmp.oth, { min: h.min, proof: 'sh', t0: h.t0 }); otherSheet(); }, 'oth-save': otherSave, 'oth-shut': () => { if (tmp.oth && tmp.oth.photo) call('deletePhoto', tmp.oth.photo.name); tmp.oth = null; closeSheet(); },
    'oth-del': b => { const l = day(nk).other, x = l.splice(+b.dataset.id, 1)[0]; if (x && x.photo) call('deletePhoto', x.photo.name); save(); draw(); toast('지웠어요'); },
    sched: b => { const k = b.dataset.k && b.dataset.k >= nk ? b.dataset.k : nk; tmp.sc = { type: 'busy', from: k, to: k, why: '' }; schedSheet(); }, sc: b => { schedRead(); tmp.sc.type = b.dataset.v; schedSheet(); }, 'sc-save': schedSave,
    'sc-del': b => { const x = db.sched.find(y => y.id === b.dataset.id); if (C.isPre(x, x.from) || x.type !== 'busy' || x.from > nk) db.sched.splice(db.sched.indexOf(x), 1); else x.confirm = 'no'; save(); schedRead(); schedSheet(); },
    str: () => { tmp.st = null; closeSheet(); strPage(); }, 'st-ok': b => { const x = b.dataset.x, d = day(nk).str; tmp.st[x].push(C.STR[x][(d && d.lv ? d.lv : db.str)[x]].n); strRedraw(); }, 'st-go': plankGo, 'plank-stop': () => tmp.plank && tmp.plank(),
    'st-d': b => { const a = tmp.st[b.dataset.x], i = +b.dataset.i; a[i] = Math.max(0, a[i] + +b.dataset.d); strRedraw(); }, 'st-sp': b => { tmp.st.sp[b.dataset.x] = +b.dataset.v; strRedraw(); }, 'st-save': strSave,
    mon: b => { const d = C.addDays(mon + '-15', b.dataset.d * 31); mon = d.slice(0, 7); draw(true); }, day: b => daySheet(b.dataset.k), wk: b => { wkOff = Math.min(0, wkOff + +b.dataset.d); draw(true); },
    ses: b => sesSheet(b.dataset.id), 'ses-del': b => sheet('<h2>이 기록을 지울까요?</h2><p>거리와 출석에서 빠지고, 되돌릴 수 없어요.</p>' + btns(B('ses-del2', '지우기', 'red', 'data-id="' + b.dataset.id + '"'), B('shut', '그대로 두기', 'go'))),
    'ses-del2': b => { const s = db.sessions.find(x => x.id === b.dataset.id); s.del = now(); (s.photos || []).forEach(p => call('deletePhoto', p.name)); s.photos = []; save(); closeSheet(); draw(); },
    pic: b => { if (b.dataset.id) sesSheet(b.dataset.id); else sheet('<img class="photo" style="margin-top:0" alt="찍은 사진" src="' + (call('photo', b.dataset.n, false) || '') + '">' + btns(B('shut', '닫기', 'line'))); },
    report: report, 'rep-img': () => call('shareImage', tmp.rep.img, tmp.rep.name, tmp.rep.text), 'rep-txt': () => call('shareText', tmp.rep.text),
    'hc': hcSheet, 'hc-help': hcSheet, 'hc-sync': () => { if (!stat.hc) { hcSheet(); return; } askHealth(); toast('삼성헬스 걸음을 다시 읽어요'); },
    num: numStep, body: bodySheet, 'body-save': () => { db.me.h = numOf('h'); db.me.w = numOf('w'); save(); closeSheet(); draw(); }, dist: distSheet, lv: b => setLv(+b.dataset.v, b.dataset.sure), tt: b => { db.weeks[C.weekStart(nk)].tot = +b.dataset.v; save(); draw(); distSheet(); },
    strday: () => sheet('<h2>맨몸운동 하는 날</h2><p class="sub">근육이 쉬게 하루씩 띄우는 게 좋아요.</p><div class="opts c5">' + [0, 1, 2, 3, 4, 5].map(d => '<button class="opt" aria-pressed="' + (db.set.strDows.indexOf(d) >= 0) + '" data-act="strd" data-v="' + d + '">' + C.DOW[d] + '</button>').join('') + '</div>' + btns(B('shut', '닫기', 'line'))), strd: b => { const a = db.set.strDows, v = +b.dataset.v, i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); a.sort(); save(); draw(); ACT.strday(); },
    time: b => timeSheet(b.dataset.n), 'time-save': b => { const v = $('#tm').value.split(':'); if (v.length === 2) { const c = db.set.n[b.dataset.n]; c.h = +v[0]; c.m = +v[1]; } save(); closeSheet(); draw(); }, 'al-sw': b => { const c = db.set.n[b.dataset.n]; c.on = !c.on; save(); draw(); }, dawn: () => { db.set.dawn = !db.set.dawn; save(); draw(); },
    'al-test': () => { if (!stat.notif) call('request', 'notif'); else { call('testNotif'); toast('알림줄을 내려 보세요'); } }, 'test': testSheet, 'test-save': () => { db.tests = db.tests.filter(t => t.key !== nk).concat({ key: nk, push: numOf('tp') }); save(); closeSheet(); draw(); },
    'bk-out': () => call('exportFile', JSON.stringify({ app: 'nagatda', v: 1, at: now(), db: db }), '나갔다와-백업-' + nk + '.json'), 'bk-in': () => call('pickFile'),
    'bk-auto': () => { const l = json(call('listSnapshots'), []); sheet('<h2>자동 저장본</h2>' + (l.length ? '<div class="opts">' + l.map(x => '<button class="opt" data-act="bk-snap" data-n="' + x.name + '">' + (x.name.indexOf('before') >= 0 ? '되돌리기 직전 기록' : x.name.replace(/data-(\d{4})(\d\d)(\d\d)\.json/, (_, y, m, d) => +m + '월 ' + +d + '일 아침까지의 기록')) + '</button>').join('') + '</div>' : '<p>아직 없어요. 하루가 지나면 생겨요.</p>') + btns(B('shut', '닫기', 'line'))); }, 'bk-snap': b => restore(call('loadSnapshot', b.dataset.n), b.textContent),
    'rs-go': () => { call('saveRestorePoint', JSON.stringify(db)); db = C.normalize(tmp.rs, now()); db.meta.on = true; db.cur = null; tmp.rs = null; if (C.fixStr(db)) db.meta.svNote = 1; C.rollWeeks(db, nk); save(); closeSheet(); draw(true); toast('기록을 바꿨어요'); },
    'up-check': () => { tmp.upAsk = 1; toast('새 버전을 찾아볼게요'); call('updateCheck'); }, 'up-get': () => { sheet('<h2>새 버전을 받는 중이에요</h2><p><b class="num" id="up-p" style="font-size:40px">0</b>%</p>', true); call('updateGet'); }, 'up-later': () => { db.meta.upSkip = upd && upd.code; upd = null; save(); draw(); }, 'up-go': () => call('updateInstall'),
    g: b => { const x = NGuide[b.dataset.g]; page(x.title, x.html, 'g'); },
    'ob-next': () => { obRead(); const o = tmp.ob; if (o.i === 1 && o.hurt == null) { toast('마지막 질문에 답해 주세요'); return; } if (o.i === 4) { obDone(); return; } if (o.i === 1 && o.hurt) o.lv = 1; o.i++; stat = json(call('status'), stat) || {}; onboard(); }, 'ob-back': () => { obRead(); tmp.ob.i--; onboard(); }, 'ob-h': b => { obRead(); tmp.ob.hurt = b.dataset.v === '1'; const y = $('#page').scrollTop; onboard(); $('#page').scrollTop = y; }, 'ob-lv': b => { tmp.ob.lv = +b.dataset.v; onboard(); }
  };
  document.addEventListener('click', ev => { const b = ev.target.closest('[data-act]'); if (!b || b.disabled) return; $('#toast').classList.remove('on'); const f = ACT[b.dataset.act]; if (f) { ev.preventDefault(); f(b); } });
  let past = false;
  $('#view').addEventListener('scroll', () => { if (tab !== 'home' || isOpen('#walk') || isOpen('#page')) return; const p = $('#view').scrollTop > 330; if (p !== past) { past = p; if (p) bars(''); else bars(R.skyColor(sky(), tod()), tod() !== 'night'); } }, { passive: true });
  document.addEventListener('change', ev => { if (tmp.sc && ev.target.type === 'date') { schedRead(); schedSheet(); } });

  /* ---------- 폰이 알려 주는 일 ---------- */
  const EV = {
    events: () => json(call('takeEvents'), []).forEach(x => { if (x.e === 'photo') onPhoto(x.d); else if (x.e === 'walk') finish(x.d); }),
    resume: () => { refresh(); },
    pause: () => { pushAlarms(); },
    open: a => opened(a),
    perm: w => { stat = json(call('status'), stat) || {}; if (tmp.ob) { onboard(); return; } if (pend) { const p = pend; pend = null; closeSheet(); if ((w === 'loc' && stat.loc) || (w === 'step' && stat.step)) start(p.kind, p.o); else draw(); return; } if (w === 'hc' && stat.hcOk) { closeSheet(); toast('삼성헬스 걸음을 읽을 수 있어요'); askHealth(); } draw(); },
    'perm-settings': () => { pend = null; closeSheet(); toast('설정 화면에서 직접 켜 주세요'); },
    steps: s => { onSteps(json(s, {}) || {}); if (db.meta.on) { save(); if (!isOpen('#walk')) draw(); } },
    health: s => onHealth(json(s, {}) || {}),
    weather: s => { const o = json(s, {}); if (o && o.ok) { db.meta.wx = { t: now(), data: o.data }; save(); } if (!isOpen('#walk')) draw(); },
    clock: s => { const o = json(s, {}); if (o && o.server > 0) { db.meta.clock = o.local - o.server; save(); } },
    'photo-wait': () => toast('사진을 확인하고 있어요'),
    picked: n => restore(call('takePickedText'), n), 'picked-fail': () => toast('파일을 못 읽었어요'), exported: r => { if (r === 'ok') { db.meta.bk = now(); save(); } toast(r === 'ok' ? '백업을 저장했어요' : r === 'cancel' ? '저장을 그만뒀어요' : '저장을 못 했어요'); },
    shared: r => { if (r !== 'ok') toast('보내기를 못 열었어요'); }, toast: toast,
    update: s => { const o = json(s, {}); if (o && o.ok && o.code > o.now) { if (tmp.upAsk || db.meta.upSkip !== o.code) { upd = o; if (tmp.upAsk) sheet('<h2>새 버전 ' + esc(o.name) + '</h2><p>' + esc(o.note) + '</p>' + btns(B('up-get', '받아서 설치', 'go'), B('shut', '나중에', 'line'))); draw(); } } else if (tmp.upAsk) toast(o && o.ok ? '지금이 가장 새 버전이에요' : '새 버전을 확인하지 못했어요'); tmp.upAsk = 0; },
    'update-pct': p => { const e = $('#up-p'); if (e) e.textContent = p; },
    'update-done': r => { if (r === 'permission') sheet('<h2>설치 허용이 필요해요</h2><p>방금 열린 화면에서 이 앱의 설치를 허용한 뒤 돌아와서 눌러 주세요.</p>' + btns(B('up-go', '설치하기', 'go'), B('shut', '닫기', 'line'))); else { closeSheet(); if (r !== 'installer') toast(r === 'same' ? '지금이 가장 새 버전이에요' : '받기를 못 했어요. 인터넷을 확인해 주세요'); } }
  };
  window.__native = (e, a) => { try { if (EV[e]) EV[e](a); } catch (x) { console.error(e, x); } };
  window.__handleBack = () => {
    if (isOpen('#sheet')) { if (!tmp.hold) { ACT.shade(); if (tmp.page !== 'str' && !tmp.ob) draw(); } return true; }
    if (tmp.ob) { if (tmp.ob.i) { ACT['ob-back'](); return true; } return false; }
    if (isOpen('#page')) { closePage(); return true; }
    if (isOpen('#walk')) { closeWalk(); return true; }
    if (tab !== 'home') { tab = 'home'; draw(true); return true; }
    return false;
  };
  function opened(a) {
    if (!a || !db.meta.on) { if (a === 'privacy') { const x = NGuide.privacy; page(x.title, x.html, 'g'); } return; }
    if (a === 'walk') { if (live && live.on) openWalk(); return; }
    if (isOpen('#walk')) return;
    if (a === 'brk') { tab = 'home'; draw(true); if (!live || !live.on) start('brk'); } else if (a === 'week') { tab = 'cal'; draw(true); } else if (a === 'report') { tab = 'log'; wkOff = 0; draw(true); report(); } else if (a === 'privacy') { const x = NGuide.privacy; page(x.title, x.html, 'g'); } else { tab = 'home'; draw(true); if (a === 'meal') { const l = blank(nk); if (l.length) mealSheet(nk, l[0][0]); } }
  }

  /* ---------- 시작 ---------- */
  function refresh() {
    const k = C.keyOf(now()); if (k !== nk) { nk = k; mon = null; }
    stat = json(call('status'), stat) || {};
    if (!db.meta.on) { if (tmp.ob) { obRead(); onboard(); } return; }
    if (C.rollWeeks(db, nk)) save();
    live = json(call('walkState'), { on: false }) || { on: false };
    if (db.cur) { if (live.on) { if (live.lost) call('resumeWalk'); if (!isOpen('#walk') && !tmp.seenWalk) { tmp.seenWalk = 1; openWalk(); } } else recover(); }
    else if (live.on) call('cancelWalk');
    EV.events(); if (!isOpen('#walk')) draw(); sync();
    if (now() - (db.meta.upAt || 0) > 12 * C.HOUR) { db.meta.upAt = now(); call('updateCheck'); }
  }
  function boot() {
    const s = call('loadData') || ''; let d = json(s, null);
    if (s && !d) { const l = json(call('listSnapshots'), []); for (let i = 0; i < l.length && !d; i++) d = json(call('loadSnapshot', l[i].name), null); if (d) setTimeout(() => toast('기록 파일이 깨져서 자동 저장본을 불러왔어요'), 600); }
    nk = C.keyOf(now()); db = C.normalize(d, now()); stat = json(call('status'), {}) || {};
    if (!db.meta.on) { onboard(); const a = call('takeLaunchAction'); if (a) opened(a); return; }
    if (C.fixStr(db)) { db.meta.svNote = 1; save(); }
    refresh(); opened(call('takeLaunchAction'));
  }
  window.__app = { get db() { return db; }, get live() { return live; }, get nk() { return nk; }, start: start, draw: draw, save: save };
  boot();
  setInterval(() => { if (!document.hidden && db.meta.on && !isOpen('#walk') && !isOpen('#sheet') && !isOpen('#page')) { if (C.keyOf(now()) !== nk) refresh(); else if (tab === 'home') draw(); } }, 60000);
})();
