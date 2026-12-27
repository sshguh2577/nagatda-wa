// 가상 폰에서 앱을 실제로 돌려 본다 (check.yml이 부른다). 결과는 out/ 에 남긴다
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
mkdirSync('out', { recursive: true });
const PKG = 'kr.nagatda.app', log = [], sleep = ms => new Promise(r => setTimeout(r, ms));
const say = (...a) => { const s = a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); console.log(s); log.push(s); writeFileSync('out/smoke.txt', log.join('\n')); };
const adb = (...a) => { const r = spawnSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 26, timeout: 120000 }); return ((r.stdout || '') + (r.stderr || '')).trim(); };
const sh = s => adb('shell', s);
let bad = 0; const is = (c, m, x) => { say((c ? '맞음 ' : '틀림 ') + m, x === undefined ? '' : x); if (!c) bad++; return c; };
const shot = n => { try { writeFileSync('out/' + n + '.png', execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 })); } catch (e) { say('그림 못 찍음', n); } };
let ws = null, seq = 0, wait = new Map();
async function attach() {
  for (let i = 0; i < 40; i++) {
    const pid = sh('pidof ' + PKG).split(/\s+/)[0];
    if (/^\d+$/.test(pid)) {
      adb('forward', 'tcp:9333', 'localabstract:webview_devtools_remote_' + pid);
      try {
        const l = await (await fetch('http://127.0.0.1:9333/json')).json(), t = l.find(x => /index\.html/.test(x.url));
        if (t) {
          ws = new WebSocket(t.webSocketDebuggerUrl); wait = new Map();
          await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
          ws.onmessage = m => { const o = JSON.parse(m.data); if (o.id && wait.has(o.id)) { wait.get(o.id)(o); wait.delete(o.id); } };
          for (let j = 0; j < 40; j++) { if (await js('!!window.__app')) return true; await sleep(500); }
        }
      } catch (e) { /* 아직 안 떴다 */ }
    }
    await sleep(1000);
  }
  say('화면에 못 붙음'); return false;
}
const cdp = (method, params, ms = 60000) => new Promise((ok, no) => { const id = ++seq; wait.set(id, ok); ws.send(JSON.stringify({ id, method, params })); setTimeout(() => { if (wait.has(id)) { wait.delete(id); no(new Error('cdp ' + method + ' ' + JSON.stringify(params).slice(0, 160))); } }, ms); });
async function js(e, ms) { const r = await cdp('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }, ms); if (r.result && r.result.exceptionDetails) say('JS 오류', r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description); return r.result && r.result.result ? r.result.result.value : undefined; }
const why = () => sh('dumpsys activity exit-info ' + PKG).split('\n').filter(l => /reason=|description=|timestamp=/.test(l)).slice(0, 9).map(l => l.trim()).join(' | ');
// 앱이 살아 있는지 보고, 아니면 까닭을 적고 다시 켠다
async function alive(m) { if (ws && ws.readyState === 1 && await js('1', 4000).catch(() => 0)) return true; say('다시 켬', m, 'pid ' + sh('pidof ' + PKG), why()); sh('am start -W -n ' + PKG + '/.MainActivity'); return attach(); }
const tap = s => js('(()=>{const e=document.querySelector(' + JSON.stringify(s) + ');if(!e)return false;e.click();return true})()');
const until = async (e, n = 20) => { for (let i = 0; i < n; i++) { const v = await js(e); if (v) return v; await sleep(1000); } return false; };
const db = () => js('JSON.stringify(__app.db)').then(s => JSON.parse(s));
const live = () => js('Android.walkState()').then(s => JSON.parse(s));
// 목포 어딘가에서 북동쪽으로 초마다 v미터씩
const M = 111320, LAT0 = 34.8100, LON0 = 126.3900; let gone = 0;
const fix = () => { const k = gone / Math.SQRT2; adb('emu', 'geo', 'fix', (LON0 + k / (M * Math.cos(LAT0 * Math.PI / 180))).toFixed(7), (LAT0 + k / M).toFixed(7)); };
const seed = (what, v) => sh('am broadcast -n ' + PKG + '/.DebugSeed --es what ' + what + ' --ef v ' + v);
async function move(sec, v) { for (let i = 0; i < sec; i++) { const t = Date.now(); gone += v; fix(); await sleep(Math.max(0, 1000 - (Date.now() - t))); } }
async function main() {
  await sleep(15000); sh('cmd alarm set-timezone Asia/Seoul'); adb('root'); await sleep(5000); adb('wait-for-device'); sh('setprop persist.sys.timezone Asia/Seoul'); sh('settings put global window_animation_scale 0');
  say('폰', sh('getprop ro.build.version.release'), sh('date'), sh('getprop persist.sys.locale'));
  const apk = 'app/build/outputs/apk/debug/app-debug.apk'; let r0 = '';
  for (let i = 0; i < 20; i++) { if (sh('getprop sys.boot_completed') === '1' && /package:/.test(sh('pm path android'))) { r0 = adb('install', '-r', apk); if (/Success/.test(r0)) break; } await sleep(5000); }
  if (!is(/Success/.test(r0), '설치', r0)) return;
  await sleep(8000); sh('logcat -c'); say('켜기', sh('am start -W -n ' + PKG + '/.MainActivity'));
  if (!await attach()) { is(false, '앱이 뜸'); shot('00-fail'); say('pid', sh('pidof ' + PKG), sh('cat /proc/net/unix | grep devtools'), sh('dumpsys activity activities | grep -m3 -i resumed')); writeFileSync('out/full.txt', sh('logcat -d -t 1500')); return; }
  await sleep(1500); shot('01-first'); is(await js('!!document.querySelector(".onb")'), '처음 화면'); is(await js('document.fonts.load("800 30px Overpass").then(f=>f.length>0)'), '숫자 글꼴');
  say('상태', JSON.parse(await js('Android.status()')));
  await tap('[data-act=ob-next]'); await tap('[data-act=ob-h][data-v="0"]'); await tap('[data-act=ob-next]'); await tap('[data-act=ob-next]'); await tap('.li[data-w=loc]'); await sleep(2500); shot('02-perm-loc'); sh('input keyevent 4'); await sleep(800);
  for (const p of ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'ACTIVITY_RECOGNITION', 'POST_NOTIFICATIONS']) { const r = sh('pm grant ' + PKG + ' android.permission.' + p); if (r) say(p, r); }
  await sleep(800); if (!ws || ws.readyState !== 1) await attach();
  // 권한을 adb로 주면 앱이 다시 시작될 수 있다
  if (!await js('!!document.querySelector(".onb .li[data-w=loc]")').catch(() => false)) { sh('am start -W -n ' + PKG + '/.MainActivity'); await attach(); for (const s of ['[data-act=ob-next]', '[data-act=ob-h][data-v="0"]', '[data-act=ob-next]', '[data-act=ob-next]']) await tap(s); }
  await tap('[data-act=ob-next]'); await sleep(500); await tap('.btn[data-w=hc]'); await sleep(4000); shot('03-perm-health'); say('헬스 권한 화면', sh('dumpsys activity activities | grep -m3 -i ResumedActivity')); sh('input keyevent 4'); await sleep(1200);
  for (const p of ['READ_STEPS', 'READ_EXERCISE', 'WRITE_STEPS', 'WRITE_EXERCISE']) { const r = sh('pm grant ' + PKG + ' android.permission.health.' + p); if (r) say(p, r.slice(0, 200)); }
  await sleep(1000); sh('am start -W -n ' + PKG + '/.MainActivity'); await sleep(1000); if (!ws || ws.readyState !== 1 || !await js('1').catch(() => 0)) await attach();
  if (await js('!__app.db.meta.on')) { for (let i = 0; i < 6 && await js('!__app.db.meta.on'); i++) { await tap('[data-act=ob-h][data-v="0"]'); await tap('[data-act=ob-next]'); await sleep(300); } }
  is(await js('__app.db.meta.on===true'), '처음 설정 끝'); say('상태', JSON.parse(await js('Android.status()')));
  is(await until('!!__app.db.meta.wx', 30), '날씨 받음'); say('날씨', await js('JSON.stringify([__app.db.meta.wx&&__app.db.meta.wx.data.current, __app.db.meta.wx&&__app.db.meta.wx.data.pm25, NCore.stageNow(__app.db.meta.wx.data,Date.now()), Object.values(NCore.stageDays(__app.db.meta.wx.data)).map(d=>d.icon+d.st+d.lo+"~"+d.hi)])'));
  await sleep(1500); shot('04-home');
  // 헬스 커넥트: 새벽 4시로 하루를 나누는지
  say('넣기', sh('am broadcast -n ' + PKG + '/.DebugSeed')); await sleep(4000); say(sh('logcat -d -s NagatdaSeed')); await sleep(20000); await alive('헬스 읽기 앞');
  const y = new Date(Date.now() + 9 * 3600e3 - 86400e3).toISOString().slice(0, 10), yy = new Date(Date.now() + 9 * 3600e3 - 2 * 86400e3).toISOString().slice(0, 10);
  let h = '', hs = Date.now(); for (let i = 0; i < 3 && !/"ok":true/.test(h || ''); i++) { if (i) { await sleep(5000); await alive('헬스 다시'); } h = await js('new Promise(r=>{setTimeout(()=>r(""),45000);const o=window.__native;window.__native=(e,a)=>{if(e==="health"){window.__native=o;r(a)}else o(e,a)};Android.health(JSON.stringify({from:"' + yy + '",pkg:"kr.nagatda.app",windows:[[new Date("' + y + 'T08:50:00").getTime(),new Date("' + y + 'T09:30:00").getTime()],[new Date("' + yy + 'T10:00:00").getTime(),new Date("' + yy + 'T10:30:00").getTime()]]}))})').catch(e => String(e)); say('헬스 결과', h, Date.now() - hs + 'ms'); }
  { const o = JSON.parse(h || '{}'); is(o.ok, '헬스 커넥트 읽기'); is(o.days && o.days[y] && o.days[y].all === 4200, '어제 걸음 4200', o.days && o.days[y]); is(o.days && o.days[yy] && o.days[yy].all === 5000, '하루짜리 기록 하나도 통째로 5000', o.days && o.days[yy]); say('오늘 하루짜리 기록', o.days); is(o.windows && o.windows[0] === 3000 && o.windows[1] === null, '걷는 시간대 걸음: 나뉜 기록만 씀', o.windows); is((o.sessions || []).some(s => s.type === 'bike' && s.t1 - s.t0 === 2700000), '자전거 기록 읽기'); }
  // 낮 10시로 바꾼다: 하루 경계, 알림, 시계가 다른 것을 함께 본다
  sh('input keyevent 3'); sh('settings put global auto_time 0'); say('시각 바꾸기', sh('date 122810002026.00')); await sleep(1500); sh('am start -W -n ' + PKG + '/.MainActivity'); await sleep(2500); is(await js('__app.nk') === '2026-12-28', '날이 바뀜', await js('__app.nk'));
  // 걷기
  fix(); await sleep(2000); await js('__app.start("out",{sure:1})'); await sleep(1500); if (!await js('!document.querySelector("#walk").hidden')) { say('창', await js('document.querySelector("#sheet").textContent')); await tap('#sheet [data-act=start-nostep]'); await sleep(1500); }
  is(await js('!document.querySelector("#walk").hidden'), '걷는 화면'); is((await live()).on, '재는 중', await live()); seed('walk', 1000); await move(8, 0); const g0 = gone; await move(70, 3.2); seed('walk', 1000 + Math.round((gone - g0) * 1.42)); await move(4, 0); let w = await live(); say('70초 뒤', w, '실제', gone - g0);
  is(Math.abs(w.dist - (gone - g0)) < (gone - g0) * 0.12 + 8, '거리 오차 12% 안', [w.dist, gone - g0]); is(w.from > 190, '출발지에서 떨어진 거리', w.from); is(w.steps === Math.round((gone - g0) * 1.42), '걸음 센서 값으로 센 걸음', w.steps); say('판정', await js('JSON.stringify(NCore.judge(JSON.parse(Android.walkState()),0.7))')); await sleep(1200); shot('05-walk');
  // 가만히 있기: 거리가 늘지 않아야 한다
  const still = w.dist; await move(20, 0); w = await live(); is(w.dist - still < 12, '서 있으면 안 늘어남', w.dist - still);
  // 다른 앱으로 나가도 계속 재는지
  sh('input keyevent 3'); await sleep(1000); const g1 = gone, d1 = (await live()).dist; await move(40, 3.2); seed('walk', 1000 + Math.round((gone - g0) * 1.42)); await move(3, 0); w = await live(); is(Math.abs(w.dist - d1 - (gone - g1)) < 25, '화면 밖에서도 잼', [w.dist - d1, gone - g1]);
  say('알림', sh("dumpsys notification --noredact | grep -A3 -i 'pkg=" + PKG + "' | head -20")); sh('cmd statusbar expand-notifications'); await sleep(1500); shot('06-notif'); sh('cmd statusbar collapse');
  say('서비스', sh('dumpsys activity services ' + PKG + ' | grep -i -E "foreground|types" | head -5'));
  sh('am start -W -n ' + PKG + '/.MainActivity'); await sleep(1500);
  // 빠른 구간(차): 거리에 안 들어가야 한다
  { const a = (await live()).dist; await move(12, 14); await move(2, 0); w = await live(); is(w.dist - a < 70 && w.fast > 80, '차 구간은 뺌(출발과 멈춤 구간만 조금 들어감)', [w.dist - a, w.fast]); }
  // 사진
  await js('document.querySelector("[data-act=shoot]").click()'); await sleep(6000); shot('07-camera'); say('카메라', sh('dumpsys activity activities | grep -m2 -i ResumedActivity'));
  const press = async re => { sh('uiautomator dump /sdcard/u.xml'); const x = sh('cat /sdcard/u.xml'), m = [...x.matchAll(/<node [^>]*>/g)].map(q => q[0]).find(n => re.test(n)); if (!m) return false; const b = m.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number); sh('input tap ' + (b[0] + b[2] >> 1) + ' ' + (b[1] + b[3] >> 1)); return true; };
  for (let i = 0; i < 4; i++) { if (await press(/text="(NEXT|Next|다음|허용|ALLOW|While using the app|앱 사용 중에만 허용|Got it|확인|OK)"/)) { await sleep(1500); } else break; }
  if (!await press(/(shutter_button|content-desc="(Shutter|셔터|Take photo|사진 찍기))/)) sh('input keyevent 27'); await sleep(5000); shot('08-camera-shot'); if (!await press(/(done_button|content-desc="(Done|완료|확인))/)) sh('input keyevent 66'); await sleep(5000);
  say('사진 뒤', sh('dumpsys activity activities | grep -m1 -i ResumedActivity')); if (!/nagatda/.test(sh('dumpsys activity activities | grep -m1 -i ResumedActivity'))) { sh('input keyevent 4'); await sleep(1500); }
  if (!await js('1').catch(() => 0)) await attach(); shot('09-photo'); { const d = await db(); say('사진', d.cur && d.cur.photos, await js('document.querySelector("#sheet").textContent')); is(d.cur && d.cur.photos.length === 1 && /^[0-9a-f]{16}$/.test(d.cur.photos[0].dh), '사진 받아서 지문 만듦'); seed('exif', 0); await sleep(800); const x = sh('logcat -d -s NagatdaSeed | grep exif | tail -1'); is(/exif ok ok odd off ok/.test(x), '사진 시각 판정', x); } await tap('#sheet [data-act=shut]');
  // 화면을 그리는 쪽만 죽었을 때: 앱과 걷기 재기는 그대로, 화면만 다시
  { const p0 = sh('pidof ' + PKG), r = sh('ps -A -o PID,NAME | grep webview.*sandboxed'); say('화면 프로세스', r); sh('kill -9 ' + r.trim().split(/\s+/)[0]); await sleep(5000); const p1 = sh('pidof ' + PKG); is(p0 === p1, '화면이 죽어도 앱은 그대로', [p0, p1]); await attach(); await sleep(2500); is((await live()).on && await js('!document.querySelector("#walk").hidden'), '화면이 죽어도 걷기가 이어짐'); const d = await db(); is(d.cur && d.cur.photos.length === 1, '찍은 사진도 그대로'); }
  // 앱이 죽었을 때 이어 재기
  const before = await live(); await sleep(11000); say('죽이기', sh('kill -9 $(pidof ' + PKG + ')')); await sleep(6000); say('다시', sh('pidof ' + PKG)); sh('am start -W -n ' + PKG + '/.MainActivity'); await attach(); await sleep(3000); w = await live(); is(w.on && !w.lost && w.dist >= before.dist - 30, '죽어도 이어짐', w); { const g = gone; await move(20, 3); w = await live(); say('이어서', w.dist, gone - g); const v = 1000 + Math.round((gone - g0) * 1.42); seed('walk', v); await sleep(500); is((await live()).steps === v - 1000, '죽어 있던 동안의 걸음도 되찾음', [(await live()).steps, v - 1000]); } shot('10-resumed');
  await tap('[data-act=end]'); await sleep(700); shot('11-end'); await tap('[data-act=end-now]'); await sleep(4000); shot('12-done'); { const d = await db(), s = d.sessions[0]; say('기록', s); is(!!s && !d.cur && s.flags.includes('cut') && s.photos.length === 1, '기록 저장'); is(s && s.flags.includes('clock'), '폰 시계가 다르면 적어 둠', s && s.flags); say('사진 파일', sh('run-as ' + PKG + ' ls -l files/photos')); is(!(await live()).on, '재기 끝'); is(!/lat0/.test(sh('run-as ' + PKG + ' cat files/walk.json files/walk-last.json')), '좌표 안 남음'); }
  is(!/WalkService/.test(sh('dumpsys activity services ' + PKG + ' | grep ServiceRecord')), '서비스 꺼짐');
  // 하루 걸음
  seed('day', 5000); seed('day', 5600); await sleep(600); { const o = JSON.parse(await js('Android.stepDays()')); is(Object.values(o).some(x => x.n === 600 && x.c === 600), '하루 걸음 세기', o); }
  // 실내 걷기: 걸음만으로
  await tap('#sheet [data-act=shut]'); await js('__app.start("in",{why:"시험"})'); await sleep(1500); seed('walk', 7000); seed('walk', 7500); await sleep(1500); w = await live(); is(w.on && w.kind === 'in' && w.steps === 500, '실내 걷기', w); shot('12b-indoor'); say('실내 서비스', sh('dumpsys activity services ' + PKG + ' | grep -i "types="')); await tap('[data-act=end]'); await sleep(500); await tap('[data-act=end-now]'); await sleep(3500); { const d = await db(), s = d.sessions[1]; is(s && s.kind === 'in' && Math.abs(s.km - 0.35) < 0.02, '실내 기록', s); }
  // 알림: 앱이 스스로 거는 것으로. 낮 산책 시각을 2분 뒤로 바꾼다
  await tap('#sheet [data-act=shut]'); await js('(()=>{const t=new Date(Date.now()+125000);Object.assign(__app.db.set.n.b1,{on:true,h:t.getHours(),m:t.getMinutes()});__app.save()})()'); await sleep(1500); say('알람', sh('dumpsys alarm | grep -A3 "nagatda" | grep -E "tag|origWhen" | head -6')); sh('input keyevent 3'); let nt = ''; for (let i = 0; i < 14; i++) { await sleep(10000); nt = sh("dumpsys notification --noredact | grep -E 'android.title|android.text' | head -20"); if (/5분만 걷고/.test(nt)) break; } is(/5분만 걷고 올까요/.test(nt), '정한 시각에 알림', nt.slice(0, 200)); sh('cmd statusbar expand-notifications'); await sleep(1200); shot('12c-alarm'); sh('cmd statusbar collapse');
  sh('am start -W -n ' + PKG + '/.MainActivity --es open brk'); await sleep(3000); is(await js('__app.live && __app.live.on && __app.live.kind==="brk"'), '알림을 누르면 5분 산책'); shot('12d-brk'); await tap('[data-act=end]'); await sleep(500); await tap('[data-act=end-now]'); await sleep(3000);
  sh('am start -W -n ' + PKG + '/.MainActivity'); await sleep(1500);
  // 화면 넘겨 보기
  await tap('#sheet [data-act=shut]'); for (const [t, n] of [['cal', '13-cal'], ['log', '14-log'], ['set', '15-set']]) { await tap('[data-tab=' + t + ']'); await sleep(900); shot(n); }
  await tap('[data-tab=log]'); await tap('[data-act=report]'); await until('!!document.querySelector("#sheet img")', 15); shot('16-report'); await tap('[data-act=rep-img]'); await sleep(3500); shot('17-share'); say('보내기', sh('dumpsys activity activities | grep -m1 -i ResumedActivity')); sh('input keyevent 4'); await sleep(1000);
  say('인터넷 시각', await js('new Promise(r=>{const o=window.__native;window.__native=(e,a)=>{if(e==="clock"){window.__native=o;r(a)}else o(e,a)};Android.clock()})'));
  say('새 버전', await js('new Promise(r=>{const o=window.__native;window.__native=(e,a)=>{if(e==="update"){window.__native=o;r(a)}else o(e,a)};Android.updateCheck()})'));
  // 새 버전 받기: 시험판은 버전 1이라 dist에 있는 것이 더 새것이다
  sh('appops set ' + PKG + ' REQUEST_INSTALL_PACKAGES allow'); const ud = await js('new Promise(r=>{const o=window.__native;window.__native=(e,a)=>{if(e==="update-done"){window.__native=o;r(a)}else o(e,a)};Android.updateGet();setTimeout(()=>r("늦음"),18000)})'); is(ud === 'installer', '새 버전 받아서 설치 화면 열기', ud); await sleep(3500); shot('18-update'); say('설치 화면', sh('dumpsys activity activities | grep -m1 -i ResumedActivity')); sh('input keyevent 4'); await sleep(1500); sh('am start -W -n ' + PKG + '/.MainActivity'); await sleep(1000);
  // 뒤로 가기
  await tap('#sheet [data-act=shut]'); sh('input keyevent 4'); await sleep(800); is(await js('document.querySelector(".tabs [aria-current]").dataset.tab') === 'home', '뒤로 가면 오늘 화면');
}
async function release() { // 서명한 설치 파일이 있으면 깔아서 켜 본다
  if (!existsSync('out-release.apk')) { say('서명한 파일 없음'); return; }
  if (process.env.QUICK) { await sleep(20000); adb('root'); await sleep(4000); adb('wait-for-device'); }
  sh('settings put global hide_error_dialogs 1'); // 가상 폰의 다른 앱이 느려서 뜨는 창이 화면을 가리지 않게
  adb('uninstall', PKG); let r = ''; for (let i = 0; i < 20; i++) { if (sh('getprop sys.boot_completed') === '1' && /package:/.test(sh('pm path android'))) { r = adb('install', 'out-release.apk'); if (/Success/.test(r)) break; } await sleep(5000); } is(/Success/.test(r), '서명한 파일 설치', r); await sleep(5000); sh('am start -W -n ' + PKG + '/.MainActivity'); await sleep(6000); is(/^\d+$/.test(sh('pidof ' + PKG)), '서명한 앱이 뜸'); shot('20-release'); const press = re => { sh('uiautomator dump /sdcard/u.xml'); const m = [...sh('cat /sdcard/u.xml').matchAll(/<node [^>]*>/g)].map(q => q[0]).find(n => re.test(n)); if (!m) return false; const b = m.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number); sh('input tap ' + (b[0] + b[2] >> 1) + ' ' + (b[1] + b[3] >> 1)); return true; };
  // 가상 폰의 홈 화면 앱이 멈췄다는 창이 가리고 있으면 먼저 닫는다
  for (let i = 0; i < 5; i++) { if (!press(/text="Close app"/)) break; say('가상 폰의 다른 앱 창을 닫음', ''); await sleep(2500); }
  if (!/nagatda/.test(sh('dumpsys activity activities | grep -m1 -i ResumedActivity'))) { sh('am start -W -n ' + PKG + '/.MainActivity'); await sleep(4000); }
  for (let i = 0; i < 4; i++) { if (press(/text="다음"/)) break; await sleep(3000); } await sleep(1500); sh('uiautomator dump /sdcard/u.xml'); is(/몸에 맞게 시작할게요/.test(sh('cat /sdcard/u.xml')), '서명한 앱에서 다음 화면으로 넘어감'); shot('21-release-next'); say(sh('dumpsys package ' + PKG + ' | grep -E "versionCode|versionName|DEBUGGABLE" | head -5'));
}
if (!process.env.QUICK) try { await main(); } catch (e) { bad++; say('멈춤', String(e && e.stack || e)); shot('99-stop'); }
say('앱이 꺼진 까닭들', why());
writeFileSync('out/logcat.txt', sh('logcat -d -t 20000').split('\n').filter(l => /nagatda|AndroidRuntime|FATAL|chromium|ForegroundService|HealthConnect/i.test(l)).join('\n').slice(-400000));
is(!/FATAL EXCEPTION[\s\S]{0,400}nagatda/.test(sh('logcat -d -b crash')), '앱 충돌 없음'); writeFileSync('out/crash.txt', sh('logcat -d -b crash'));
try { await release(); } catch (e) { bad++; say('멈춤2', String(e)); }
say('틀림 ' + bad); say(readdirSync('out').join(' ')); process.exit(bad ? 1 : 0);
