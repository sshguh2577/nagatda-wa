// node test/ui.js [그림 저장할 곳]  화면을 헤드리스 크롬으로 열어 눌러 보고 그림을 남긴다
const path = require('path'), fs = require('fs');
let pw; try { pw = require('playwright'); } catch (e) { pw = require('/opt/npm-tools/node_modules/playwright'); }
process.env.TZ = 'Asia/Seoul';
const N = require('../app/src/main/assets/www/core.js');
const OUT = process.argv[2] || '/tmp/shots', URL = 'file://' + path.resolve(__dirname, '../app/src/main/assets/www/index.html');
const T = (k, h, m) => N.at(k, h, m || 0);
let ok = 0, ng = 0; const is = (c, m) => { if (c) ok++; else { ng++; console.log('틀림: ' + m); } };
function wx(k, cur, over) {
  const days = [], g = f => days.map(f);
  for (let i = -1; i < 8; i++) days.push(N.addDays(k, i));
  const D = Object.assign({ code: [71, 73, 3, 1, 0, 2, 61, 1, 0], snow: [1.2, 0.8, 0, 0, 0, 0, 0, 0, 0], rain: [1, 0.8, 0, 0, 0, 0, 8, 0, 0], hi: [3, 2, 4, 6, 7, 5, 8, 6, 5], lo: [-2, -3, -2, -1, 0, 0, 3, -1, -2] }, over);
  const time = []; days.forEach(d => { for (let h = 0; h < 24; h++) time.push(d + 'T' + String(h).padStart(2, '0') + ':00'); });
  return { current: Object.assign({ time: k + 'T07:45', temperature_2m: -1, apparent_temperature: -4, precipitation: 0, snowfall: 0, weather_code: 3, wind_speed_10m: 3, is_day: 1 }, cur),
    hourly: { time: time, temperature_2m: time.map(() => 0), precipitation: time.map((t, i) => (i < 30 ? .1 : 0)), snowfall: time.map((t, i) => (i < 30 ? .08 : 0)), weather_code: time.map(() => 3) },
    daily: { time: days, weather_code: D.code, temperature_2m_max: D.hi, temperature_2m_min: D.lo, apparent_temperature_max: D.hi.map(x => x - 3), precipitation_sum: D.rain, snowfall_sum: D.snow, precipitation_probability_max: D.rain.map(x => (x ? 80 : 10)), wind_speed_10m_max: days.map(() => 5), sunrise: days.map(d => d + 'T07:41'), sunset: days.map(d => d + 'T17:32') }, pm25: 18 };
}
function base(start) { const d = N.fresh(T(start, 9)); d.start = start; d.me = { h: 172, w: 80, stride: 0 }; d.meta.on = true; N.rollWeeks(d, start); return d; }
let id = 0;
function walk(d, k, km, o) { o = o || {}; id++; d.sessions.push(Object.assign({ id: 'w' + id, key: k, kind: 'out', t0: T(k, 8, 5), t1: T(k, 8, 5) + km * 720000, sec: Math.round(km * 720), steps: Math.round(km * 1420), gps: Math.round(km * 1000), run: 0, km: km, runKm: 0, by: 'gps', flags: [], mission: '표지판이나 간판 하나', photos: o.no ? [] : [{ name: k.replace(/-/g, '') + '-0815' + String(10 + id).slice(-2) + '.jpg', ok: true, sha: 'q' + id, dh: (id * 2654435761 >>> 0).toString(16).padStart(8, '0').repeat(2), t: T(k, 8, 15), sim: 30 }] }, o)); }
(async () => {
  const br = await pw.chromium.launch({ args: ['--disable-background-networking', '--disable-component-update', '--no-first-run'] });
  async function open(o) {
    const cx = await br.newContext({ viewport: { width: o.w || 412, height: o.h || 892 }, deviceScaleFactor: 2, timezoneId: 'Asia/Seoul', locale: 'ko-KR', colorScheme: o.dark ? 'dark' : 'light', hasTouch: true });
    const p = await cx.newPage(); p.errs = [];
    p.on('pageerror', e => p.errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    await p.clock.install({ time: new Date(o.at) });
    await p.addInitScript(m => { window.__mock = m; }, o.mock || {}); await p.addInitScript({ path: path.join(__dirname, 'mock.js') });
    await p.goto(URL); await p.waitForTimeout(350);
    p.shot = async (n, full) => { if (full) { const h = await p.evaluate(() => document.querySelector('#view').scrollHeight + 60); await p.setViewportSize({ width: o.w || 412, height: Math.max(h, o.h || 892) }); await p.waitForTimeout(80); } await p.screenshot({ path: OUT + '/' + n + '.png' }); if (full) await p.setViewportSize({ width: o.w || 412, height: o.h || 892 }); };
    p.act = async (sel) => { await p.click(sel); await p.waitForTimeout(90); };
    p.db = () => p.evaluate(() => __app.db);
    p.end = async n => { is(!p.errs.length, n + ' 오류 ' + p.errs.join(' | ')); await cx.close(); };
    return p;
  }
  // 1. 처음 켰을 때
  let p = await open({ at: T('2026-12-28', 7, 50), mock: { status: { loc: false, step: false, notif: false, hcOk: false }, wx: wx('2026-12-28') } });
  await p.shot('01-처음1'); await p.act('[data-act=ob-next]'); await p.act('[data-act=ob-next]'); is(await p.isVisible('#toast.on'), '답 안 하면 못 넘어감');
  await p.act('[data-act=ob-h][data-v="0"]'); await p.shot('02-처음2'); await p.act('[data-act=ob-next]'); await p.shot('03-처음3'); await p.act('[data-act=ob-next]'); await p.shot('04-처음4');
  for (const w of ['loc', 'step', 'notif']) await p.act('.li[data-w=' + w + ']'); is(await p.evaluate(() => __phone.st.loc && __phone.st.step && __phone.st.notif), '권한 셋'); await p.act('[data-act=ob-next]'); await p.shot('05-처음5'); await p.act('[data-act=ob-next]'); await p.waitForTimeout(200);
  let d = await p.db(); is(d.meta.on && d.start === '2026-12-28' && d.me.h === 172, '시작 저장'); is(await p.evaluate(() => (__phone.alarms || []).length) >= 0, '알림 넘김'); await p.shot('06-오늘-첫날', true);
  await p.waitForTimeout(600); const al = await p.evaluate(() => __phone.alarms); is(al && al.length > 20, '알림 ' + (al && al.length)); 
  // 2. 나가기
  await p.act('.gobar [data-act=start][data-k=out]'); is(await p.isVisible('#walk'), '걷는 화면'); is(await p.evaluate(() => __phone.arg.floor === 1000 && __phone.arg.goal === 2000), '목표 넘김'); await p.shot('07-걷기-시작');
  await p.evaluate(() => Object.assign(__phone.walk, { sec: 540, steps: 1010, dist: 720, from: 130, fixes: 200, fixAge: 1, max: 130 })); await p.waitForTimeout(1100); await p.act('[data-act=shoot]'); await p.waitForTimeout(150); is(/200m/.test(await p.textContent('#sheet')), '가까우면 다시'); await p.shot('08-사진-다시'); await p.act('#sheet [data-act=shut]');
  await p.evaluate(() => Object.assign(__phone.walk, { sec: 900, steps: 1700, dist: 1240, from: 610, max: 610 })); await p.waitForTimeout(1100); await p.act('[data-act=shoot]'); await p.waitForTimeout(150); is(/확인됐어요/.test(await p.textContent('#sheet')), '사진 통과'); await p.shot('09-사진-통과'); await p.act('#sheet [data-act=shut]'); await p.waitForTimeout(1100); await p.shot('10-걷는-중');
  await p.act('[data-act=end]'); await p.shot('11-끝내기'); await p.act('[data-act=end-now]'); await p.waitForTimeout(300); is(/출석이에요/.test(await p.textContent('#sheet')), '출석 도장'); await p.shot('12-다녀옴'); await p.act('#sheet [data-act=str]'); await p.shot('13-맨몸운동');
  d = await p.db(); is(d.sessions.length === 1 && d.sessions[0].km === 1.24 && !d.cur, '기록 저장'); await p.end('첫날');
  // 3. 맨몸운동 끝까지
  const d3 = base('2026-12-28'); walk(d3, '2026-12-28', 2.1); p = await open({ at: T('2026-12-28', 17, 10), mock: { data: d3, wx: wx('2026-12-28', { weather_code: 1, temperature_2m: 3, apparent_temperature: 1 }), steps: { '2026-12-28': { n: 5740 } }, hc: { '2026-12-28': { all: 5810, sh: 5810 } } } });
  await p.shot('14-오늘-저녁', true); await p.act('.stop [data-act=str]'); for (const x of ['push', 'squat']) { for (let i = 0; i < 3; i++) await p.act('[data-act=st-ok][data-x=' + x + ']'); await p.act('[data-act=st-sp][data-x=' + x + '][data-v="1"]'); }
  await p.evaluate(() => { const s = document.querySelector('#page'); s.scrollTop = 0; }); await p.shot('15-맨몸운동-하는-중');
  for (let i = 0; i < 3; i++) { await p.act('[data-act=st-go]'); await p.clock.runFor(19000); if (i === 0) await p.shot('16-플랭크'); await p.act('[data-act=plank-stop]'); } await p.act('[data-act=st-sp][data-x=plank][data-v="1"]'); await p.act('[data-act=st-save]'); await p.waitForTimeout(80);
  d = await p.db(); is(d.days['2026-12-28'].str.done && d.days['2026-12-28'].str.plank.length === 3 && d.str.ok.push === 1, '맨몸운동 저장 ' + JSON.stringify(d.days['2026-12-28'].str)); await p.shot('17-맨몸운동-끝'); await p.act('#sheet [data-act=shut]');
  is(d.days['2026-12-28'].steps.n === 5810, '걸음 합침'); 
  // 식사
  await p.act('[data-act=meal][data-s=l]'); await p.shot('18-식사'); await p.act('[data-act=meal-set][data-v=noodle]'); is(/얼마나 먹었어요/.test(await p.textContent('#sheet')), '양 묻기'); await p.act('[data-act=amt][data-m="1"]'); await p.act('[data-act=meal][data-s=d]'); await p.act('[data-act=meal-set][data-v=noodle]'); is(/2번째/.test(await p.textContent('#sheet')), '두 번째 면은 다시 묻기'); await p.shot('19-식사-두번째'); await p.act('#sheet [data-act=shut]');
  await p.act('[data-act=meal][data-s=b]'); await p.act('[data-act=meal-set][data-v=rice]'); await p.shot('19b-식판'); await p.act('[data-act=amt]:not([data-m])'); await p.act('[data-act=meal][data-s=d]'); await p.act('[data-act=meal-set][data-v=mix]'); await p.act('[data-act=amt]:not([data-m])'); d = await p.db();
  is(JSON.stringify([d.days['2026-12-28'].meals, d.days['2026-12-28'].mx]) === '[{"l":"noodle","b":"rice","d":"mix"},{"l":1}]', '식사 저장 ' + JSON.stringify([d.days['2026-12-28'].meals, d.days['2026-12-28'].mx])); is(/오늘 식사를 채웠어요/.test(await p.textContent('.hint')) && /꽉 찼어요/.test(await p.textContent('#view')), '네 가지를 다 하면 꽉 참'); await p.shot('19c-꽉찬날', true);
  await p.act('[data-act=other]'); await p.shot('20-다른운동'); await p.act('[data-act=oth-save]'); await p.act('[data-act=sched]'); await p.shot('21-일정'); await p.fill('#sc-why', '학과 행사'); await p.act('[data-act=sc-save]'); d = await p.db(); is(d.sched.length === 1, '일정 저장'); await p.shot('22-오늘-일정', true); await p.end('저녁');
  // 4. 세 주 쌓인 뒤
  const d4 = base('2026-12-28'), ks = []; for (let i = 0; i < 17; i++) ks.push(N.addDays('2026-12-28', i));
  const kmOf = { 0: 2.1, 1: 2.0, 2: 1.1, 3: 2.2, 5: 1.6, 7: 2.0, 8: 2.3, 9: 1.2, 10: 2.1, 12: 0, 14: 2.4, 15: 2.2 }; ks.forEach((k, i) => { if (kmOf[i]) walk(d4, k, kmOf[i], i === 9 ? { kind: 'in', why: '비나 눈이 와요', mission: '걷는 자리에서 손가락 3개를 펴고', by: 'step' } : i === 8 ? { flags: ['ride'] } : {}); d4.days[k] = { steps: { n: 4200 + i * 170, app: 4200 + i * 170, sh: i === 7 ? 2100 : 4350 + i * 160 }, meals: { b: 'rice', l: i % 5 === 0 ? 'noodle' : 'rice', d: 'shake' } }; if ([1, 3, 5].includes(N.dow(k)) && kmOf[i]) d4.days[k].str = { done: true, push: [6, 6, 6], squat: [8, 8, 8], plank: [15, 15, 15], sp: { push: 1, squat: 1, plank: 1 }, lv: { push: 0, squat: 0, plank: 0 } }; });
  d4.days['2027-01-01'] = { steps: { n: 6200, app: 6200, sh: 6100 } }; d4.sched.push({ id: 'z1', type: 'busy', from: '2027-01-01', to: '2027-01-01', why: '새해 본가', at: T('2026-12-30', 20) }, { id: 'z2', type: 'trip', from: '2027-01-25', to: '2027-01-29', why: '전공탐방', at: T('2026-12-30', 20) });
  N.rollWeeks(d4, '2027-01-03'); N.rollWeeks(d4, '2027-01-10');
  const steps4 = {}; ks.slice(-8).forEach((k, i) => { steps4[k] = { n: d4.days[k].steps.app }; });
  const m4 = { data: d4, wx: wx('2027-01-13', { weather_code: 61, precipitation: 0.6, temperature_2m: 5, apparent_temperature: 2 }), steps: steps4 };
  p = await open({ at: T('2027-01-13', 12, 20), mock: m4 }); await p.shot('30-오늘-비', true); await p.act('[data-tab=cal]'); await p.shot('31-출석', true); await p.act('.cd[data-k="2027-01-06"]'); await p.shot('32-하루보기'); await p.act('#sheet [data-act=shut]'); await p.act('[data-tab=log]'); await p.act('[data-act=wk][data-d="-1"]'); await p.shot('33-기록', true);
  await p.act('[data-act=report]'); await p.waitForTimeout(1200); await p.shot('34-점검표'); const img = await p.evaluate(() => document.querySelector('#sheet img') && document.querySelector('#sheet img').src); is(!!img && img.length > 50000, '점검표 그림'); if (img) fs.writeFileSync(OUT + '/35-점검표-그림.jpg', Buffer.from(img.split(',')[1], 'base64')); await p.act('[data-act=rep-img]'); const sh = await p.evaluate(() => __phone.shared); is(/한 주 점검/.test(sh || ''), '글 함께 보냄'); fs.writeFileSync(OUT + '/35-글.txt', sh || ''); await p.act('#sheet [data-act=shut]');
  await p.act('[data-tab=set]'); await p.shot('36-설정', true); await p.act('[data-act=dist]'); await p.shot('37-거리'); await p.act('#sheet [data-act=shut]'); await p.act('[data-g=why]'); await p.shot('38-까닭'); await p.act('[data-act=page-close]'); await p.end('세 주');
  // 5. 어두운 화면, 큰 눈, 밤
  p = await open({ at: T('2027-01-13', 19, 20), dark: true, mock: Object.assign({}, m4, { wx: wx('2027-01-13', { weather_code: 75, temperature_2m: -2, apparent_temperature: -8, is_day: 0 }) }) }); await p.shot('40-밤-큰눈', true); await p.act('[data-act=start][data-k=out]'); await p.shot('41-그래도-밖으로'); await p.act('#sheet [data-act=start]'); await p.evaluate(() => Object.assign(__phone.walk, { sec: 500, steps: 900 })); await p.waitForTimeout(1100); await p.shot('42-실내-걷기'); await p.end('밤');
  // 6. 작은 폰
  p = await open({ at: T('2026-12-28', 9, 0), w: 340, h: 680, mock: { data: base('2026-12-28'), wx: wx('2026-12-28', { weather_code: 0, temperature_2m: 2, apparent_temperature: 0 }, {}) } }); await p.shot('50-작은폰'); is(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '옆으로 안 넘침'); await p.end('작은 폰');
  // 7. 밤 12시 반에 깔았을 때, 식사 계획
  p = await open({ at: T('2026-12-28', 0, 30), dark: true, mock: { wx: wx('2026-12-28', { weather_code: 3, temperature_2m: -1, apparent_temperature: -4, is_day: 0 }) } });
  await p.act('[data-act=ob-next]'); await p.act('[data-act=ob-h][data-v="0"]'); for (let i = 0; i < 4; i++) await p.act('[data-act=ob-next]'); d = await p.db(); is(d.start === '2026-12-28' && await p.evaluate(() => __app.nk) === '2026-12-27', '밤에 깔면 내일부터'); is(/내일부터/.test(await p.textContent('.say')), '내일부터라고 말함'); await p.shot('60-밤-첫날');
  await p.act('[data-tab=set]'); await p.act('[data-act=mp-open]'); for (const [g, s, v] of [['wd', 'b', 'rice'], ['wd', 'l', 'rice'], ['wd', 'd', 'shake'], ['we', 'b', 'rice'], ['we', 'l', 'rice'], ['we', 'd', 'shake']]) await p.selectOption('#sheet select[data-g=' + g + '][data-s=' + s + ']', v); await p.waitForTimeout(250); await p.act('[data-act=mp-auto]'); is(await p.inputValue('#sheet select[data-g=we][data-s=l]') === 'mix', '추천 계획'); await p.selectOption('#sheet select[data-g=we][data-s=l]', 'rice'); await p.selectOption('#sheet select[data-g=we][data-s=d]', 'shake'); await p.waitForTimeout(100); await p.shot('61-식사계획'); await p.act('[data-act=mp-save]'); await p.act('[data-tab=home]'); await p.evaluate(() => document.querySelector('[data-act=meal-plan]').scrollIntoView({ block: 'center' })); await p.shot('62-계획대로'); await p.act('[data-act=meal-plan]'); d = await p.db(); is(JSON.stringify(d.days['2026-12-27'].meals) === '{"b":"rice","l":"rice","d":"shake"}', '계획대로 적기 ' + JSON.stringify(d.days['2026-12-27'].meals));
  // 그 밤에 바로 나가서 채우면 그날부터 센다
  await p.act('.gobar [data-act=start][data-k=out]'); await p.evaluate(() => Object.assign(__phone.walk, { sec: 1000, steps: 1800, dist: 1300, from: 400, fixes: 300, fixAge: 1 })); await p.waitForTimeout(1100); await p.act('[data-act=shoot]'); await p.waitForTimeout(150); await p.act('#sheet [data-act=shut]'); await p.act('[data-act=end]'); await p.act('[data-act=end-now]'); await p.waitForTimeout(300); d = await p.db(); is(d.start === '2026-12-27' && d.sessions.length === 1, '밤에 걸으면 그날부터'); await p.shot('63-밤-다녀옴'); await p.end('밤 설치');
  // 8. 여러 가지 날
  const mild = k => wx(k, { weather_code: 1, temperature_2m: 6, apparent_temperature: 4 }, { snow: [0, 0, 0, 0, 0, 0, 0, 0, 0], rain: [0, 0, 0, 0, 0, 0, 0, 0, 0], code: [1, 1, 1, 1, 1, 1, 1, 1, 1] });
  const dz = (k, f) => { const x = base('2026-12-28'); for (let q = '2026-12-28'; q < k; q = N.addDays(q, 1)) if (![0, 6].includes(N.dow(q))) walk(x, q, 2.1); f(x); return x; };
  const cases = [
    ['70-일정-미리', '2026-12-30', 14, x => { x.sched.push({ id: 'p', type: 'busy', from: '2026-12-30', to: '2026-12-30', why: '근로 교육', at: T('2026-12-29', 20) }); x.days['2026-12-30'] = { steps: { app: 1200, n: 1200 } }; }, 0],
    ['71-일정-당일-밤', '2026-12-30', 21, x => { x.sched.push({ id: 'p', type: 'busy', from: '2026-12-30', to: '2026-12-30', why: '갑자기 행사', at: T('2026-12-30', 9) }); x.days['2026-12-30'] = { steps: { app: 6400, n: 6400 } }; }, 0],
    ['72-여행', '2026-12-31', 13, x => { x.sched.push({ id: 'p', type: 'trip', from: '2026-12-31', to: '2027-01-02', why: '새해 여행', at: T('2026-12-29', 20) }); }, 0],
    ['73-토요일-보충', '2027-01-02', 10, x => { x.sessions = x.sessions.filter(q => q.key !== '2026-12-31'); }, 0],
    ['74-토요일-쉼', '2027-01-02', 10, () => {}, 0],
    ['75-아픔', '2026-12-30', 10, x => { x.sched.push({ id: 'p', type: 'sick', from: '2026-12-30', to: '2026-12-30', why: '감기', at: T('2026-12-30', 8) }); }, 0]
  ];
  for (const [n, k, h, f] of cases) { p = await open({ at: T(k, h, 5), mock: { data: dz(k, f), wx: mild(k) } }); await p.shot(n); await p.end(n); }
  p = await open({ at: T('2026-12-30', 21, 5), mock: { data: dz('2026-12-30', cases[1][3]), wx: mild('2026-12-30') } }); await p.act('[data-act=ext-photo]'); await p.waitForTimeout(200); await p.act('#sheet [data-act=shut]'); await p.act('[data-act=ext-yes]'); d = await p.db(); is(N.dayOf(d, '2026-12-30', '2026-12-30').st === 'ext', '당일 일정: 사진과 밤 확인이면 출석'); await p.end('당일 일정');
  // 9. 밤에 깔아도 삼성헬스를 지난 7일부터 읽고, 달력 날짜로 견준다
  const d9 = base('2026-12-28'); d9.weeks = { '2026-12-27': { lv: 4, tot: 2, why: '' } }; p = await open({ at: T('2026-12-28', 1, 20), dark: true, mock: { data: d9, wx: wx('2026-12-28', { is_day: 0 }), steps: { '2026-12-27': { n: 900, p: 1, c: 640, cp: 1 } }, hc: { '2026-12-27': { all: 5210, sh: 5210 } } } });
  is(await p.evaluate(() => __phone.health.from) === '2026-12-20', '지난 7일부터 읽음 ' + await p.evaluate(() => __phone.health.from)); is(/하루 전체/.test(await p.textContent('.board')) && /5,210걸음/.test(await p.textContent('#view')), '삼성헬스 걸음 보임'); await p.evaluate(() => { document.querySelector('#view').scrollTop = 900; }); await p.waitForTimeout(200); is((await p.evaluate(() => __phone.bars[0])) === '#16191C', '넘기면 위 막대도 바탕색'); await p.shot('80-걸음비교'); await p.act('[data-tab=cal]'); is(/2.8km가 돼요/.test(await p.textContent('#view')) && /4.5km가 돼요/.test(await p.textContent('#view')), '다음 주 안내'); await p.shot('81-다음주', true); await p.end('밤 삼성헬스');
  // 10. 예전 판에서 올라온 사람: 시작 자세, 도움말, 한 칸 바꾸기, 어제 식사
  const d10 = base('2026-12-28'); walk(d10, '2026-12-28', 2.1); d10.str.push = 0; d10.tests = [{ key: '2026-12-27', push: 5 }]; delete d10.meta.sv; d10.days['2026-12-28'] = { meals: { b: 'rice' }, steps: { app: 6000, n: 6000, capp: 6000 } }; d10.wlog = [{ key: '2026-12-28', w: 90 }];
  p = await open({ at: T('2026-12-30', 12, 50), mock: { data: d10, wx: mild('2026-12-30') } }); d = await p.db(); is(d.str.push === 6 && d.str.plank === 3 && d.meta.sv === 1, '시작 자세 올림 ' + JSON.stringify(d.str)); is(/30cm 높이 짚고 6개/.test(await p.textContent('.note')), '올렸다고 알려 줌'); await p.shot('90-올라온-사람', true); await p.act('[data-act=sv-ok]'); is(!(await p.isVisible('[data-act=sv-ok]')), '알겠어요');
  await p.act('.q[data-g=fill]'); is(/못 하면 어떻게 되나요/.test(await p.textContent('#sheet')), '물음표 설명'); await p.shot('91-채우기-설명'); await p.act('#sheet [data-act=shut]'); await p.act('.q[data-g=food]'); await p.shot('92-식사-설명'); await p.act('#sheet [data-act=shut]');
  await p.act('.stop [data-act=str]'); await p.shot('93-맨몸운동-시작'); await p.act('[data-act=st-lv][data-x=push][data-d="1"]'); is((await p.db()).str.push === 7, '한 칸 어렵게'); await p.act('#page [data-act=help]'); await p.shot('94-단계-설명'); await p.act('#sheet [data-act=shut]'); is(await p.isVisible('#page .ex'), '설명을 닫으면 운동 화면'); await p.act('[data-act=page-close]');
  await p.evaluate(() => document.querySelector('.hint').scrollIntoView({ block: 'center' })); await p.act('[data-act=meal][data-k="2026-12-29"]'); for (const [v, amt] of [['rice', 1], ['light', 0], ['none', 0]]) { await p.act('#sheet [data-act=meal-set][data-v=' + v + ']'); if (amt) await p.act('[data-act=amt]:not([data-m])'); } d = await p.db(); is(JSON.stringify(d.days['2026-12-29'].meals) === '{"b":"rice","l":"light","d":"none"}' && !(await p.isVisible('#sheet')), '어제 식사 이어 적기 ' + JSON.stringify(d.days['2026-12-29'].meals));
  await p.act('[data-tab=log]'); await p.act('[data-act=weight]'); await p.shot('95-몸무게'); await p.act('#sheet [data-act=num][data-d="-1"]'); await p.act('[data-act=weight-save]'); d = await p.db(); is(d.wlog.length === 2 && d.wlog[1].w === 89.5 && d.me.w === 89.5, '몸무게 적기'); await p.shot('96-기록', true); await p.act('[data-tab=set]'); await p.shot('97-설정', true); await p.act('.li[data-g=str]'); await p.shot('98-단계-전체', false); await p.act('[data-act=page-close]'); await p.end('올라온 사람');
  console.log('화면 맞음 ' + ok + ', 틀림 ' + ng); await br.close(); process.exit(ng ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
