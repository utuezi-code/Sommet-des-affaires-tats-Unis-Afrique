(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const form = $('#form');
  const slides = $$('.slide');
  const keys = slides.map((s) => s.dataset.key);
  const QUESTIONS = keys.filter((k) => k !== 'welcome' && k !== 'done').length;
  const slideOf = (k) => slides[keys.indexOf(k)];
  let cur = 0;
  let busy = false;

  /* ============================================ Navigation */
  function go(i) {
    i = Math.max(0, Math.min(slides.length - 1, i));
    cur = i;
    slides.forEach((s, k) => {
      s.classList.toggle('active', k === i);
      s.classList.toggle('before', k < i);
      s.inert = k !== i;
    });
    const key = keys[i];
    $('#bar').style.width = key === 'done' ? '100%' : `${(Math.max(0, i - 1) / QUESTIONS) * 100}%`;
    $('#arrows').hidden = key === 'welcome' || key === 'done';
    document.body.classList.toggle('on-welcome', key === 'welcome');
    $('#upBtn').disabled = i <= 1;
    const f = $('.answer:not([hidden])', slides[i]);
    if (f) f.focus({ preventScroll: true });
    else if (document.activeElement) document.activeElement.blur();
    slides[i].scrollTop = 0;
    if (key === 'pays') renderCountries();
  }

  function next() {
    if (busy) return;
    const key = keys[cur];
    if (key === 'done') return;
    if (key !== 'welcome' && !validate(key)) return;
    if (key === 'tel') return submit();
    go(cur + 1);
  }

  $$('[data-next]').forEach((b) => b.addEventListener('click', next));
  $('#downBtn').addEventListener('click', next);
  $('#upBtn').addEventListener('click', () => go(cur - 1));
  form.addEventListener('submit', (e) => { e.preventDefault(); next(); });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.defaultPrevented) return;
    if (e.target.matches('button') && !e.target.matches('[data-next], #submitBtn')) return;
    e.preventDefault();
    next();
  });

  /* ============================================ Validation */
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const TEL_RE = /^\+?[0-9 ().-]{6,22}$/;
  function showErr(key, msg) {
    const e = $('.err', slideOf(key));
    e.textContent = '';
    if (msg) requestAnimationFrame(() => { e.textContent = msg; });
  }
  function validate(key) {
    let msg = '';
    const val = (id) => $('#' + id).value.trim();
    if (key === 'secteur') {
      if (!secteur) msg = 'Veuillez choisir une option';
      else if (secteur === 'Autre' && !val('secteurAutre')) msg = 'Veuillez préciser votre secteur';
    } else {
      const v = val(key);
      if (!v) msg = 'Veuillez remplir ce champ';
      else if (key === 'email' && !EMAIL_RE.test(v)) msg = "Cette adresse e-mail ne semble pas valide";
      else if (key === 'tel' && !TEL_RE.test(v)) msg = 'Ce numéro ne semble pas valide';
    }
    showErr(key, msg);
    return !msg;
  }
  $$('.answer').forEach((i) => i.addEventListener('input', () => {
    const key = i.closest('.slide').dataset.key;
    showErr(key, '');
  }));

  // Personnalisation avec le prénom
  $('#prenoms').addEventListener('input', () => {
    const p = $('#prenoms').value.trim().split(/\s+/)[0];
    $('.hello', slideOf('pays')).textContent = p ? `Ravi de vous rencontrer, ${p}.` : '';
  });

  /* ============================================ Pays */
  const PAYS = window.CIV_PAYS || [];
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const paysIn = $('#pays'), paysList = $('#paysList');
  let shown = [], active = 0;
  function renderCountries() {
    const q = norm(paysIn.value.trim());
    shown = (q ? PAYS.filter((p) => norm(p).includes(q)).sort((a, b) => norm(a).indexOf(q) - norm(b).indexOf(q)) : PAYS).slice(0, 40);
    active = 0;
    paysList.innerHTML = shown.map((p, i) => {
      let label = esc(p);
      if (q) { const k = norm(p).indexOf(q); label = esc(p.slice(0, k)) + '<mark>' + esc(p.slice(k, k + q.length)) + '</mark>' + esc(p.slice(k + q.length)); }
      return `<li><button type="button" class="choice" role="option" tabindex="-1" data-v="${esc(p)}" aria-selected="${!!q && i === 0}">${label}</button></li>`;
    }).join('');
  }
  function setActive(i) {
    const items = $$('.choice', paysList); if (!items.length) return;
    active = (i + items.length) % items.length;
    items.forEach((b, k) => b.setAttribute('aria-selected', k === active));
    items[active].scrollIntoView({ block: 'nearest' });
  }
  function pickCountry(v, btn) {
    paysIn.value = v;
    showErr('pays', '');
    renderCountries();
    const b = btn && btn.isConnected ? btn : $('.choice', paysList);
    if (b) { b.setAttribute('aria-checked', 'true'); b.classList.add('blink'); }
    busy = true;
    setTimeout(() => { busy = false; go(keys.indexOf('pays') + 1); }, 450);
  }
  paysIn.addEventListener('input', renderCountries);
  paysIn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
    else if (e.key === 'Enter' && shown.length && paysIn.value.trim()) {
      const exact = shown.find((p) => norm(p) === norm(paysIn.value.trim()));
      if (!exact) { e.preventDefault(); pickCountry(shown[active]); }
    }
  });
  paysList.addEventListener('click', (e) => {
    const b = e.target.closest('.choice'); if (b) pickCountry(b.dataset.v, b);
  });

  /* ============================================ Secteurs (A, B, C…) */
  const sectors = window.CIV_SECTEURS || [];
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const secWrap = $('#sectors'), otherIn = $('#secteurAutre');
  let secteur = '';
  secWrap.innerHTML = sectors.map((s, i) =>
    `<button type="button" class="choice" role="radio" aria-checked="false" data-v="${esc(s)}"><span class="key">${LETTERS[i]}</span><span>${esc(s)}</span><svg class="tick" viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg></button>`).join('');
  function pickSector(b) {
    secteur = b.dataset.v;
    $$('.choice', secWrap).forEach((x) => x.setAttribute('aria-checked', x === b));
    showErr('secteur', '');
    b.classList.remove('blink'); void b.offsetWidth; b.classList.add('blink');
    otherIn.hidden = secteur !== 'Autre';
    if (secteur === 'Autre') { otherIn.focus(); otherIn.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    busy = true;
    setTimeout(() => { busy = false; go(keys.indexOf('secteur') + 1); }, 600);
  }
  secWrap.addEventListener('click', (e) => { const b = e.target.closest('.choice'); if (b) pickSector(b); });
  document.addEventListener('keydown', (e) => {
    if (keys[cur] !== 'secteur' || e.target === otherIn || e.metaKey || e.ctrlKey || e.altKey) return;
    const i = LETTERS.indexOf(e.key.toUpperCase());
    if (e.key.length === 1 && i >= 0 && i < sectors.length) pickSector($$('.choice', secWrap)[i]);
  });

  /* ============================================ Envoi + file hors ligne */
  const QKEY = 'civ_pending_v1';
  const readQ = () => { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch { return []; } };
  const writeQ = (q) => { try { localStorage.setItem(QKEY, JSON.stringify(q)); } catch { /* indisponible */ } };
  function showQueue() {
    const n = readQ().length;
    $('#netStatus').hidden = !n;
    $('#netStatus').textContent = `${n} inscription(s) en attente d'envoi…`;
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

  async function submit() {
    const v = (id) => $('#' + id).value.trim();
    const payload = {
      nom: v('nom'), prenoms: v('prenoms'), pays: v('pays'),
      secteur: secteur === 'Autre' ? `Autre : ${v('secteurAutre')}` : secteur,
      fonction: v('fonction'), email: v('email'), tel: v('tel'),
      website: form.website.value,
    };
    const btn = $('#submitBtn');
    busy = true; btn.classList.add('loading');
    try {
      const d = await post(payload);
      done(payload, d.ref, d.already);
    } catch (err) {
      if (!err.status) {
        const q = readQ(); q.push(payload); writeQ(q); showQueue();
        done(payload, null, false, true);
      } else if (err.fields) {
        const first = keys.find((k) => err.fields[k]);
        go(keys.indexOf(first));
        showErr(first, err.fields[first]);
      } else {
        showErr('tel', err.message);
      }
    } finally {
      busy = false; btn.classList.remove('loading');
    }
  }

  function done(p, ref, already, offline) {
    const first = p.prenoms.split(/\s+/)[0];
    $('#okTitle').textContent = already ? `Re-bonjour ${first} !` : `Merci ${first} !`;
    $('#okText').textContent = offline
      ? 'Connexion momentanément indisponible : votre inscription est gardée sur cet appareil et sera envoyée automatiquement.'
      : already ? 'Vous étiez déjà inscrit(e). Ravi de vous revoir sur notre stand.'
        : "Votre inscription est confirmée. Bienvenue sur le stand de la Côte d'Ivoire.";
    $('#okRefBox').hidden = !ref;
    $('#okRef').textContent = ref || '';
    go(keys.indexOf('done'));
  }

  $('#againBtn').addEventListener('click', () => {
    form.reset();
    secteur = ''; otherIn.hidden = true;
    $$('.choice', secWrap).forEach((x) => x.setAttribute('aria-checked', 'false'));
    $$('.err').forEach((e) => { e.textContent = ''; });
    $('.hello', slideOf('pays')).textContent = '';
    go(0);
  });

  /* ============================================ Logos partenaires */
  const LOGOS = window.CIV_LOGOS || [];
  if (LOGOS.length) {
    const one = LOGOS.map((l) => `<img src="${esc(l.src)}" alt="${esc(l.alt)}" title="${esc(l.alt)}" loading="eager" decoding="async" />`).join('');
    const track = $('#logos');
    // deux copies identiques → boucle continue sans saut
    track.innerHTML = `<div class="marquee-set">${one}</div><div class="marquee-set" aria-hidden="true">${one}</div>`;
    track.style.setProperty('--dur', `${Math.max(20, LOGOS.length * 5)}s`);
    $('#partners').hidden = false;
    // équilibre visuel : les logos carrés ou hauts sont un peu agrandis
    $$('img', track).forEach((img) => {
      const fit = () => {
        const ratio = img.naturalWidth / img.naturalHeight || 3;
        img.style.setProperty('--s', Math.min(1.8, Math.max(1, Math.sqrt(3 / ratio))).toFixed(2));
      };
      if (img.complete) fit(); else img.addEventListener('load', fit, { once: true });
    });
  }

  go(0);
})();
