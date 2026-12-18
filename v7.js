// v7.js - "Phone camera photo" button (uses your phone's own camera app for the best photo quality),
// clearer message for damaged photo files, clearer button names.
// Load LAST (after v6.js).
(function () {
  if (window.__ORIFY_V7) { console.warn('v7.js was loaded twice. Ignoring the second copy.'); return; }
  window.__ORIFY_V7 = true;
  const $ = id => document.getElementById(id);

  // ---------- phone camera photo: the phone's own camera app takes the picture ----------
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.setAttribute('capture', 'user');
  input.id = 'nativeCam';
  input.hidden = true;

  const btn = document.createElement('button');
  btn.id = 'nativeBtn';
  btn.className = 'ghost';
  btn.textContent = 'Phone camera photo (best quality)';
  const live = $('camBtn');
  if (live) {
    live.textContent = 'Live camera (guided)';
    live.insertAdjacentElement('beforebegin', btn);
  } else {
    $('scanBtn').insertAdjacentElement('afterend', btn);
  }
  btn.insertAdjacentElement('afterend', input);

  btn.addEventListener('click', () => { if (window.warmFace) window.warmFace(); input.click(); });
  input.addEventListener('change', () => {
    const f = input.files && input.files[0];
    if (!f) return;
    const dt = new DataTransfer();
    dt.items.add(f);
    const pk = $('picker');
    pk.files = dt.files;
    input.value = '';
    pk.dispatchEvent(new Event('change'));
  });

  // keep it locked until Male or Female is chosen, like the other scan buttons
  function lock() { btn.disabled = !gender; }
  document.querySelectorAll('.gbtn').forEach(b => b.addEventListener('click', lock));
  lock();

  // ---------- damaged or unreadable photo files ----------
  window.addEventListener('orify-photo-issue', e => {
    if (e.detail !== 'broken') return;
    setTimeout(() => {
      const s = $('status');
      if (s && /No face found/.test(s.textContent)) {
        s.textContent = 'This photo file looks incomplete or damaged (part of it is blank). Save the photo again, or take a new one, and retry.';
      }
    }, 0);
  });

  // ---------- guide ----------
  const guideList = document.querySelector('#guide ul');
  if (guideList) guideList.insertAdjacentHTML('beforeend', '<li>Best quality: use "Phone camera photo". The live camera shows your face without your phone camera\'s smoothing and HDR.</li>');
})();