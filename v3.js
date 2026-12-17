// v3.js - age gate, camera, compare, glow-up plan, history, share card.
// Load LAST (after v2.js).
(function () {
  if (window.__ORIFY_V3) return;
  window.__ORIFY_V3 = true;
  const $ = id => document.getElementById(id);

  const st = document.createElement('style');
  st.textContent = `
    .overlay { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(10,10,15,0.96); padding: 20px; z-index: 50; overflow-y: auto; }
    #ageGate { z-index: 100; background: #0a0a0f; }
    .card3 { background: #14141c; border: 1px solid #8b5cf6; border-radius: 20px; padding: 24px; width: 100%; max-width: 380px; text-align: center; }
    .card3.wide { max-width: 440px; }
    .card3 button { margin: 8px 6px 0; }
    .ghost { background: transparent !important; border: 2px solid #8b5cf6 !important; }
    .camwrap { position: relative; width: 100%; aspect-ratio: 4 / 3; background: #000; border-radius: 14px; overflow: hidden; }
    .camwrap video { width: 100%; height: 100%; object-fit: cover; transform: scaleX(-1); }
    .camwrap .oval { position: absolute; left: 50%; top: 50%; width: 46%; height: 82%; transform: translate(-50%, -50%); border: 3px dashed #22d3ee; border-radius: 50%; }
    .cmp { width: 100%; border-collapse: collapse; margin-top: 12px; text-align: center; }
    .cmp td, .cmp th { padding: 6px; border-bottom: 1px solid #26262f; }
    .cmp td:first-child { text-align: left; color: #9ca3af; }
    .cmp .win { color: #22d3ee; font-weight: 700; }
    .thumbs { display: flex; justify-content: space-around; margin-top: 8px; }
    .thumbs img { width: 64px; height: 84px; object-fit: cover; border-radius: 50%; border: 2px solid #8b5cf6; }
    .plan ol { text-align: left; padding-left: 20px; margin: 8px 0 0; color: #d1d5db; line-height: 1.6; }
    .plan .step { margin-bottom: 10px; }
    #extraBtns { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; }
  `;
  document.head.appendChild(st);

  // ---------- 1. age gate ----------
  (function () {
    let v = null;
    try { v = localStorage.getItem('orify_18'); } catch (e) {}
    if (v === 'yes') return;
    const blocked = '<div class="card3"><h2>Sorry</h2><p>Orify is only for people aged 18 and over.</p></div>';
    const ask = '<div class="card3"><h2>Are you 18 or older?</h2><p>Orify is for adults only.</p><button id="ageYes">Yes, I am 18+</button><button id="ageNo" class="ghost">No</button></div>';
    const o = document.createElement('div');
    o.id = 'ageGate';
    o.className = 'overlay';
    o.innerHTML = v === 'no' ? blocked : ask;
    document.body.appendChild(o);
    const y = $('ageYes'), n = $('ageNo');
    if (y) y.onclick = () => { try { localStorage.setItem('orify_18', 'yes'); } catch (e) {} o.remove(); };
    if (n) n.onclick = () => { try { localStorage.setItem('orify_18', 'no'); } catch (e) {} o.innerHTML = blocked; };
  })();

  // ---------- extra buttons ----------
  const box = document.createElement('div');
  box.id = 'extraBtns';
  box.innerHTML = '<button id="camBtn" class="ghost">Use camera</button><button id="cmpBtn" class="ghost">Compare two faces</button>';
  $('scanBtn').insertAdjacentElement('afterend', box);

  // ---------- 2. camera ----------
  async function openCamera() {
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = '<div class="card3 wide"><div class="camwrap"><video id="camVid" autoplay playsinline muted></video><div class="oval"></div></div>' +
      '<p id="camMsg" style="color:#9ca3af">Fit your face in the oval, look straight at the camera, face a window, then tap Capture.</p>' +
      '<button id="camShot">Capture</button><button id="camClose" class="ghost">Cancel</button></div>';
    document.body.appendChild(o);
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
    } catch (e) {
      $('camMsg').textContent = 'Camera is blocked or not available. Allow camera access in your browser, or use Start Scan to pick a photo.';
    }
    const vid = $('camVid');
    if (stream) vid.srcObject = stream;
    const stop = () => { if (stream) stream.getTracks().forEach(t => t.stop()); o.remove(); };
    $('camClose').onclick = stop;
    $('camShot').onclick = () => {
      if (!stream || !vid.videoWidth) return;
      const c = document.createElement('canvas');
      c.width = vid.videoWidth; c.height = vid.videoHeight;
      c.getContext('2d').drawImage(vid, 0, 0);
      c.toBlob(blob => {
        const file = new File([blob], 'camera.jpg', { type: 'image/jpeg' });
        const dt = new DataTransfer();
        dt.items.add(file);
        const pk = $('picker');
        pk.files = dt.files;
        stop();
        pk.dispatchEvent(new Event('change'));
      }, 'image/jpeg', 0.92);
    };
  }
  $('camBtn').onclick = openCamera;

  // ---------- 3. compare two faces ----------
  async function scanFile(file) {
    const img = new Image();
    img.src = URL.createObjectURL(file);
    try { await img.decode(); } catch (e) { return null; }
    const face = window.detectFace ? await window.detectFace(img) : null;
    if (!face) return null;
    return { src: img.src, r: analyze(face, img, gender) };
  }

  function cmpHTML(a, b) {
    const row = (name, x, y) => {
      const w = x > y + 0.049 ? 'A' : y > x + 0.049 ? 'B' : '';
      return '<tr><td>' + name + '</td><td class="' + (w === 'A' ? 'win' : '') + '">' + x.toFixed(1) +
        '</td><td class="' + (w === 'B' ? 'win' : '') + '">' + y.toFixed(1) + '</td></tr>';
    };
    let h = '<div class="thumbs"><img src="' + a.src + '" alt="A"><img src="' + b.src + '" alt="B"></div>';
    h += '<table class="cmp"><tr><th></th><th>A</th><th>B</th></tr>';
    h += row('Overall', a.r.overall, b.r.overall);
    a.r.cats.forEach((c, i) => { h += row(c.name, c.score, b.r.cats[i].score); });
    h += '</table><p style="color:#6b7280;font-size:0.85rem">Use similar light and angle for a fair comparison. Small gaps (under 0.5) are within normal scan variation.</p>';
    return h;
  }

  function openCompare() {
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = '<div class="card3 wide"><h2>Compare two faces</h2>' +
      '<p style="color:#9ca3af">Both photos are scanned on this device and never uploaded. Only compare photos of people who agreed. It is for fun, not a verdict.</p>' +
      '<button id="pickA" class="ghost">Choose photo A</button><button id="pickB" class="ghost">Choose photo B</button>' +
      '<input type="file" id="fileA" accept="image/*" hidden><input type="file" id="fileB" accept="image/*" hidden>' +
      '<div id="cmpOut" style="margin-top:12px"></div><button id="cmpClose">Close</button></div>';
    document.body.appendChild(o);
    const res = { A: null, B: null };
    const out = $('cmpOut');
    function show() {
      if (!res.A || !res.B) {
        out.textContent = res.A ? 'Photo A ready. Choose photo B.' : res.B ? 'Photo B ready. Choose photo A.' : '';
        return;
      }
      out.innerHTML = cmpHTML(res.A, res.B);
    }
    async function load(slot, file) {
      out.textContent = 'Scanning photo ' + slot + '...';
      const r = await scanFile(file);
      if (!r) { res[slot] = null; out.textContent = 'No face found in photo ' + slot + '. Try a clear, front-facing photo.'; return; }
      res[slot] = r;
      show();
    }
    $('pickA').onclick = () => $('fileA').click();
    $('pickB').onclick = () => $('fileB').click();
    $('fileA').onchange = e => { if (e.target.files[0]) load('A', e.target.files[0]); e.target.value = ''; };
    $('fileB').onchange = e => { if (e.target.files[0]) load('B', e.target.files[0]); e.target.value = ''; };
    $('cmpClose').onclick = () => o.remove();
  }
  $('cmpBtn').onclick = openCompare;

  // ---------- 4. glow-up plan ----------
  const PLAN = {
    'Symmetry': g => ['Retake straight-on at eye level. Head angle changes this score more than your real face does.', 'A haircut with a balanced parting and tidy brows makes the face look more even.'],
    'Proportions': g => ['Proportions are mostly fixed. Choose a haircut that suits your face shape (see Face shape below).', g === 'female' ? 'Face-framing layers and a fringe change how balanced the face looks.' : 'A well-shaped haircut and beard line change how balanced the face looks.'],
    'Eyes': g => ['Sleep 7 to 9 hours and drink water. Tired, puffy eyes lower this score.', 'Tidy or shape your brows to open up the eye area.', 'Retake without squinting, with the camera at eye level.'],
    'Jaw': g => ['Jaw definition mostly changes with body fat and posture.', g === 'female' ? 'Hair that frames the jaw can help.' : 'A clean, even beard line (or a clean shave) sharpens the jaw.', 'Keep your chin level in photos. Tilting up or down changes the jaw.'],
    'Nose & lips': g => ['These are mostly fixed. Lip care (SPF lip balm, water) and grooming help most.', 'Haircut and brows change the balance more than the nose itself.'],
    'Skin': g => ['Gentle cleanser, oil-free moisturizer, and daily SPF 30+.', 'Retake in soft window light. Shine and harsh light lower this score.', 'For acne or marks that do not fade, see a dermatologist.']
  };

  function planHTML(r) {
    const weak = r.cats.slice().sort((a, b) => a.score - b.score).filter(c => c.score < 8).slice(0, 3);
    let h = '<div class="cat plan"><div class="top"><span>Your glow-up plan</span></div>';
    if (!weak.length) {
      return h + '<div class="tip">Strong across the board. Keep up sunscreen, sleep, and a steady grooming routine.</div></div>';
    }
    weak.forEach(c => {
      const steps = (PLAN[c.name] ? PLAN[c.name](gender) : []).map(s => '<li>' + s + '</li>').join('');
      h += '<div class="step"><b>' + c.name + ' (' + c.score.toFixed(1) + ')</b><ol>' + steps + '</ol></div>';
    });
    return h + '<div class="tip">Habits that help everything: 7 to 9 hours of sleep, water, daily sunscreen, and regular exercise.</div></div>';
  }

  // ---------- 6. progress history ----------
  function saveHistory(r) {
    let hist = [];
    try { hist = JSON.parse(localStorage.getItem('orify_hist')); } catch (e) {}
    if (!Array.isArray(hist)) hist = [];
    const entry = { t: Date.now(), o: Math.round(r.overall * 100) / 100 };
    if (last.histSaved && hist.length) hist[hist.length - 1] = entry; else hist.push(entry);
    last.histSaved = true;
    hist = hist.slice(-12);
    try { localStorage.setItem('orify_hist', JSON.stringify(hist)); } catch (e) {}
    return hist;
  }

  function historyHTML(hist) {
    if (hist.length < 2) {
      return '<div class="cat"><div class="top"><span>Progress</span></div><div class="tip">Scan again on another day to see your progress line here. Saved only in this browser.</div></div>';
    }
    const vals = hist.map(h => h.o);
    const lo = Math.min.apply(null, vals) - 0.3, hi = Math.max.apply(null, vals) + 0.3;
    const pts = vals.map((v, i) => (10 + i * 280 / (vals.length - 1)).toFixed(1) + ',' + (60 - (v - lo) / (hi - lo) * 50).toFixed(1));
    const lp = pts[pts.length - 1].split(',');
    const diff = vals[vals.length - 1] - vals[0];
    return '<div class="cat"><div class="top"><span>Progress (' + vals.length + ' scans)</span><b>' + (diff >= 0 ? '+' : '') + diff.toFixed(1) + '</b></div>' +
      '<svg viewBox="0 0 300 70" width="100%"><polyline points="' + pts.join(' ') + '" fill="none" stroke="#22d3ee" stroke-width="3" stroke-linejoin="round"/><circle cx="' + lp[0] + '" cy="' + lp[1] + '" r="5" fill="#facc15"/></svg>' +
      '<div class="tip">Saved only in this browser. <a href="#" id="clearHist" style="color:#8b5cf6">Clear history</a></div></div>';
  }

  $('details').addEventListener('click', e => {
    if (e.target.id === 'clearHist') {
      e.preventDefault();
      try { localStorage.removeItem('orify_hist'); localStorage.removeItem('orify_last'); } catch (er) {}
      e.target.textContent = 'Cleared';
    }
  });

  const baseReport = window.reportHTML;
  window.reportHTML = function (r, q, notes) {
    last.result = r;
    const hist = saveHistory(r);
    return planHTML(r) + historyHTML(hist) + baseReport(r, q, notes);
  };

  // ---------- 5. share card with all scores ----------
  window.makeCard = function (score, tier) {
    const c = document.createElement('canvas');
    c.width = 1080; c.height = 1350;
    const x = c.getContext('2d');
    x.fillStyle = '#0a0a0f';
    x.fillRect(0, 0, 1080, 1350);
    const g = x.createLinearGradient(0, 0, 1080, 1350);
    g.addColorStop(0, 'rgba(139,92,246,0.35)');
    g.addColorStop(1, 'rgba(34,211,238,0.15)');
    x.fillStyle = g;
    x.fillRect(0, 0, 1080, 1350);
    x.textAlign = 'center';
    x.fillStyle = '#ffffff';
    x.font = 'bold 64px system-ui, sans-serif';
    x.fillText('Orify', 540, 130);
    x.font = 'bold 280px system-ui, sans-serif';
    x.fillText(score.toFixed(1), 540, 460);
    x.fillStyle = '#9ca3af';
    x.font = '48px system-ui, sans-serif';
    x.fillText('out of 10', 540, 530);
    x.fillStyle = '#facc15';
    x.font = 'bold 50px system-ui, sans-serif';
    x.fillText(tier, 540, 620);
    const cats = last && last.result ? last.result.cats : [];
    cats.forEach((cat, i) => {
      const y = 720 + i * 78;
      x.textAlign = 'left';
      x.fillStyle = '#d1d5db';
      x.font = '34px system-ui, sans-serif';
      x.fillText(cat.name, 120, y);
      x.fillStyle = '#26262f';
      x.fillRect(430, y - 26, 420, 16);
      x.fillStyle = '#8b5cf6';
      x.fillRect(430, y - 26, 420 * cat.score / 10, 16);
      x.textAlign = 'right';
      x.fillStyle = '#ffffff';
      x.fillText(cat.score.toFixed(1), 960, y);
    });
    x.textAlign = 'center';
    x.fillStyle = '#9ca3af';
    x.font = '34px system-ui, sans-serif';
    x.fillText('Free. No signup. Photo never leaves your device.', 540, 1280);
    return c;
  };
})();