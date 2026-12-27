// 그림(하늘, 유달산, 다리, 공, 표지, 도장). 전부 직접 그린 SVG다
(function () {
  'use strict';
  const SKY = {
    day: { sun: '#BCDDF3', cloud: '#CFDCE4', rain: '#A9B8C3', snow: '#D5E1E9' },
    dawn: { sun: '#F6D8BE', cloud: '#DDD3CF', rain: '#A9AFBC', snow: '#DAD9E0' },
    dusk: { sun: '#F2BE98', cloud: '#CDBBBB', rain: '#989FAF', snow: '#CFCBD6' },
    night: { sun: '#1D2B47', cloud: '#26324A', rain: '#222C3E', snow: '#2B3850' }
  };
  const HILL = { day: '#7E9C93', dawn: '#8E8F92', dusk: '#7D7480', night: '#14203A' };
  const SEA = { day: '#93B6C7', dawn: '#C9B7B4', dusk: '#B99391', night: '#1A2742' };
  function skyColor(sky, tod) { return SKY[tod][sky === 'fog' ? 'cloud' : sky] || SKY.day.sun; }

  function drops(sky, tod) {
    if (sky !== 'rain' && sky !== 'snow') return '';
    let s = '', seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 26; i++) {
      const x = Math.round(rnd() * 412), y = Math.round(rnd() * 230), d = (rnd() * 3).toFixed(1);
      s += sky === 'snow'
        ? '<circle class="fl" style="animation-delay:-' + d + 's" cx="' + x + '" cy="' + y + '" r="' + (1.6 + rnd() * 2).toFixed(1) + '" fill="#fff"/>'
        : '<path class="rn" style="animation-delay:-' + (d / 3).toFixed(2) + 's" d="M' + x + ',' + y + 'l-4,13" stroke="' + (tod === 'night' ? '#7E93B5' : '#fff') + '" stroke-width="1.8" stroke-linecap="round"/>';
    }
    return '<g>' + s + '</g>';
  }

  // 뒤 풍경. white = 땅에 눈이 있음
  function scene(sky, tod, white) {
    const night = tod === 'night', ground = white ? (night ? '#8E9DB5' : '#F4F7F8') : (night ? '#2C3A3A' : '#A9B99B');
    let s = '<svg class="scene" viewBox="0 0 412 330" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><rect width="412" height="330" fill="' + skyColor(sky, tod) + '"/>';
    if (night) s += '<circle cx="64" cy="66" r="15" fill="#F3E7C2"/><circle cx="71" cy="61" r="14" fill="' + skyColor(sky, tod) + '"/><g fill="#fff" opacity=".7"><circle cx="128" cy="40" r="1.4"/><circle cx="30" cy="112" r="1.2"/><circle cx="96" cy="96" r="1.2"/><circle cx="390" cy="22" r="1.4"/></g>';
    else if (sky === 'sun') s += '<circle cx="60" cy="' + (tod === 'day' ? 72 : 150) + '" r="17" fill="' + (tod === 'day' ? '#FFE08A' : '#F58A4B') + '"/>';
    if (sky !== 'sun') s += '<g fill="' + (night ? '#3A4862' : '#fff') + '" opacity=".85"><path d="M18,92h70a13,13 0 0 0 0-26 20,20 0 0 0-38-6 16,16 0 0 0-27,8 12,12 0 0 0-5,24z"/><path d="M330,40h60a11,11 0 0 0 0-22 17,17 0 0 0-32-5 13,13 0 0 0-23,7 10,10 0 0 0-5,20z"/></g>';
    // 유달산
    s += '<path d="M0,214 L0,186 L22,172 L40,178 L58,150 L70,156 L86,128 L97,138 L108,122 L122,146 L136,142 L156,172 L190,184 L230,196 L260,214Z" fill="' + HILL[tod] + '"/>';
    if (white) s += '<path d="M58,150 L70,156 L86,128 L97,138 L108,122 L122,146 L113,143 L106,150 L97,147 L88,154 L79,153 L70,163Z" fill="#fff" opacity="' + (night ? .35 : .9) + '"/>';
    // 바다와 다리
    s += '<rect y="206" width="412" height="30" fill="' + SEA[tod] + '"/>';
    s += '<g stroke="' + (night ? '#5B6E92' : '#5F7884') + '" fill="none" stroke-width="2"><path d="M170,212H412" stroke-width="3"/><path d="M262,216L268,150L274,216M354,216L360,150L366,216" stroke-width="3"/><path d="M268,156L214,211M268,164L230,211M268,172L246,211M268,156L322,211M268,164L306,211M268,172L290,211M360,156L306,211M360,164L322,211M360,172L338,211M360,156L412,209M360,164L398,211M360,172L382,211" stroke-width="1.1"/></g>';
    s += '<path d="M0,226 Q110,214 220,226 T412,224 V330 H0Z" fill="' + ground + '"/>';
    s += '<path d="M0,268H412V330H0Z" fill="' + (night ? '#262C33' : '#3B4247') + '"/><path d="M0,268H412" stroke="' + (night ? '#7F8A95' : '#fff') + '" stroke-width="3" opacity=".85"/>';
    return s + drops(sky, tod) + '</svg>';
  }

  // 걷는 화면에서 멀리 보이는 것. 실내면 창문이 있는 벽
  function far(sky, tod, white, indoor) {
    if (indoor) return '<svg class="far" viewBox="0 0 412 190" aria-hidden="true"><rect x="146" y="22" width="120" height="104" rx="4" fill="' + skyColor(sky, tod) + '" stroke="#97A3A9" stroke-width="7"/><path d="M206,22V126M146,74H266" stroke="#97A3A9" stroke-width="5"/><path d="M0,176H412" stroke="#97A3A9" stroke-width="7" opacity=".6"/></svg>';
    const n = tod === 'night';
    return '<svg class="far" viewBox="0 0 412 104" aria-hidden="true"><path d="M0,96 L0,70 L26,52 L44,60 L66,26 L80,34 L98,2 L110,14 L122,4 L138,26 L154,22 L176,56 L214,70 L262,84 L300,96Z" fill="' + HILL[tod] + '"/>' + (white ? '<path d="M66,26 L80,34 L98,2 L110,14 L122,4 L138,26 L128,22 L120,30 L110,26 L100,34 L90,32 L78,44Z" fill="#fff" opacity="' + (n ? .35 : .9) + '"/>' : '') +
      '<rect y="86" width="412" height="20" fill="' + SEA[tod] + '"/><g stroke="' + (n ? '#5B6E92' : '#5F7884') + '" fill="none" stroke-width="2.400"><path d="M250,90H412" stroke-width="3"/><path d="M302,92L308,34L314,92M372,92L378,34L384,92" stroke-width="3"/><path d="M308,40L262,89M308,47L276,89M308,54L290,89M308,40L354,89M308,47L340,89M308,54L326,89M378,40L332,89M378,47L346,89M378,54L360,89M378,40L412,78M378,47L408,89M378,54L394,89" stroke-width="1"/></g></svg>';
  }

  // 공: 모자, 목도리, 장화. mood = stand walk done sleep, extra = umbrella
  function ball(mood, extra) {
    const eye = mood === 'sleep' ? '<path d="M41,58q5,4 10,0M65,58q5,4 10,0" fill="none" stroke="#2A2118" stroke-width="2.6" stroke-linecap="round"/>'
      : mood === 'done' ? '<path d="M41,59q5-6 10,0M65,59q5-6 10,0" fill="none" stroke="#2A2118" stroke-width="2.8" stroke-linecap="round"/>'
      : '<circle cx="47" cy="57" r="3.4" fill="#2A2118"/><circle cx="70" cy="57" r="3.4" fill="#2A2118"/>';
    const arm = mood === 'done' ? '<path d="M24,64q-14-8-16-22M92,64q14-8 16-22" stroke="#E9A93A" stroke-width="7" stroke-linecap="round" fill="none"/><circle cx="8" cy="40" r="6.5" fill="#CF2E26"/><circle cx="108" cy="40" r="6.5" fill="#CF2E26"/>'
      : '<path class="arm1" d="M25,70q-11,4-13,14" stroke="#E9A93A" stroke-width="7" stroke-linecap="round" fill="none"/><path class="arm2" d="M91,70q11,4 13,14" stroke="#E9A93A" stroke-width="7" stroke-linecap="round" fill="none"/><circle class="arm1" cx="12" cy="86" r="6.5" fill="#CF2E26"/><circle class="arm2" cx="104" cy="86" r="6.5" fill="#CF2E26"/>';
    const umb = extra === 'umbrella' ? '<path d="M104,88V22" stroke="#59646A" stroke-width="3"/><path d="M58,26a46,34 0 0 1 92,0q-8-6-15,0q-8-6-16,0q-7-6-15,0q-8-6-16,0q-7-6-15,0q-7-6-15,0z" fill="#1D5FAF"/>' : '';
    return '<svg class="ball ' + mood + '" viewBox="0 0 ' + (umb ? 152 : 116) + ' 132" aria-hidden="true">' + umb +
      '<g class="leg1"><path d="M46,98v18" stroke="#E9A93A" stroke-width="8"/><path d="M41,112h11v9h-19q0-7 8-9z" fill="#3B4247"/></g><g class="leg2"><path d="M70,98v18" stroke="#E9A93A" stroke-width="8"/><path d="M65,112h11q8,2 8,9h-19z" fill="#3B4247"/></g>' +
      arm + '<circle cx="58" cy="66" r="38" fill="#FFC94D"/><ellipse cx="38" cy="68" rx="5.5" ry="3.6" fill="#F49A4E" opacity=".75"/><ellipse cx="79" cy="68" rx="5.5" ry="3.6" fill="#F49A4E" opacity=".75"/>' + eye +
      (mood === 'done' ? '<path d="M53,65q5.500,7 11,0z" fill="#2A2118"/>' : '<path d="M55,66q3.500,3 7,0" fill="none" stroke="#2A2118" stroke-width="2.4" stroke-linecap="round"/>') +
      '<path d="M22,78q36,20 72,0l2,9q-38,20-76,0z" fill="#CF2E26"/><path class="tail" d="M34,87l-7,24 11,3 7-23z" fill="#B3231C"/>' +
      '<path d="M22,48q4-32 36-32t36,32q-36-11-72,0z" fill="#0B7A4B"/><path d="M19,50q39-14 78,0l-1.500-9q-37-12-75,0z" fill="#fff"/><circle cx="58" cy="13" r="8" fill="#fff"/>' + (mood === 'sleep' ? '<text x="98" y="34" font-size="17" font-weight="800" fill="#59646A">z</text><text x="108" y="20" font-size="12" font-weight="800" fill="#59646A">z</text>' : '') + '</svg>';
  }

  const S = (d, w) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 2) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const ICON = {
    up: '<svg viewBox="0 0 24 28" aria-hidden="true"><path d="M12,1L21.500,12.500H15V27H9V12.500H2.500Z" fill="currentColor"/></svg>',
    check: S('<path d="M5 12.500l4.500 4.500L19 7.500"/>', 3),
    close: S('<path d="M6 6l12 12M18 6L6 18"/>'),
    back: S('<path d="M15 5l-7 7 7 7"/>'),
    next: S('<path d="M9 5l7 7-7 7"/>'),
    cam: S('<path d="M4 8h3.500l1.500-2.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.500"/>'),
    plus: S('<path d="M12 5v14M5 12h14"/>', 2.4),
    minus: S('<path d="M5 12h14"/>', 2.4),
    care: '<svg viewBox="0 0 28 26" aria-hidden="true"><path d="M14 2L26.500 24H1.500Z" fill="#F7B500" stroke="#CF2E26" stroke-width="3" stroke-linejoin="round"/><path d="M14 10v6.500" stroke="#1B2023" stroke-width="2.600" stroke-linecap="round"/><circle cx="14" cy="20" r="1.500" fill="#1B2023"/></svg>',
    stop: '<svg viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="10.500" fill="#fff" stroke="#CF2E26" stroke-width="3.600"/><path d="M6 6l14 14" stroke="#CF2E26" stroke-width="3.400"/></svg>',
    sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5" fill="#F0A400"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300l1.800 1.800M16.900 16.900l1.800 1.800M5.300 18.700l1.800-1.800M16.900 7.100l1.800-1.800" stroke="#F0A400" stroke-width="2" stroke-linecap="round"/></svg>',
    cloud: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.500 18.500h11a4 4 0 0 0 .4-8 6 6 0 0 0-11.500-1.300A4.700 4.700 0 0 0 6.500 18.500z" fill="#9AA9B2"/></svg>',
    rain: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.500 14h11a3.800 3.800 0 0 0 .4-7.500 6 6 0 0 0-11.500-1.200A4.400 4.400 0 0 0 6.500 14z" fill="#8597A3"/><path d="M8 17l-1 3.500M12.500 17l-1 3.500M17 17l-1 3.500" stroke="#1D5FAF" stroke-width="2" stroke-linecap="round"/></svg>',
    snow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.500 14h11a3.800 3.800 0 0 0 .4-7.500 6 6 0 0 0-11.500-1.200A4.400 4.400 0 0 0 6.500 14z" fill="#9AA9B2"/><g fill="#5C9BD1"><circle cx="7.500" cy="18" r="1.600"/><circle cx="12" cy="20.500" r="1.600"/><circle cx="16.500" cy="18" r="1.600"/></g></svg>'
  };

  // 출석 도장. kind: att floor extra makeup ext trip filled pass sick idle
  const WORD = { att: '출석', floor: '1km', extra: '더함', makeup: '보충', ext: '일정', trip: '여행', filled: '채움', pass: '휴식', sick: '아픔', idle: '쉼' };
  function stamp(kind, full, key) {
    let h = 0; for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
    const rot = (h % 15) - 7, w = WORD[kind] || '', soft = kind === 'pass' || kind === 'sick' || kind === 'idle' || kind === 'filled';
    return '<svg class="stamp s-' + kind + (full ? ' full' : '') + '" viewBox="0 0 44 44" aria-hidden="true"><g transform="rotate(' + rot + ' 22 22)">' +
      '<rect class="sr" x="3" y="8" width="38" height="28" rx="5"' + (soft ? ' stroke-dasharray="4 3"' : '') + '/>' + (full ? '<rect class="sf" x="6" y="11" width="32" height="22" rx="3"/>' : '') +
      '<text class="st" x="22" y="27.500" text-anchor="middle" font-size="' + (w.length > 2 ? 12 : 13.5) + '">' + w + '</text></g></svg>';
  }
  // 학식 식판: 한 끼 정량
  function tray() {
    const pit = (x, y, w, h) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="11" fill="#EEF2F3"/>', T = (x, y, t) => '<text x="' + x + '" y="' + y + '" text-anchor="middle" font-size="13" font-weight="700" fill="#1B2023">' + t + '</text>';
    return '<svg viewBox="0 0 320 196" role="img" aria-label="식판 그림. 밥 한 공기, 국, 고기나 생선 손바닥만큼, 채소 반찬 한두 접시, 김치"><rect x="2" y="2" width="316" height="192" rx="20" fill="#B4C0C6"/>' +
      pit(12, 12, 94, 76) + pit(113, 12, 94, 76) + pit(214, 12, 94, 76) + pit(12, 96, 144, 88) + pit(164, 96, 144, 88) +
      '<g fill="#3E9B57"><circle cx="42" cy="40" r="11"/><circle cx="56" cy="33" r="12"/><circle cx="70" cy="42" r="11"/><circle cx="55" cy="47" r="10"/></g><g fill="#2F7E45"><circle cx="46" cy="36" r="3"/><circle cx="60" cy="42" r="3"/><circle cx="68" cy="37" r="3"/></g>' + T(59, 80, '채소 1~2접시') +
      '<path d="M128,40q14-19 40-13q20,5 22,15q-6,16-30,16q-26,0-32-18z" fill="#B8683A"/><path d="M140,37l10,14M154,32l11,18M169,32l9,15" stroke="#8E4A24" stroke-width="3" stroke-linecap="round"/>' + T(160, 80, '손바닥만큼') +
      '<path d="M236,48q2-20 18-22q-2,12 6,22zM252,50q8-20 24-18q-6,10-4,18z" fill="#D2512F"/><path d="M243,49q4-8 9-14M262,49q5-8 9-11" stroke="#F3D9A0" stroke-width="2.4" fill="none" stroke-linecap="round"/>' + T(261, 80, '김치') +
      '<path d="M44,150q2-34 40-34t40,34q-12,8-40,8t-40-8z" fill="#fff" stroke="#CDD6DA" stroke-width="1.500"/><g stroke="#CDD6DA" stroke-width="2.200" stroke-linecap="round"><path d="M66,132l5,2M82,126l5-1M98,134l4,3M74,144l5,1M92,146l5-2M108,146l3,2M58,146l4-1"/></g>' + T(84, 177, '밥 한 공기') +
      '<ellipse cx="236" cy="134" rx="50" ry="23" fill="#D9A55B"/><g fill="#F5EBD6"><rect x="212" y="122" width="14" height="11" rx="2"/><rect x="238" y="132" width="14" height="11" rx="2"/><rect x="254" y="121" width="13" height="10" rx="2"/></g><path d="M222,142q6,4 11,1M232,122q6-3 10,1" stroke="#3E9B57" stroke-width="3" fill="none" stroke-linecap="round"/>' + T(236, 177, '국은 건더기') + '</svg>';
  }
  window.NArt = { tray: tray, scene: scene, far: far, ball: ball, skyColor: skyColor, ICON: ICON, stamp: stamp };
})();
