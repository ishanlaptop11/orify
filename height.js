(function () {
  const $ = id => document.getElementById(id);
  const SD = { male: 7.0, female: 6.5 };
  let sex = 'male';

  function mean(a) { return a.reduce((s, v) => s + v, 0) / a.length; }
  function erf(x) {
    const s = x < 0 ? -1 : 1; x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
  }
  function cdf(z) { return 0.5 * (1 + erf(z / Math.SQRT2)); }
  function col(sx) { return sx === 'male' ? 2 : 3; }
  function contMean(k, sx) { return mean(HEIGHT_DATA.filter(r => r[1] === k).map(r => r[col(sx)])); }
  const WORLD = { male: mean(HEIGHT_DATA.map(r => r[2])), female: mean(HEIGHT_DATA.map(r => r[3])) };

  const countrySel = $('country'), contSel = $('continent');
  countrySel.innerHTML = '<option value="">Select your country</option>' +
    HEIGHT_DATA.slice().sort((a, b) => a[0].localeCompare(b[0])).map(c => '<option value="' + c[0] + '">' + c[0] + '</option>').join('') +
    '<option value="other">Other / not listed</option>';
  contSel.innerHTML = Object.keys(CONTINENTS).map(k => '<option value="' + k + '">' + CONTINENTS[k] + '</option>').join('');
  countrySel.addEventListener('change', () => { $('contRow').hidden = countrySel.value !== 'other'; });

  document.querySelectorAll('.sbtn').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.sbtn').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    sex = b.dataset.s;
  }));

  function parseHeight(s) {
    s = String(s || '').trim().toLowerCase().replace(/[”"]/g, '').replace(/[’′]/g, "'");
    if (!s) return null;
    let m = s.match(/^(\d+)\s*(?:'|ft|feet|foot)\s*(\d+(?:\.\d+)?)?\s*(?:in|inch|inches)?$/);
    if (m) return (parseInt(m[1], 10) * 12 + (m[2] ? parseFloat(m[2]) : 0)) * 2.54;
    m = s.match(/^(\d+(?:\.\d+)?)\s*(?:cm)?$/);
    if (m) return parseFloat(m[1]);
    return null;
  }

  function fi(cm) {
    const tot = cm / 2.54;
    let ft = Math.floor(tot / 12), inch = Math.round((tot - ft * 12) * 10) / 10;
    if (inch >= 12) { ft++; inch = 0; }
    return ft + "'" + inch.toFixed(1) + '"';
  }

  function getRef() {
    const v = countrySel.value;
    if (!v) return null;
    if (v === 'other') {
      const k = contSel.value;
      const n = HEIGHT_DATA.filter(r => r[1] === k).length;
      return { label: CONTINENTS[k] + ' (average of ' + n + ' listed countries)', male: contMean(k, 'male'), female: contMean(k, 'female'), cont: k };
    }
    const r = HEIGHT_DATA.find(x => x[0] === v);
    return { label: r[0], male: r[2], female: r[3], cont: r[1] };
  }

  function stage(sx, age) {
    if (sx === 'female') return age < 10 ? 'early' : age <= 14 ? 'growing' : age <= 16 ? 'near' : 'done';
    return age < 12 ? 'early' : age <= 16 ? 'growing' : age <= 18 ? 'near' : 'done';
  }

  const STAGE_TEXT = {
    early: 'You are still early in growth. Most of your remaining height comes with puberty, so treat this as a rough guide based on your family.',
    growing: 'You are probably still growing. Growth spurts usually come at about 9 to 13 in girls and 12 to 16 in boys, and growth ends about two years after the fastest period.',
    near: 'You are near the end of growth. Many people gain only about 1 cm (girls) to 2 cm (boys) more, and some gain nothing.',
    done: 'Your bones have very likely stopped growing, so your skeleton will not get longer. What can still change is how tall you measure and look, below.'
  };
  const LOOK_TALLER = [
    'Measure in the morning. Most people are about 1 to 2 cm taller after waking than in the evening, because the discs in your spine compress during the day.',
    'Stand tall. Slouching hides height. Stand with heels, hips, shoulders and head against a wall, chin level, to see your true height.',
    'Build core and back strength. Strong muscles help you hold good posture all day.',
    'Stretching, hanging and "height pills" do not lengthen bones. Stretching can help posture and comfort, but do not expect permanent growth.',
    'Look taller: well-fitted clothes, one colour head to toe, shoes with a small lift, and a haircut with some volume on top.'
  ];
  const GROW_WELL = [
    'Sleep enough every night. Teens need more sleep than adults.',
    'Eat enough protein, calcium and vitamin D (milk, eggs, beans, fish, sunlight) and do not skip meals.',
    'Stay active. Sports and play support healthy bone growth.',
    'See a doctor if you are much shorter than other people your age or growth seems to have slowed. Some causes are treatable.'
  ];
  const ul = a => '<ul>' + a.map(x => '<li>' + x + '</li>').join('') + '</ul>';

  function run() {
    const out = $('result'), msg = $('msg');
    out.hidden = true; msg.textContent = '';
    const age = parseFloat($('age').value);
    const cur = parseHeight($('curH').value);
    const fa = parseHeight($('fatH').value), mo = parseHeight($('motH').value);
    const ref = getRef();
    const bad = [];
    if (!(age >= 2 && age <= 99)) bad.push('your age (2 to 99)');
    if (cur === null || cur < 40 || cur > 250) bad.push("your height, like 175 or 5'9");
    if (!ref) bad.push('your country');
    if ($('fatH').value.trim() && (fa === null || fa < 120 || fa > 250)) bad.push("father's height, like 180 or 5'11");
    if ($('motH').value.trim() && (mo === null || mo < 120 || mo > 250)) bad.push("mother's height, like 165 or 5'5");
    if (bad.length) { msg.textContent = 'Please check: ' + bad.join(', ') + '.'; return; }

    const st = stage(sex, age);
    const hasParents = fa !== null && mo !== null;
    if ((st === 'early' || st === 'growing') && !hasParents) {
      msg.textContent = "Please enter both parents' heights. They are needed to estimate adult height while you are still growing.";
      return;
    }
    const gap = ref.male - ref.female;
    const target = hasParents ? (sex === 'male' ? (fa + mo + gap) / 2 : (fa + mo - gap) / 2) : null;
    let est, lo, hi;
    if (st === 'done') { est = cur; lo = cur; hi = cur; }
    else if (st === 'near') { est = cur + (sex === 'male' ? 1 : 0.5); lo = cur; hi = cur + (sex === 'male' ? 2 : 1); }
    else { est = target; lo = target - 8.5; hi = target + 8.5; if (est < cur) { est = cur; lo = Math.max(lo, cur); } }

    const mu = ref[sex], sd = SD[sex];
    const pct = cdf((est - mu) / sd) * 100;
    const pctText = pct > 99 ? 'more than 99%' : pct < 1 ? 'less than 1%' : 'about ' + Math.round(pct) + '%';
    const people = sex === 'male' ? 'men' : 'women';
    const above = HEIGHT_DATA.filter(r => r[col(sex)] < est).length;
    const mx = Math.max.apply(null, HEIGHT_DATA.map(r => r[col(sex)]));
    const tallest = HEIGHT_DATA.filter(r => r[col(sex)] === mx).map(r => r[0]).join(' and ');
    const cm = contMean(ref.cont, sex);
    const diff = (a, b) => { const d = a - b; return (d >= 0 ? '+' : '') + d.toFixed(1) + ' cm'; };
    const barW = Math.max(1, Math.min(99, pct));

    let h = '<div class="card big-card">';
    if (st === 'done') {
      h += '<div class="label">Your height</div><div class="big">' + Math.round(cur) + ' cm</div><div class="sub">' + fi(cur) + '</div>';
    } else if (st === 'near') {
      h += '<div class="label">Likely final height</div><div class="big">' + Math.round(lo) + ' to ' + Math.round(hi) + ' cm</div><div class="sub">' + fi(lo) + ' to ' + fi(hi) + '</div>';
    } else {
      h += '<div class="label">Predicted adult height</div><div class="big">' + Math.round(est) + ' cm</div><div class="sub">' + fi(est) + '</div>' +
        '<div class="range">Likely range: ' + Math.round(lo) + ' to ' + Math.round(hi) + ' cm (' + fi(lo) + ' to ' + fi(hi) + ')</div>' +
        '<div class="range">Growth left (rough): about ' + Math.max(0, Math.round(est - cur)) + ' cm</div>';
    }
    h += '<p>' + STAGE_TEXT[st] + '</p>';
    if (hasParents && (st === 'done' || st === 'near')) {
      h += '<p class="small">For reference, your parents\' heights point to about ' + Math.round(target) + ' cm.</p>';
    }
    h += '</div>';

    h += '<div class="card"><h3>How you compare</h3>' +
      '<p>' + (st === 'done' ? 'You are' : 'You would be') + ' taller than ' + pctText + ' of ' + people + ' aged 18 to 25 in ' + ref.label + '.</p>' +
      '<div class="bar"><div class="fill" style="width:' + barW + '%"></div></div>' +
      '<ul><li>' + ref.label + ' average: ' + Math.round(mu) + ' cm (you: ' + diff(est, mu) + ')</li>' +
      '<li>' + CONTINENTS[ref.cont] + ' average: ' + cm.toFixed(1) + ' cm (you: ' + diff(est, cm) + ')</li>' +
      '<li>World average, simple average of ' + HEIGHT_DATA.length + ' countries: ' + WORLD[sex].toFixed(1) + ' cm (you: ' + diff(est, WORLD[sex]) + ')</li>' +
      '<li>Taller than the average ' + (sex === 'male' ? 'man' : 'woman') + ' in ' + above + ' of ' + HEIGHT_DATA.length + ' countries</li>' +
      '<li>Tallest national average: ' + tallest + ' (' + mx + ' cm)</li></ul>' +
      (st === 'done' ? '' : '<p class="small">Based on your estimated adult height, not your height today.</p>') + '</div>';

    if (st === 'early' || st === 'growing') {
      h += '<div class="card"><h3>Grow to your full potential</h3>' + ul(GROW_WELL) + '</div>';
    }
    h += '<div class="card"><h3>Measure and look taller (not new bone)</h3>' + ul(LOOK_TALLER) +
      '<p class="small">Together, posture and measuring in the morning can account for roughly 1 to 2 cm of difference. That is real, but it is not growth.</p></div>';
    h += '<div class="card small">Estimates only. A family-based prediction can be off by around 8 cm either way, and this is not medical advice. If you are worried about your growth, talk to a doctor.</div>';

    out.innerHTML = h;
    out.hidden = false;
    out.scrollIntoView({ behavior: 'smooth' });
  }
  $('go').addEventListener('click', run);
  document.querySelectorAll('input').forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') run(); }));

  const tc = $('tblCont');
  tc.innerHTML = '<option value="">All continents</option>' + Object.keys(CONTINENTS).map(k => '<option value="' + k + '">' + CONTINENTS[k] + '</option>').join('');
  function buildTable() {
    const k = tc.value;
    const rows = HEIGHT_DATA.filter(r => !k || r[1] === k).sort((a, b) => b[2] - a[2]);
    $('tbl').innerHTML = '<tr><th>Country</th><th>Men</th><th>Women</th></tr>' +
      rows.map(r => '<tr><td>' + r[0] + '</td><td>' + r[2] + ' cm</td><td>' + r[3] + ' cm</td></tr>').join('');
  }
  tc.addEventListener('change', buildTable);
  buildTable();
})();