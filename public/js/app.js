(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  /* ============================================ Langue (anglais par défaut) */
  const DICT = window.CIV_I18N || {};
  const LKEY = 'civ_lang';
  let lang = 'en';
  try { const saved = localStorage.getItem(LKEY); if (saved && DICT[saved]) lang = saved; } catch { /* indisponible */ }
  const t = (key, vars = {}) => (DICT[lang][key] ?? DICT.en[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  const idx = () => (lang === 'fr' ? 0 : 1); // index dans les paires [fr, en]

  function applyLang() {
    document.documentElement.lang = lang;
    document.title = t('meta.title');
    $$('[data-i18n]').forEach((el) => { el.innerHTML = t(el.dataset.i18n); });
    $$('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
    $$('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
    $$('[data-i18n-alt]').forEach((el) => { el.alt = t(el.dataset.i18nAlt); });
    $$('.lang button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.lang === lang));
    renderSectors();
    // le pays déjà saisi est affiché dans la nouvelle langue
    const c = findCountry(paysIn.value);
    if (c) paysIn.value = c[idx()];
    if (keys[cur] === 'pays') renderCountries();
    updateHello();
    $$('.err').forEach((e) => { if (e.dataset.key) e.textContent = t(e.dataset.key); });
    if (lastDone) renderDone();
    showQueue();
  }
  $$('.lang button').forEach((b) => b.addEventListener('click', () => {
    lang = b.dataset.lang;
    try { localStorage.setItem(LKEY, lang); } catch { /* indisponible */ }
    applyLang();
    const f = $('.slide.active .answer:not([hidden])');
    if (f) f.focus({ preventScroll: true });
  }));

  /* ============================================ Navigation */
  const form = $('#form');
  const slides = $$('.slide');
  const keys = slides.map((s) => s.dataset.key);
  const QUESTIONS = keys.filter((k) => k !== 'welcome' && k !== 'done').length;
  const slideOf = (k) => slides[keys.indexOf(k)];
  let cur = 0;
  let busy = false;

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
  function showErr(key, msgKey) {
    const e = $('.err', slideOf(key));
    e.textContent = '';
    e.dataset.key = msgKey || '';
    if (msgKey) requestAnimationFrame(() => { e.textContent = t(msgKey); });
  }
  function validate(key) {
    let msg = '';
    const val = (id) => $('#' + id).value.trim();
    if (key === 'secteur') {
      if (!secteur) msg = 'err.choose';
      else if (secteur === OTHER && !val('secteurAutre')) msg = 'err.other';
    } else {
      const v = val(key);
      if (!v) msg = 'err.required';
      else if (key === 'email' && !EMAIL_RE.test(v)) msg = 'err.email';
      else if (key === 'tel' && !TEL_RE.test(v)) msg = 'err.tel';
    }
    showErr(key, msg);
    return !msg;
  }
  $$('.answer').forEach((i) => i.addEventListener('input', () => showErr(i.closest('.slide').dataset.key, '')));

  // Personnalisation avec le prénom
  function updateHello() {
    const p = $('#prenoms').value.trim().split(/\s+/)[0];
    $('.hello', slideOf('pays')).textContent = p ? t('hello', { name: p }) : '';
  }
  $('#prenoms').addEventListener('input', updateHello);

  /* ============================================ Pays (recherche FR + EN) */
  const PAYS = window.CIV_PAYS || [];
  const paysIn = $('#pays'), paysList = $('#paysList');
  let shown = [], active = 0;
  const findCountry = (v) => { const n = norm(v.trim()); return n ? PAYS.find((p) => norm(p[0]) === n || norm(p[1]) === n) : null; };
  function renderCountries() {
    const q = norm(paysIn.value.trim());
    const i = idx();
    const score = (p) => { const a = norm(p[i]).indexOf(q); return a >= 0 ? a : 100 + norm(p[1 - i]).indexOf(q); };
    shown = (q ? PAYS.filter((p) => norm(p[0]).includes(q) || norm(p[1]).includes(q)).sort((a, b) => score(a) - score(b)) : PAYS).slice(0, 40);
    active = 0;
    paysList.innerHTML = shown.map((p, k) => {
      const name = p[i];
      let label = esc(name);
      const at = q ? norm(name).indexOf(q) : -1;
      if (at >= 0) label = esc(name.slice(0, at)) + '<mark>' + esc(name.slice(at, at + q.length)) + '</mark>' + esc(name.slice(at + q.length));
      return `<li><button type="button" class="choice" role="option" tabindex="-1" data-v="${esc(name)}" aria-selected="${!!q && k === 0}"><span>${label}</span></button></li>`;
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
    else if (e.key === 'Enter' && shown.length && paysIn.value.trim() && !findCountry(paysIn.value)) {
      e.preventDefault(); pickCountry(shown[active][idx()]);
    }
  });
  paysList.addEventListener('click', (e) => {
    const b = e.target.closest('.choice'); if (b) pickCountry(b.dataset.v, b);
  });

  /* ============================================ Secteurs (A, B, C…) */
  const SECTORS = window.CIV_SECTEURS || [];
  const OTHER = 'Autre';
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const secWrap = $('#sectors'), otherIn = $('#secteurAutre');
  let secteur = ''; // valeur enregistrée (libellé français)
  function renderSectors() {
    secWrap.innerHTML = SECTORS.map((s, i) =>
      `<button type="button" class="choice" role="radio" aria-checked="${s[0] === secteur}" data-v="${esc(s[0])}"><span class="key">${LETTERS[i]}</span><span>${esc(s[idx()])}</span><svg class="tick" viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg></button>`).join('');
  }
  function pickSector(b) {
    secteur = b.dataset.v;
    $$('.choice', secWrap).forEach((x) => x.setAttribute('aria-checked', x === b));
    showErr('secteur', '');
    b.classList.remove('blink'); void b.offsetWidth; b.classList.add('blink');
    otherIn.hidden = secteur !== OTHER;
    if (secteur === OTHER) { otherIn.focus(); otherIn.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    busy = true;
    setTimeout(() => { busy = false; go(keys.indexOf('secteur') + 1); }, 600);
  }
  secWrap.addEventListener('click', (e) => { const b = e.target.closest('.choice'); if (b) pickSector(b); });
  document.addEventListener('keydown', (e) => {
    if (keys[cur] !== 'secteur' || e.target === otherIn || e.metaKey || e.ctrlKey || e.altKey) return;
    const i = LETTERS.indexOf(e.key.toUpperCase());
    if (e.key.length === 1 && i >= 0 && i < SECTORS.length) pickSector($$('.choice', secWrap)[i]);
  });

  /* ============================================ Envoi + file hors ligne */
  const QKEY = 'civ_pending_v1';
  const readQ = () => { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch { return []; } };
  const writeQ = (q) => { try { localStorage.setItem(QKEY, JSON.stringify(q)); } catch { /* indisponible */ } };
  function showQueue() {
    const n = readQ().length;
    $('#netStatus').hidden = !n;
    $('#netStatus').textContent = t('queue', { n });
  }
  async function post(payload) {
    const r = await fetch('/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const err = new Error(d.error || 'Server error'); err.status = r.status; err.fields = d.fields; throw err; }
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
  setInterval(flushQueue, 15000); addEventListener('online', flushQueue);

  async function submit() {
    const v = (id) => $('#' + id).value.trim();
    const c = findCountry(v('pays'));
    const payload = {
      nom: v('nom'), prenoms: v('prenoms'),
      pays: c ? c[0] : v('pays'), // enregistré en français pour des statistiques homogènes
      secteur: secteur === OTHER ? `Autre : ${v('secteurAutre')}` : secteur,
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
        showErr(first, first === 'email' ? 'err.email' : first === 'tel' ? 'err.tel' : 'err.required');
      } else {
        showErr('tel', 'err.server');
      }
    } finally {
      busy = false; btn.classList.remove('loading');
    }
  }

  let lastDone = null;
  function renderDone() {
    const { p, ref, already, offline } = lastDone;
    const name = p.prenoms.split(/\s+/)[0];
    $('#okTitle').textContent = t(already ? 'done.again' : 'done.title', { name });
    $('#okText').textContent = t(offline ? 'done.offline' : already ? 'done.already' : 'done.text');
    $('#okRefBox').hidden = !ref;
    $('#okRef').textContent = ref || '';
  }
  function done(p, ref, already, offline) {
    lastDone = { p, ref, already, offline };
    renderDone();
    go(keys.indexOf('done'));
  }

  $('#againBtn').addEventListener('click', () => {
    form.reset();
    secteur = ''; otherIn.hidden = true; lastDone = null;
    renderSectors();
    $$('.err').forEach((e) => { e.textContent = ''; e.dataset.key = ''; });
    updateHello();
    go(0);
  });

  /* ============================================ Logos partenaires */
  const LOGOS = window.CIV_LOGOS || [];
  if (LOGOS.length) {
    const one = LOGOS.map((l) => `<img src="${esc(l.src)}" alt="${esc(l.alt)}" title="${esc(l.alt)}" loading="eager" decoding="async" />`).join('');
    const track = $('#logos');
    // deux copies identiques → boucle continue sans saut
    track.innerHTML = `<div class="marquee-set">${one}</div><div class="marquee-set" aria-hidden="true">${one}</div>`;
    track.style.setProperty('--dur', `${Math.max(10, Math.round(LOGOS.length * 1.8))}s`);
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

  applyLang();
  flushQueue();
  go(0);
})();
