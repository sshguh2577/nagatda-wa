// 브라우저에서 화면을 볼 때 쓰는 가짜 폰. 앱에는 들어가지 않는다
(function () {
  const Q = window.__mock || {};
  const store = { data: Q.data ? JSON.stringify(Q.data) : '', snaps: [] };
  const say = (e, a, ms) => setTimeout(() => window.__native && window.__native(e, a == null ? '' : a), ms || 30);
  const st = Object.assign({ loc: true, coarse: true, locOn: true, step: true, stepSensor: true, notif: true, exact: true, battery: false, hc: true, hcOk: true, samsung: true, sdk: 34, maker: 'samsung', code: 1, name: '1.0.1' }, Q.status);
  let walk = null, ev = [], n = 0;
  const pic = (seed, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); let s = seed * 7919 + 13; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; g.fillStyle = 'hsl(' + Math.floor(195 + r() * 30) + ',40%,' + Math.floor(65 + r() * 20) + '%)'; g.fillRect(0, 0, w, h); for (let i = 0; i < 9; i++) { g.fillStyle = 'hsl(' + Math.floor(r() * 360) + ',22%,' + Math.floor(25 + r() * 45) + '%)'; g.fillRect(r() * w, h * (.3 + r() * .5), w * (.1 + r() * .3), h * .7); } g.fillStyle = '#666'; g.fillRect(0, h * .82, w, h * .18); return c.toDataURL('image/jpeg', .8); };
  const seedOf = name => { let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 9973; };
  const T = () => Date.now() + (window.__shift || 0);
  window.__phone = { store, st, ev, get walk() { return walk; }, set walk(v) { walk = v; }, log: [] };
  window.Android = {
    loadData: () => store.data, saveData: s => { store.data = s; return true; }, saveRestorePoint: () => {}, listSnapshots: () => '[]', loadSnapshot: () => '',
    takeEvents: () => { const s = JSON.stringify(ev); ev = []; return s; }, takeLaunchAction: () => Q.launch || '', status: () => JSON.stringify(st),
    request: w => { __phone.log.push('request ' + w); if (w === 'loc') st.loc = true; if (w === 'step') st.step = true; if (w === 'notif') st.notif = true; if (w === 'hc') st.hcOk = true; say('perm', w); },
    startWalk: a => { const o = JSON.parse(a); __phone.arg = o; walk = { on: true, kind: o.kind, t0: T(), sec: 0, steps: 0, dist: 0, run: 0, fast: 0, max: 0, from: -1, fixes: 0, weak: 0, acc: 9, fixAge: -1, mock: false, cut: false, idle: 0, step: true }; return 'ok'; },
    walkState: () => JSON.stringify(walk || { on: false }), resumeWalk: () => { if (walk) walk.lost = false; return 'ok'; },
    stopWalk: () => { const r = Object.assign({}, walk, { on: false, t1: walk.t0 + walk.sec * 1000 }); walk = null; ev.push({ e: 'walk', d: r }); say('events'); }, cancelWalk: () => { walk = null; }, takeLastWalk: () => '',
    takePhoto: () => { const p = Object.assign({ ok: true, name: '20261228-0800' + String(10 + n).slice(-2) + '.jpg', sha: 'sha' + (Q.samePhoto ? 0 : n), dh: Q.samePhoto || (seedOf('d' + n) * 2654435761 >>> 0).toString(16).padStart(8, '0') + (seedOf('e' + n) * 2246822519 >>> 0).toString(16).padStart(8, '0'), sd: 40, exif: 'ok', t: T(), w: 960, h: 1280 }, __phone.photo); n++; ev.push({ e: 'photo', d: p }); say('events'); },
    photo: (name, thumb) => pic(seedOf(name), thumb ? 240 : 960, thumb ? 320 : 1280), deletePhoto: x => __phone.log.push('delete ' + x),
    weather: () => { if (Q.wx) say('weather', JSON.stringify({ ok: true, data: Q.wx })); else say('weather', '{"ok":false}'); }, clock: () => say('clock', JSON.stringify({ server: T(), local: T() })),
    health: a => { const o = JSON.parse(a); __phone.health = o; say('health', JSON.stringify({ ok: true, days: Q.hc || {}, windows: o.windows.map(() => null), sessions: Q.ses || [] })); }, stepDays: () => JSON.stringify(Q.steps || {}), sampleSteps: () => say('steps', JSON.stringify(Q.steps || {})),
    setAlarms: s => { __phone.alarms = JSON.parse(s); }, testNotif: () => __phone.log.push('testNotif'), vibrate: () => {}, keepScreen: () => {}, bars: (a, b, c) => { __phone.bars = [a, b, c]; }, copyText: () => {},
    shareText: t => { __phone.shared = t; say('shared', 'ok'); }, shareFile: () => {}, shareImage: (d, n2, t) => { __phone.sharedImg = d; __phone.shared = t; say('shared', 'ok'); }, exportFile: (t, n2) => { __phone.exported = [t, n2]; say('exported', 'ok'); }, pickFile: () => say('picked', '백업.json'), takePickedText: () => __phone.pick || '',
    updateCheck: () => say('update', JSON.stringify(Q.update || { ok: true, code: 1, now: 1 })), updateGet: () => say('update-done', 'installer'), updateInstall: () => {}
  };
})();
