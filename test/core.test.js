// node test/core.test.js
process.env.TZ = 'Asia/Seoul';
const N = require('../app/src/main/assets/www/core.js');
let ok = 0, ng = 0;
const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) ok++; else { ng++; console.log('틀림:', m, '\n  나옴', x, '\n  기대', y); } };
const T = (k, h, m) => N.at(k, h, m || 0);
const mk = (start) => { const d = N.fresh(T(start, 9)); d.start = start; d.me = { h: 170, w: 80, stride: 0 }; N.rollWeeks(d, start); return d; };
let id = 0;
const walk = (d, k, km, o) => { o = o || {}; const s = Object.assign({ id: 's' + (++id), key: k, kind: 'out', t0: T(k, 8), t1: T(k, 8, 30), sec: km * 720, steps: Math.round(km * 1420), gps: km * 1000, run: 0, km: km, runKm: 0, by: 'gps', flags: [], photos: o.nophoto ? [] : [{ name: 'p' + id, ok: true, sha: 'x' + id, dh: (id * 2654435761 >>> 0).toString(16).padStart(8, '0').repeat(2) }] }, o); d.sessions.push(s); return s; };
const st = (d, k, now) => N.dayOf(d, k, now).st;

// 날짜
eq(N.keyOf(new Date(2026, 11, 28, 3, 59).getTime()), '2026-12-27', '새벽 4시 전은 어제');
eq(N.keyOf(new Date(2026, 11, 28, 4, 0).getTime()), '2026-12-28', '새벽 4시부터 오늘');
eq(N.weekStart('2026-12-28'), '2026-12-27', '일요일 시작');
eq(N.addDays('2026-12-31', 1), '2027-01-01', '해 넘김');
eq(N.dow('2027-01-02'), 6, '토요일');

// 출석: 1km + 사진
let d = mk('2026-12-28');
eq(N.goalKm(d, '2026-12-28'), 2.0, '처음 목표 2km');
walk(d, '2026-12-28', 2.0); eq(st(d, '2026-12-28', '2026-12-28'), 'att', '2km 출석');
walk(d, '2026-12-29', 1.0); eq(st(d, '2026-12-29', '2026-12-29'), 'floor', '1km는 힘든 날 출석');
walk(d, '2026-12-30', 1.1); eq(st(d, '2026-12-30', '2026-12-30'), 'floor', '두 번째');
walk(d, '2026-12-31', 1.2); eq(st(d, '2026-12-31', '2026-12-31'), 'today', '세 번째는 안 됨');
eq(N.dayOf(d, '2026-12-31', '2026-12-31').need, 1.5, '세 번째 날은 1.5km부터');
walk(d, '2026-12-31', 0.4, { kind: 'brk', ok: true, nophoto: 1 }); eq(st(d, '2026-12-31', '2026-12-31'), 'att', '산책까지 더해 1.6km');
walk(d, '2027-01-01', 2.0, { nophoto: 1 }); eq(st(d, '2027-01-01', '2027-01-01'), 'today', '사진 없으면 아직');
eq(st(d, '2027-01-01', '2027-01-02'), 'wait', '빠진 날은 토요일까지 보충을 기다림');
eq(N.dayOf(d, '2027-01-02', '2027-01-02').can, true, '토요일은 보충할 수 있는 날');
walk(d, '2027-01-02', 1.6); eq([st(d, '2027-01-01', '2027-01-02'), st(d, '2027-01-02', '2027-01-02')], ['filled', 'makeup'], '토요일 보충');
eq(N.streak(d, '2027-01-02'), 5, '연속 5일(채운 날은 세지 않고 끊지도 않음)');

// 휴식권과 결석
d = mk('2026-12-28');
['2026-12-28', '2026-12-29'].forEach(k => walk(d, k, 2));
eq(['2026-12-30', '2026-12-31', '2027-01-01'].map(k => st(d, k, '2027-01-02')), ['miss', 'pass', 'wait'], '토요일 전: 하나는 보충 기다림, 하나는 휴식권, 하나는 결석');
eq(['2026-12-30', '2026-12-31', '2027-01-01'].map(k => st(d, k, '2027-01-04')), ['miss', 'miss', 'pass'], '보충 안 한 주: 휴식권 한 장, 나머지 결석');
walk(d, '2027-01-03', 2); // 다음 주
eq(st(d, '2027-01-04', '2027-01-10'), 'miss', '같은 2주에 두 번째 휴식권은 없음');
eq(N.streak(d, '2027-01-03'), 1, '휴식권 전 결석에서 끊김');

// 외부 일정
d = mk('2026-12-28');
d.sched.push({ id: 'a', type: 'busy', from: '2026-12-29', to: '2026-12-29', why: '행사', at: T('2026-12-28', 20) });
eq(st(d, '2026-12-29', '2026-12-29'), 'today', '미리 적은 일정, 아직 안 움직임');
d.days['2026-12-29'] = { steps: { n: 3200 } }; eq(st(d, '2026-12-29', '2026-12-29'), 'ext', '3천 걸음이면 인정');
d.sched.push({ id: 'b', type: 'busy', from: '2026-12-30', to: '2026-12-30', why: '갑자기', at: T('2026-12-30', 10) });
d.days['2026-12-30'] = { steps: { n: 5000 } }; eq(st(d, '2026-12-30', '2026-12-30'), 'today', '당일 등록은 사진이 있어야');
d.days['2026-12-30'].extPhoto = { ok: true, name: 'z', sha: 'z', dh: '0f0f0f0f0f0f0f0f' }; eq(st(d, '2026-12-30', '2026-12-30'), 'ask', '밤에 다시 묻기');
d.sched[1].confirm = 'yes'; eq(st(d, '2026-12-30', '2026-12-30'), 'ext', '답하면 인정');
d.sched[1].confirm = 'no'; eq(N.dayOf(d, '2026-12-30', '2026-12-31').ext, 'no', '아니라고 하면 인정 안 함');
eq(N.sameDayUsed(d, '2026-12-30'), 1, '당일 등록 횟수');
d.sched.push({ id: 'c', type: 'trip', from: '2027-01-25', to: '2027-01-31', why: '여행', at: T('2026-12-28', 20) });
d.days['2027-01-26'] = { steps: { n: 9000 } };
eq([st(d, '2027-01-25', '2027-02-01'), st(d, '2027-01-26', '2027-02-01')], ['idle', 'trip'], '여행: 안 걸은 날은 쉼, 많이 걸은 날은 출석');

// 주가 바뀔 때 거리 조절
d = mk('2026-12-28'); ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'].forEach(k => walk(d, k, 2));
N.rollWeeks(d, '2027-01-03'); eq([N.goalKm(d, '2027-01-03'), d.weeks['2027-01-03'].why.slice(0, 11)], [2.2, '지난주 거리를 채워서'], '한 단계 올림');
d = mk('2026-12-28'); walk(d, '2026-12-28', 2); N.rollWeeks(d, '2027-01-03'); eq(N.goalKm(d, '2027-01-03'), 1.5, '절반 못 채우면 내림');
d = mk('2026-12-28'); ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'].forEach(k => walk(d, k, 2)); N.rollWeeks(d, '2027-01-03'); eq(N.goalKm(d, '2027-01-03'), 2.0, '80%면 그대로');
d = mk('2026-12-28'); walk(d, '2026-12-28', 2); N.rollWeeks(d, '2027-01-18'); eq(N.goalKm(d, '2027-01-18'), 1.5, '오래 쉬면 내려서 다시');

// 거리 판정
eq(N.judge({ kind: 'out', steps: 2800, dist: 2000, fixes: 300, sec: 1500 }, 0.7), { km: 2, by: 'gps', flags: [], runKm: 0, pace: 750 }, '보통 걷기');
eq(N.judge({ kind: 'out', steps: 300, dist: 5000, fixes: 300, sec: 900, fast: 4000 }, 0.7).flags, ['fast', 'ride'], '차로 이동');
eq(N.judge({ kind: 'out', steps: 300, dist: 5000, fixes: 300, sec: 900, fast: 4000 }, 0.7).km, 0.25, '걸은 만큼만');
eq(N.judge({ kind: 'out', steps: 2000, dist: 0, fixes: 0, sec: 1200 }, 0.7), { km: 1.4, by: 'step', flags: ['nogps'], runKm: 0, pace: 857 }, 'GPS 없음');
eq(N.judge({ kind: 'in', steps: 1430, dist: 0, sec: 900 }, 0.7).km, 1.0, '실내는 걸음으로');
eq(N.judge({ kind: 'out', steps: 2000, dist: 1400, fixes: 99, sec: 1200, mock: true }, 0.7).km, 0, '가짜 위치는 0');

// 남은 거리 나누기
d = mk('2026-12-28');
let p = N.plan(d, '2026-12-28', {}); eq([p.remain, p.short, p.days.map(x => x.km)], [10, 0, [2, 2, 2, 2, 2, 0]], '처음: 그대로');
p = N.plan(d, '2026-12-28', { '2026-12-30': 'in', '2026-12-31': 'in' }); eq(p.days.map(x => x.km), [3, 3, 1, 1, 2, 0], '비 오는 날 몫을 마른 날로');
walk(d, '2026-12-28', 2); p = N.plan(d, '2026-12-31', {}); eq([p.remain, p.short, p.days.map(x => x.km), p.left], [8, 4, [3, 3, 2], 0], '빠진 이틀 몫: 하루 1km까지만 더, 나머지는 토요일');
p = N.plan(d, '2026-12-31', { '2026-12-31': 'in', '2027-01-01': 'in', '2027-01-02': 'in' }); eq([p.days.map(x => x.km), p.left], [[2, 2, 2], 2], '사흘 내내 비: 실내로 채우고 남는 건 넘기지 않음');

// 날씨
const now = new Date(2026, 11, 28, 8).getTime();
const wx = (c, hh, pm) => ({ current: Object.assign({ temperature_2m: 3, apparent_temperature: 0, precipitation: 0, weather_code: 1, wind_speed_10m: 2 }, c), hourly: { time: ['2026-12-28T02:00', '2026-12-28T05:00'], precipitation: [hh || 0, 0], snowfall: [hh || 0, 0], temperature_2m: [-1, -2] }, pm25: pm });
eq(N.stageNow(wx({}), now).st, 'go', '맑음');
eq(N.stageNow(wx({ temperature_2m: 0 }, 1), now), { st: 'care', why: ['길이 얼었을 수 있어요'] }, '눈 온 다음 날 아침');
eq(N.stageNow(wx({ apparent_temperature: -11 }), now).st, 'in', '체감 -11');
eq(N.stageNow(wx({ weather_code: 75 }), now).st, 'in', '큰 눈');
eq(N.stageNow(wx({ weather_code: 61, precipitation: 0.5 }), now).st, 'care', '약한 비');
eq(N.stageNow(wx({}, 0, 80), now).st, 'in', '미세먼지');
const dd = N.stageDays({ daily: { time: ['2026-12-28', '2026-12-29', '2026-12-30'], weather_code: [1, 73, 63], temperature_2m_max: [6, 1, 8], temperature_2m_min: [-1, -4, 3], apparent_temperature_max: [2, -2, 5], precipitation_sum: [0, 6, 30], snowfall_sum: [0, 6, 0], precipitation_probability_max: [0, 90, 95], wind_speed_10m_max: [3, 5, 6], sunrise: ['2026-12-28T07:41', '', ''], sunset: ['', '', ''] } });
eq(Object.keys(dd).map(k => dd[k].st + dd[k].icon + dd[k].why), ['gosun', 'insnow눈 많이', 'inrain비 많이'], '하루 예보');

// 사진
eq(N.ham('ffff000000000000', 'fffe000000000001'), 2, '다른 칸 수');
d = mk('2026-12-28'); walk(d, '2026-12-28', 2, { photos: [{ name: 'a', ok: true, sha: 's1', dh: 'f0f0f0f00f0f0f0f' }] });
eq(N.checkPhoto(d, { name: 'b', sha: 's1', dh: 'f0f0f0f00f0f0f0f', sd: 40 }, { kind: 'out', from: 500 }, '2026-12-29').ok, false, '어제 사진 다시');
eq(N.checkPhoto(d, { name: 'b', sha: 's2', dh: '00ff00ff3c3c5a5a', sd: 40 }, { kind: 'out', from: 120 }, '2026-12-29').bad[0], '출발한 곳에서 120m예요. 200m 넘게 가서 찍어 주세요', '너무 가까움');
eq(N.checkPhoto(d, { name: 'b', sha: 's2', dh: '00ff00ff3c3c5a5a', sd: 40 }, { kind: 'out', from: 320 }, '2026-12-29').ok, true, '통과');

// 다른 운동
eq([N.eqKm('bike', 60, 1), N.eqKm('hike', 120, 1), N.eqKm('stair', 10, 0)], [8.9, 15.8, 1], '환산');
d = mk('2026-12-28'); d.days['2026-12-28'] = { other: [{ act: 'bike', min: 60, eff: 1, eq: 8.9, proof: 'sh' }] };
eq([N.dayOf(d, '2026-12-28', '2026-12-28').o.ex, st(d, '2026-12-28', '2026-12-28')], [5, 'att'], '자전거는 5km까지, 확인되면 출석');
d.days['2026-12-28'].other[0].proof = ''; eq(st(d, '2026-12-28', '2026-12-28'), 'today', '확인 없는 기록은 출석 아님');

// 맨몸운동
let s = { push: 0, ok: {}, ng: {} };
eq([N.strNext(s, 'push', [6, 6, 6], 1), N.strNext(s, 'push', [6, 6, 6], 2), s.push], ['good', 'up', 1], '두 번 여유 있게 채우면 올림');
eq([N.strNext(s, 'push', [8, 7, 5], 0), N.strNext(s, 'push', [8, 6, 5], 0), s.push], ['retry', 'down', 0], '두 번 못 채우면 내림');
eq(N.STR.push[N.pushStart(5)].at + N.STR.push[N.pushStart(5)].n, 'desk6', '바닥 5개면 책상 6개부터');

// 알림
d = mk('2026-12-28');
let al = N.alarms(d, T('2026-12-28', 6), { '2026-12-28': { st: 'go', rise: '2026-12-28T07:51' } });
eq([al[0].id, new Date(al[0].at).toTimeString().slice(0, 5)], ['m2026-12-28', '07:56'], '해 뜨고 5분 뒤');
eq(al.filter(a => a.id.endsWith('2026-12-28')).map(a => a.id.slice(0, 2)), ['m2', 'b1', 'b2', 'e2', 'n2'], '하루 다섯 번');
walk(d, '2026-12-28', 2.0); d.days['2026-12-28'] = { str: { done: true } };
al = N.alarms(d, T('2026-12-28', 10), null); eq(al.filter(a => a.id.endsWith('2026-12-28')).length, 0, '다 끝낸 날은 조용히');
eq(al.some(a => a.id === 'w2026-12-31') && al.some(a => a.id === 'r2027-01-01'), true, '목요일, 금요일 점검');
eq(al.filter(a => a.id.endsWith('2027-01-02')).length, 0, '빠진 날이 없으면 토요일은 조용히');
console.log(N.report(d, '2026-12-27', '2026-12-30'));
console.log('맞음 ' + ok + ', 틀림 ' + ng); process.exit(ng ? 1 : 0);
