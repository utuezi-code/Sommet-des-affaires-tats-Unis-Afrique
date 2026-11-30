(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Indian/Mauritius', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

  let items = [];
  let known = null;
  let timer;

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(t._h); t._h = setTimeout(() => { t.hidden = true; }, 2600);
  }

  function countTo(el, to) {
    const from = +el.textContent || 0; if (from === to) return;
    const t0 = performance.now();
    (function s(t) { const k = Math.min(1, (t - t0) / 700); el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(s); })(t0);
  }

  function bars(el, data) {
    if (!data.length) { el.innerHTML = '<p class="none">Pas encore de données.</p>'; return; }
    const top = data.slice(0, 8), max = top[0][1];
    el.innerHTML = top.map(([n, v]) => `<div class="bar"><span class="n" title="${esc(n)}">${esc(n)}</span><div class="track"><div class="fill" data-w="${(v / max) * 100}"></div></div><span class="v">${v}</span></div>`).join('');
    requestAnimationFrame(() => el.querySelectorAll('.fill').forEach((f) => { f.style.width = f.dataset.w + '%'; }));
  }

  function render() {
    const q = $('#q').value.trim().toLowerCase();
    const list = q ? items.filter((i) => [i.ref, i.nom, i.prenoms, i.pays, i.secteur, i.fonction, i.email, i.tel].join(' ').toLowerCase().includes(q)) : items;
    $('#rows').innerHTML = list.map((i) => `
      <tr data-id="${esc(i.id)}" class="${known && !known.has(i.id) ? 'new' : ''}">
        <td class="ref">${esc(i.ref)}</td>
        <td class="date">${fmt.format(new Date(i.createdAt))}</td>
        <td class="nom">${esc(i.nom)}</td>
        <td>${esc(i.prenoms)}</td>
        <td>${esc(i.pays)}</td>
        <td>${esc(i.secteur)}</td>
        <td>${esc(i.fonction)}</td>
        <td><a href="mailto:${esc(i.email)}">${esc(i.email)}</a></td>
        <td><a href="tel:${esc(i.tel.replace(/[^+0-9]/g, ''))}">${esc(i.tel)}</a></td>
        <td><button class="del" title="Supprimer" aria-label="Supprimer ${esc(i.nom)}">✕</button></td>
      </tr>`).join('');
    $('#empty').hidden = list.length > 0;
    $('#count').textContent = q ? `${list.length} résultat(s) sur ${items.length}` : `${items.length} inscription(s)`;
    const qs = q ? '?q=' + encodeURIComponent(q) : '';
    $('#exXlsx').href = '/api/admin/export.xlsx' + qs;
    $('#exPdf').href = '/api/admin/export.pdf' + qs;
    $('#exCsv').href = '/api/admin/export.csv' + qs;
  }

  async function load() {
    try {
      const r = await fetch('/api/admin/registrations', { cache: 'no-store' });
      if (r.status === 401) return showLogin();
      const d = await r.json();
      const fresh = known && d.items.filter((i) => !known.has(i.id)).length;
      items = d.items;
      countTo($('#kTotal'), d.stats.total);
      countTo($('#kToday'), d.stats.today);
      countTo($('#kPays'), d.stats.pays.length);
      countTo($('#kSect'), d.stats.secteurs.length);
      bars($('#barsPays'), d.stats.pays);
      bars($('#barsSect'), d.stats.secteurs);
      render();
      known = new Set(items.map((i) => i.id));
      if (fresh) toast(`✨ ${fresh} nouvelle(s) inscription(s)`);
      $('#sync').classList.remove('err');
      $('#sync').lastChild.textContent = 'Synchronisé ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
      $('#sync').classList.add('err');
      $('#sync').lastChild.textContent = 'Hors ligne';
    }
  }

  function showLogin() {
    clearInterval(timer);
    $('#app').hidden = true; $('#login').hidden = false;
    setTimeout(() => $('#pwd').focus(), 50);
  }
  function showApp() {
    $('#login').hidden = true; $('#app').hidden = false;
    load(); clearInterval(timer); timer = setInterval(load, 10000);
  }

  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#loginMsg').textContent = '';
    const r = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('#pwd').value }) });
    if (r.ok) { $('#pwd').value = ''; showApp(); }
    else {
      const d = await r.json().catch(() => null);
      $('#loginMsg').textContent = d && d.error
        ? d.error
        : `Erreur ${r.status} : le serveur ne répond pas correctement. Ouvrez /api/health pour le diagnostic.`;
    }
  });

  $('#logout').addEventListener('click', async () => { await fetch('/api/admin/logout', { method: 'POST' }); known = null; showLogin(); });
  $('#q').addEventListener('input', render);

  $('#rows').addEventListener('click', async (e) => {
    const b = e.target.closest('.del'); if (!b) return;
    const tr = b.closest('tr');
    const it = items.find((i) => i.id === tr.dataset.id);
    if (!confirm(`Supprimer définitivement l'inscription ${it.ref} — ${it.prenoms} ${it.nom} ?`)) return;
    const r = await fetch('/api/admin/registrations/' + encodeURIComponent(it.id), { method: 'DELETE' });
    if (r.ok) { toast('Inscription supprimée'); load(); } else toast('Suppression impossible');
  });

  /* QR code */
  function qrRefresh() {
    const u = encodeURIComponent($('#qrUrl').value.trim());
    $('#qrImg').src = '/api/admin/qr.png?u=' + u;
    $('#qrPng').href = '/api/admin/qr.png?u=' + u;
    $('#qrSvg').href = '/api/admin/qr.svg?u=' + u;
  }
  $('#qrBtn').addEventListener('click', () => {
    if (!$('#qrUrl').value) $('#qrUrl').value = location.origin + '/';
    qrRefresh(); $('#qrModal').hidden = false;
  });
  $('#qrUrl').addEventListener('change', qrRefresh);
  $('#qrClose').addEventListener('click', () => { $('#qrModal').hidden = true; });
  $('#qrModal').addEventListener('click', (e) => { if (e.target.id === 'qrModal') $('#qrModal').hidden = true; });

  // Vérification de session au chargement
  fetch('/api/admin/registrations', { method: 'HEAD' }).then((r) => (r.ok ? showApp() : showLogin())).catch(showLogin);
})();
