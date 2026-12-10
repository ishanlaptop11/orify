const btn = document.getElementById('scanBtn');
const picker = document.getElementById('picker');
const frame = document.getElementById('frame');
const wrap = document.getElementById('wrap');
const status = document.getElementById('status');
const DEV = location.search.includes('dev');
let gender = 'male';
let guideSeen = false;
let last = null;

document.querySelectorAll('.gbtn').forEach(b => {
  b.addEventListener('click', () => {
    document.querySelectorAll('.gbtn').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    gender = b.dataset.g;
    if (last) render();
  });
});

btn.addEventListener('click', () => {
  if (guideSeen) picker.click();
  else document.getElementById('guide').hidden = false;
});

document.getElementById('guideOk').addEventListener('click', () => {
  guideSeen = true;
  document.getElementById('guide').hidden = true;
  picker.click();
});

picker.addEventListener('change', () => {
  const file = picker.files[0];
  if (!file) return;
  last = null;
  frame.src = URL.createObjectURL(file);
  wrap.style.display = 'block';
  btn.disabled = true;
  status.textContent = 'Scanning...';
  document.getElementById('score').innerHTML = '';
  document.getElementById('details').innerHTML = '';
  document.getElementById('reportBtn').hidden = true;
  wrap.classList.add('scanning');

  setTimeout(async () => {
    wrap.classList.remove('scanning');
    try { await frame.decode(); } catch (e) {}
    const face = window.detectFace ? await window.detectFace(frame) : null;
    if (face) {
      last = { face: face };
      render();
    } else {
      status.textContent = 'No face found. Try a clear, front-facing photo.';
    }
    btn.disabled = false;
    btn.textContent = 'Scan another photo';
    picker.value = '';
  }, 3000);
});

function render() {
  const r = analyze(last.face, frame, gender);
  status.textContent = headTurn(last.face) > 0.12
    ? 'Head is turned. Retake straight-on for a fair score.'
    : 'Scan complete';
  showScore(r.overall);
  document.getElementById('details').innerHTML = reportHTML(r);
  document.getElementById('reportBtn').hidden = false;
}

function reportHTML(r) {
  let html = '';
  r.cats.forEach(c => {
    html += '<div class="cat"><div class="top"><span>' + c.name + '</span><b>' + c.score.toFixed(1) + '/10</b></div>' +
      '<div class="bar"><div class="fill" style="width:' + (c.score * 10) + '%"></div></div>' +
      '<div class="tip">' + c.tip + '</div>' +
      (DEV ? '<small>' + c.raw + '</small>' : '') + '</div>';
  });
  html += '<div class="cat"><div class="top"><span>Face shape</span><b>' + r.shape.name + '</b></div>' +
    '<div class="tip">' + r.shape.tip + '</div>' +
    (DEV ? '<small>' + r.shape.raw + '</small>' : '') + '</div>';
  html += '<div class="cat"><div class="tip">Estimates from one photo. Scores can change by about 0.5 with angle and light, and they say nothing about your worth.</div></div>';
  return html;
}

function tierFor(v) {
  if (v >= 9) return 'Chad / Model tier';
  if (v >= 8) return 'Chadlite';
  if (v >= 7) return 'High-tier normie, glow-up ready';
  if (v >= 5.5) return 'Mid with potential';
  return 'Chopped (for now)';
}

function showScore(value) {
  const box = document.getElementById('score');
  const start = performance.now();
  function tick(now) {
    const t = Math.min((now - start) / 1500, 1);
    box.innerHTML =
      '<span class="num">' + (value * t).toFixed(1) + '</span>' +
      '<span class="max">/10</span>' +
      '<div class="tier">' + tierFor(value) + '</div>';
    if (t < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

document.getElementById('reportBtn').addEventListener('click', () => {
  document.getElementById('report').hidden = false;
});
document.getElementById('closeReport').addEventListener('click', () => {
  document.getElementById('report').hidden = true;
});