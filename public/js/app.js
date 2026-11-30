(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ============================================ Fond animé : réseau */
  const bg = $('#bg');
  const ctx = bg.getContext('2d');
  let W, H, DPR, pts = [];
  const mouse = { x: -999, y: -999 };
  function resize() {
    DPR = Math.min(devicePixelRatio || 1, 2);
    W = bg.width = innerWidth * DPR; H = bg.height = innerHeight * DPR;
    const n = Math.round(Math.min(110, (innerWidth * innerHeight) / 14000));
    pts = Array.from({ length: n }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      vx: (Math.random() - .5) * .35 * DPR, vy: (Math.random() - .5) * .35 * DPR,
      c: Math.random() < .5 ? '247,127,0' : Math.random() < .5 ? '76,240,168' : '160,180,255',
      r: (Math.random() * 1.6 + .6) * DPR,
    }));
  }
  function frame() {
    ctx.clearRect(0, 0, W, H);
    const L = 130 * DPR;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0 || p.x > W) p.vx *= -1;
      if (p.y < 0 || p.y > H) p.vy *= -1;
      const dmx = p.x - mouse.x * DPR, dmy = p.y - mouse.y * DPR, dm = Math.hypot(dmx, dmy);
      if (dm < 140 * DPR) { p.x += dmx / dm * .8; p.y += dmy / dm * .8; }
      for (let j = i + 1; j < pts.length; j++) {
        const q = pts[j], d = Math.hypot(p.x - q.x, p.y - q.y);
        if (d < L) {
          ctx.strokeStyle = `rgba(${p.c},${(1 - d / L) * .28})`;
          ctx.lineWidth = DPR * .7;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
        }
      }
      ctx.fillStyle = `rgba(${p.c},.9)`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    if (!reduced) requestAnimationFrame(frame);
  }
  addEventListener('resize', resize);
  addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
  resize(); frame();

  /* ============================================ Panneau : lueur + tilt */
  const panel = $('#panel');
  panel.addEventListener('pointermove', (e) => {
    const r = panel.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    panel.style.setProperty('--mx', x * 100 + '%');
    panel.style.setProperty('--my', y * 100 + '%');
    if (e.pointerType === 'mouse' && !reduced) panel.style.transform = `rotateY(${(x - .5) * 4}deg) rotateX(${(.5 - y) * 4}deg)`;
  });
  panel.addEventListener('pointerleave', () => { panel.style.transform = ''; });

  /* ============================================ Mot rotatif (effet frappe) */
  const words = ['Agro-industrie', 'Énergie & Mines', 'Numérique', 'Infrastructures', 'Finance', 'Tourisme', 'Industrie', 'Logistique'];
  const rot = $('#rotWord');
  let wi = 0, ci = words[0].length, del = false;
  (function type() {
    const w = words[wi];
    ci += del ? -1 : 1;
    rot.textContent = w.slice(0, ci) || ' ';
    let t = del ? 40 : 85;
    if (!del && ci === w.length) { del = true; t = 1800; }
    else if (del && ci === 0) { del = false; wi = (wi + 1) % words.length; t = 300; }
    setTimeout(type, t);
  })();

  /* ============================================ Compteurs animés */
  function countTo(el, to, dec = 0, dur = 1400) {
    const from = parseFloat(el.dataset.cur || '0') || 0;
    const t0 = performance.now();
    el.dataset.cur = to;
    (function step(t) {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = (from + (to - from) * e).toFixed(dec).replace('.', ',');
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }
  $$('[data-count]').forEach((el) => setTimeout(() => countTo(el, +el.dataset.count, +(el.dataset.dec || 0)), 600));

  const liveTotal = $('#liveTotal');
  async function refreshTotal() {
    try {
      const r = await fetch('/api/stats/public', { cache: 'no-store' });
      if (r.ok) { const d = await r.json(); if (+liveTotal.dataset.cur !== d.total) countTo(liveTotal, d.total); }
    } catch { /* hors ligne */ }
  }
  refreshTotal(); setInterval(refreshTotal, 20000);

  /* ============================================ Compte à rebours */
  const START = new Date('2026-12-06T09:00:00+04:00').getTime();
  const END = new Date('2026-12-09T18:00:00+04:00').getTime();
  const pad = (n) => String(n).padStart(2, '0');
  function tickCountdown() {
    const now = Date.now();
    const label = $('#cdLabel');
    let target;
    if (now < START) { label.textContent = 'Ouverture du sommet dans'; target = START; }
    else if (now < END) {
      const day = Math.min(4, Math.floor((now - START) / 864e5) + 1);
      label.innerHTML = `<span style="color:var(--green2)">● En direct</span> · Jour ${day}/4 · clôture dans`;
      target = END;
    } else { label.textContent = 'Merci pour votre visite — à très bientôt en Côte d\'Ivoire'; target = now; }
    let s = Math.max(0, Math.floor((target - now) / 1000));
    $('#cdD').textContent = pad(Math.floor(s / 86400)); s %= 86400;
    $('#cdH').textContent = pad(Math.floor(s / 3600)); s %= 3600;
    $('#cdM').textContent = pad(Math.floor(s / 60));
    $('#cdS').textContent = pad(s % 60);
  }
  tickCountdown(); setInterval(tickCountdown, 1000);

  /* ============================================ Bandeau défilant */
  const facts = [
    ['ABIDJAN', 'Port à conteneurs parmi les plus performants d\'Afrique de l\'Ouest'],
    ['CACAO', '1er producteur mondial'],
    ['ANACARDE', '1er producteur mondial de noix de cajou brute'],
    ['UEMOA', 'Première économie de l\'union monétaire'],
    ['ÉNERGIE', 'Exportateur d\'électricité vers la sous-région'],
    ['AGOA', 'Partenariat commercial privilégié avec les États-Unis'],
    ['ZLECAf', 'Porte d\'entrée vers un marché continental'],
    ['INVESTIR', 'Rencontrez notre délégation au stand'],
  ];
  const tickerHtml = facts.map(([k, v]) => `<span><b>${k}</b>${v}</span>`).join('');
  $('#ticker').innerHTML = tickerHtml + tickerHtml;

  /* ============================================ Combobox pays */
  const PAYS = window.CIV_PAYS || [];
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const paysIn = $('#pays'), paysList = $('#paysList'), combo = paysIn.closest('.combo');
  let active = -1, shown = [];
  function renderList() {
    const q = norm(paysIn.value.trim());
    shown = (q ? PAYS.filter((p) => norm(p).includes(q)).sort((a, b) => norm(a).indexOf(q) - norm(b).indexOf(q)) : PAYS).slice(0, 60);
    active = shown.length ? 0 : -1;
    paysList.innerHTML = shown.map((p, i) => {
      let label = p;
      if (q) { const k = norm(p).indexOf(q); label = p.slice(0, k) + '<mark>' + p.slice(k, k + q.length) + '</mark>' + p.slice(k + q.length); }
      return `<li role="option" id="opt${i}" data-v="${p.replace(/"/g, '&quot;')}" aria-selected="${i === active}">${label}</li>`;
    }).join('');
    openList(shown.length > 0);
  }
  function openList(on) { combo.classList.toggle('open', on); paysIn.setAttribute('aria-expanded', on); }
  function pick(v) { paysIn.value = v; openList(false); validateField(paysIn); }
  function setActive(i) {
    const items = $$('li', paysList); if (!items.length) return;
    active = (i + items.length) % items.length;
    items.forEach((li, k) => li.setAttribute('aria-selected', k === active));
    items[active].scrollIntoView({ block: 'nearest' });
  }
  paysIn.addEventListener('input', renderList);
  paysIn.addEventListener('focus', renderList);
  paysIn.addEventListener('blur', () => setTimeout(() => openList(false), 150));
  paysIn.addEventListener('keydown', (e) => {
    if (!combo.classList.contains('open')) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
    else if (e.key === 'Enter' && active >= 0 && shown[active]) { e.preventDefault(); e.stopPropagation(); pick(shown[active]); }
    else if (e.key === 'Escape') openList(false);
  });
  paysList.addEventListener('pointerdown', (e) => { const li = e.target.closest('li'); if (li) { e.preventDefault(); pick(li.dataset.v); } });

  /* ============================================ Secteurs */
  const secWrap = $('#sectors'), secHidden = $('#secteur'), otherWrap = $('#otherWrap'), otherIn = $('#secteurAutre');
  secWrap.innerHTML = (window.CIV_SECTEURS || []).map((s) =>
    `<button type="button" class="sector" role="radio" aria-checked="false" data-v="${s.label}"><span class="ico">${s.icon}</span>${s.label}</button>`).join('');
  secWrap.addEventListener('click', (e) => {
    const b = e.target.closest('.sector'); if (!b) return;
    $$('.sector', secWrap).forEach((x) => x.setAttribute('aria-checked', x === b));
    secHidden.value = b.dataset.v;
    secWrap.classList.remove('invalid'); $('#secteurErr').textContent = '';
    otherWrap.hidden = b.dataset.v !== 'Autre';
    if (!otherWrap.hidden) setTimeout(() => otherIn.focus(), 50);
    fitHeight();
  });

  /* ============================================ Validation */
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const TEL_RE = /^\+?[0-9 ().-]{6,22}$/;
  function setErr(input, msg) {
    const f = input.closest('.field');
    f.classList.toggle('invalid', !!msg); f.classList.toggle('valid', !msg && !!input.value.trim());
    $('.err', f).textContent = msg || '';
    if (msg) { f.classList.remove('invalid'); void f.offsetWidth; f.classList.add('invalid'); }
  }
  function validateField(input) {
    const v = input.value.trim();
    let msg = '';
    if (!v) msg = 'Ce champ est requis';
    else if (input.id === 'email' && !EMAIL_RE.test(v)) msg = 'Adresse e-mail invalide';
    else if (input.id === 'tel' && !TEL_RE.test(v)) msg = 'Numéro invalide (ex. +230 5 123 4567)';
    setErr(input, msg);
    return !msg;
  }
  $$('.field input').forEach((i) => i.addEventListener('blur', () => { if (i.value) validateField(i); }));
  $$('.field input').forEach((i) => i.addEventListener('input', () => { if (i.closest('.field').classList.contains('invalid')) validateField(i); }));

  function validateStep(n) {
    let ok = true;
    if (n === 0) ['nom', 'prenoms', 'pays'].forEach((id) => { ok = validateField($('#' + id)) && ok; });
    if (n === 1) {
      if (!secHidden.value) { ok = false; secWrap.classList.remove('invalid'); void secWrap.offsetWidth; secWrap.classList.add('invalid'); $('#secteurErr').textContent = 'Choisissez un secteur'; }
      if (secHidden.value === 'Autre') ok = validateField(otherIn) && ok;
      ok = validateField($('#fonction')) && ok;
    }
    if (n === 2) {
      ok = validateField($('#email')) && ok;
      ok = validateField($('#tel')) && ok;
      const c = $('#consent').checked;
      $('#consentErr').textContent = c ? '' : 'Merci de cocher cette case pour continuer';
      ok = c && ok;
    }
    fitHeight();
    return ok;
  }

  /* ============================================ Étapes */
  const form = $('#form'), track = $('#track'), viewport = $('.viewport');
  const prevBtn = $('#prevBtn'), nextBtn = $('#nextBtn'), ring = $('#ringFg');
  const stepsEl = $$('.step'), stepLis = $$('.steps li');
  let step = 0;
  function fitHeight() { viewport.style.height = stepsEl[step].scrollHeight + 8 + 'px'; }
  function go(n) {
    step = n;
    track.style.transform = `translateX(${-100 * n}%)`;
    stepsEl.forEach((s, i) => { s.classList.toggle('current', i === n); s.inert = i !== n; });
    stepLis.forEach((li, i) => { li.classList.toggle('active', i === n); li.classList.toggle('done', i < n); });
    ring.style.strokeDashoffset = 119.4 * (1 - (n + 1) / 3);
    ring.style.stroke = n === 2 ? 'var(--green)' : 'var(--orange)';
    $('#ringTxt').textContent = `${n + 1}/3`;
    prevBtn.disabled = n === 0;
    $('.lbl', nextBtn).textContent = n === 2 ? 'Valider mon inscription' : 'Continuer';
    fitHeight();
    setTimeout(() => { const f = $('input:not([type=hidden]):not([type=checkbox])', stepsEl[n]); if (f && matchMedia('(pointer:fine)').matches) f.focus({ preventScroll: true }); }, 420);
  }
  prevBtn.addEventListener('click', () => go(Math.max(0, step - 1)));
  addEventListener('resize', fitHeight);
  go(0);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validateStep(step)) return;
    if (step < 2) return go(step + 1);
    await submit();
  });

  /* ============================================ Envoi + file hors ligne */
  const QKEY = 'civ_pending_v1';
  const readQ = () => { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch { return []; } };
  const writeQ = (q) => { try { localStorage.setItem(QKEY, JSON.stringify(q)); } catch { /* ignore */ } };
  const netStatus = $('#netStatus');
  function showQueue() {
    const n = readQ().length;
    netStatus.hidden = !n;
    netStatus.textContent = `⏳ ${n} inscription(s) en attente de synchronisation…`;
  }
  async function post(payload) {
    const r = await fetch('/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const err = new Error(d.error || 'Erreur serveur'); err.status = r.status; err.fields = d.fields; throw err; }
    return d;
  }
  async function flushQueue() {
    let q = readQ();
    if (!q.length) return showQueue();
    const rest = [];
    for (const item of q) {
      try { await post(item); } catch (err) { if (!err.status || err.status >= 500 || err.status === 429) rest.push(item); }
    }
    writeQ(rest); showQueue(); if (rest.length < q.length) refreshTotal();
  }
  setInterval(flushQueue, 15000); addEventListener('online', flushQueue); flushQueue();

  async function submit() {
    const secteur = secHidden.value === 'Autre' ? `Autre : ${otherIn.value.trim()}` : secHidden.value;
    const payload = {
      nom: $('#nom').value.trim(), prenoms: $('#prenoms').value.trim(), pays: paysIn.value.trim(),
      secteur, fonction: $('#fonction').value.trim(), email: $('#email').value.trim(), tel: $('#tel').value.trim(),
      website: form.website.value,
    };
    nextBtn.classList.add('loading'); nextBtn.disabled = true; $('#formMsg').textContent = '';
    try {
      const d = await post(payload);
      success(payload, d.ref, d.already);
      refreshTotal();
    } catch (err) {
      if (!err.status) { // réseau indisponible → mise en file d'attente locale
        const q = readQ(); q.push(payload); writeQ(q); showQueue();
        success(payload, 'EN ATTENTE', false, true);
      } else if (err.fields) {
        const order = ['nom', 'prenoms', 'pays', 'secteur', 'fonction', 'email', 'tel'];
        const first = order.find((k) => err.fields[k]);
        const s = ['nom', 'prenoms', 'pays'].includes(first) ? 0 : ['secteur', 'fonction'].includes(first) ? 1 : 2;
        go(s);
        setTimeout(() => { for (const k of order) if (err.fields[k] && $('#' + k) && k !== 'secteur') setErr($('#' + k), err.fields[k]); fitHeight(); }, 450);
      } else {
        $('#formMsg').textContent = err.message;
      }
    } finally {
      nextBtn.classList.remove('loading'); nextBtn.disabled = false;
    }
  }

  /* ============================================ Succès */
  let resetTimer;
  function success(p, ref, already, offline) {
    form.hidden = true;
    const s = $('#success'); s.hidden = false;
    $('#okTitle').textContent = already ? `Re-bonjour ${p.prenoms.split(' ')[0]} !` : `Merci ${p.prenoms.split(' ')[0]} !`;
    $('#okText').textContent = offline
      ? 'Connexion momentanément indisponible : votre inscription est sauvegardée et sera transmise automatiquement.'
      : already ? 'Vous étiez déjà enregistré(e) — ravi de vous revoir sur notre stand.'
        : 'Votre enregistrement est confirmé. Bienvenue sur le stand de la Côte d\'Ivoire.';
    $('#bName').textContent = `${p.prenoms} ${p.nom.toUpperCase()}`;
    $('#bMeta').textContent = `${p.fonction} · ${p.pays}`;
    $('#bRef').textContent = ref;
    // motif graphique déterministe dérivé de la référence + e-mail
    let h = 2166136261; for (const ch of ref + p.email) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    let cells = '';
    for (let i = 0; i < 27; i++) { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; cells += `<i class="${(h >>> 0) % 3 === 0 ? 'o' : ''}"></i>`; }
    $('#bCode').innerHTML = cells;
    confetti();
    let n = 25;
    const cd = $('#againCd');
    clearInterval(resetTimer);
    cd.textContent = `(${n}s)`;
    resetTimer = setInterval(() => { n -= 1; cd.textContent = `(${n}s)`; if (n <= 0) reset(); }, 1000);
  }
  function reset() {
    clearInterval(resetTimer);
    form.reset();
    secHidden.value = ''; otherWrap.hidden = true;
    $$('.sector').forEach((x) => x.setAttribute('aria-checked', 'false'));
    $$('.field').forEach((f) => { f.classList.remove('valid', 'invalid'); $('.err', f).textContent = ''; });
    $('#consentErr').textContent = ''; $('#secteurErr').textContent = '';
    $('#success').hidden = true; form.hidden = false;
    go(0);
    scrollTo({ top: 0, behavior: 'smooth' });
  }
  $('#againBtn').addEventListener('click', reset);

  /* ============================================ Confettis */
  const cf = $('#confetti'), cx = cf.getContext('2d');
  function confetti() {
    if (reduced) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    cf.width = innerWidth * dpr; cf.height = innerHeight * dpr;
    const colors = ['#F77F00', '#FFFFFF', '#009E60', '#FFB057', '#4CF0A8'];
    const r = panel.getBoundingClientRect();
    const ox = (r.left + r.width / 2) * dpr, oy = (r.top + 120) * dpr;
    const parts = Array.from({ length: 160 }, () => {
      const a = Math.random() * Math.PI * 2, v = (Math.random() * 9 + 4) * dpr;
      return { x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 6 * dpr, w: (Math.random() * 8 + 4) * dpr, h: (Math.random() * 5 + 3) * dpr,
        rot: Math.random() * 6, vr: (Math.random() - .5) * .3, c: colors[(Math.random() * colors.length) | 0], life: 0 };
    });
    (function anim() {
      cx.clearRect(0, 0, cf.width, cf.height);
      let alive = 0;
      for (const p of parts) {
        p.life++; p.vy += .25 * dpr; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        if (p.y < cf.height + 20 && p.life < 260) alive++;
        cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.globalAlpha = Math.max(0, 1 - p.life / 260);
        cx.fillStyle = p.c; cx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); cx.restore();
      }
      if (alive) requestAnimationFrame(anim); else cx.clearRect(0, 0, cf.width, cf.height);
    })();
  }
})();
