(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ============================================ Fond : réseau discret */
  const bg = $('#bg');
  const ctx = bg.getContext('2d');
  let W, H, DPR, pts = [];
  function resize() {
    DPR = Math.min(devicePixelRatio || 1, 2);
    W = bg.width = innerWidth * DPR; H = bg.height = innerHeight * DPR;
    const n = Math.round(Math.min(70, (innerWidth * innerHeight) / 16000));
    pts = Array.from({ length: n }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      vx: (Math.random() - .5) * .25 * DPR, vy: (Math.random() - .5) * .25 * DPR,
    }));
  }
  function frame() {
    ctx.clearRect(0, 0, W, H);
    const L = 120 * DPR;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0 || p.x > W) p.vx *= -1;
      if (p.y < 0 || p.y > H) p.vy *= -1;
      for (let j = i + 1; j < pts.length; j++) {
        const q = pts[j], d = Math.hypot(p.x - q.x, p.y - q.y);
        if (d < L) {
          ctx.strokeStyle = `rgba(255,255,255,${(1 - d / L) * .08})`;
          ctx.lineWidth = DPR * .6;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
        }
      }
      ctx.fillStyle = 'rgba(255,255,255,.25)';
      ctx.beginPath(); ctx.arc(p.x, p.y, 1.1 * DPR, 0, Math.PI * 2); ctx.fill();
    }
    if (!reduced) requestAnimationFrame(frame);
  }
  addEventListener('resize', resize);
  resize(); frame();

  // apparition en cascade des champs
  $$('.field').forEach((f, i) => f.style.setProperty('--i', i));

  /* ============================================ Pays (autocomplétion) */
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
      return `<li role="option" data-v="${p.replace(/"/g, '&quot;')}" aria-selected="${i === active}">${label}</li>`;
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
    else if (e.key === 'Enter' && active >= 0 && shown[active]) { e.preventDefault(); pick(shown[active]); }
    else if (e.key === 'Escape') openList(false);
  });
  paysList.addEventListener('pointerdown', (e) => { const li = e.target.closest('li'); if (li) { e.preventDefault(); pick(li.dataset.v); } });

  /* ============================================ Secteurs (liste native) */
  const secSel = $('#secteur'), otherWrap = $('#otherWrap'), otherIn = $('#secteurAutre');
  for (const s of window.CIV_SECTEURS || []) secSel.add(new Option(s, s));
  secSel.addEventListener('change', () => {
    validateField(secSel);
    otherWrap.hidden = secSel.value !== 'Autre';
    if (!otherWrap.hidden) { otherWrap.style.opacity = 1; otherIn.focus(); }
  });

  /* ============================================ Validation */
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const TEL_RE = /^\+?[0-9 ().-]{6,22}$/;
  function setErr(input, msg) {
    const f = input.closest('.field');
    f.classList.remove('invalid');
    if (msg) { void f.offsetWidth; f.classList.add('invalid'); }
    $('.err', f).textContent = msg || '';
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
  const inputs = () => ['nom', 'prenoms', 'pays', 'secteur', ...(otherWrap.hidden ? [] : ['secteurAutre']), 'fonction', 'email', 'tel'].map((id) => $('#' + id));
  $$('.field input').forEach((i) => {
    i.addEventListener('blur', () => { if (i.value) validateField(i); });
    i.addEventListener('input', () => { if (i.closest('.field').classList.contains('invalid')) validateField(i); });
  });

  /* ============================================ Envoi + file hors ligne */
  const form = $('#form'), btn = $('#submitBtn');
  const QKEY = 'civ_pending_v1';
  const readQ = () => { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch { return []; } };
  const writeQ = (q) => { try { localStorage.setItem(QKEY, JSON.stringify(q)); } catch { /* indisponible */ } };
  const netStatus = $('#netStatus');
  function showQueue() {
    const n = readQ().length;
    netStatus.hidden = !n;
    netStatus.textContent = `${n} inscription(s) en attente d'envoi…`;
  }
  async function post(payload) {
    const r = await fetch('/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const err = new Error(d.error || 'Erreur serveur'); err.status = r.status; err.fields = d.fields; throw err; }
    return d;
  }
  async function flushQueue() {
    const q = readQ();
    if (!q.length) return showQueue();
    const rest = [];
    for (const item of q) {
      try { await post(item); } catch (err) { if (!err.status || err.status >= 500 || err.status === 429) rest.push(item); }
    }
    writeQ(rest); showQueue();
  }
  setInterval(flushQueue, 15000); addEventListener('online', flushQueue); flushQueue();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    let firstBad = null;
    for (const i of inputs()) if (!validateField(i) && !firstBad) firstBad = i;
    if (firstBad) { firstBad.focus(); firstBad.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }

    const payload = {
      nom: $('#nom').value.trim(), prenoms: $('#prenoms').value.trim(), pays: paysIn.value.trim(),
      secteur: secSel.value === 'Autre' ? `Autre : ${otherIn.value.trim()}` : secSel.value,
      fonction: $('#fonction').value.trim(), email: $('#email').value.trim(), tel: $('#tel').value.trim(),
      website: form.website.value,
    };
    btn.classList.add('loading'); btn.disabled = true; $('#formMsg').textContent = '';
    try {
      const d = await post(payload);
      success(payload, d.ref, d.already);
    } catch (err) {
      if (!err.status) {
        const q = readQ(); q.push(payload); writeQ(q); showQueue();
        success(payload, null, false, true);
      } else if (err.fields) {
        for (const [k, msg] of Object.entries(err.fields)) if ($('#' + k)) setErr($('#' + k), msg);
      } else {
        $('#formMsg').textContent = err.message;
      }
    } finally {
      btn.classList.remove('loading'); btn.disabled = false;
    }
  });

  /* ============================================ Confirmation */
  function success(p, ref, already, offline) {
    form.hidden = true;
    $('#success').hidden = false;
    const first = p.prenoms.split(' ')[0];
    $('#okTitle').textContent = already ? `Re-bonjour ${first}` : `Merci ${first}`;
    $('#okText').textContent = offline
      ? 'Connexion momentanément indisponible : votre inscription est enregistrée sur cet appareil et sera envoyée automatiquement.'
      : already ? 'Vous êtes déjà enregistré(e). Ravi de vous revoir sur notre stand.'
        : "Votre inscription est confirmée. Bienvenue sur le stand de la Côte d'Ivoire.";
    $('.ref').hidden = !ref;
    $('#okRef').textContent = ref || '';
    scrollTo({ top: 0, behavior: 'smooth' });
  }
  $('#againBtn').addEventListener('click', () => {
    form.reset();
    otherWrap.hidden = true;
    $$('.field').forEach((f) => { f.classList.remove('invalid'); $('.err', f).textContent = ''; });
    $('#success').hidden = true; form.hidden = false;
  });
})();
