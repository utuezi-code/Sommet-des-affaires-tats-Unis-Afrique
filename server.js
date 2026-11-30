'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const QRCode = require('qrcode');
const Store = require('./lib/store');
const { toExcel, toPdf, toCsv, tally } = require('./lib/export');

// Chargement minimal d'un fichier .env (sans dépendance)
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const PORT = Number(process.env.PORT) || 3000;
const PROD = process.env.NODE_ENV === 'production';
let ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
if (!ADMIN_PASSWORD) {
  if (PROD) {
    console.error('ADMIN_PASSWORD doit être défini en production.');
    process.exit(1);
  }
  ADMIN_PASSWORD = 'admin-civ-2026';
  console.warn('⚠  ADMIN_PASSWORD non défini — mot de passe de développement : admin-civ-2026');
}
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_HOURS = 12;

const store = new Store(process.env.DATA_DIR || path.join(__dirname, 'data'));
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '20kb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

/* ------------------------------------------------------------ helpers */
const hits = new Map();
function rateLimit(max, windowMs) {
  return (req, res, next) => {
    const key = req.ip + req.path;
    const now = Date.now();
    const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
    arr.push(now);
    hits.set(key, arr);
    if (arr.length > max) return res.status(429).json({ error: 'Trop de requêtes, réessayez dans un instant.' });
    next();
  };
}

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001F\u007F<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TEL_RE = /^\+?[0-9 ().-]{6,22}$/;

function validate(body) {
  const d = {
    nom: clean(body.nom, 80).toUpperCase(),
    prenoms: clean(body.prenoms, 120),
    pays: clean(body.pays, 80),
    secteur: clean(body.secteur, 120),
    fonction: clean(body.fonction, 120),
    email: clean(body.email, 160).toLowerCase(),
    tel: clean(body.tel, 30),
  };
  const errors = {};
  for (const [k, v] of Object.entries(d)) if (!v) errors[k] = 'Champ obligatoire';
  if (d.email && !EMAIL_RE.test(d.email)) errors.email = 'Adresse e-mail invalide';
  if (d.tel && !TEL_RE.test(d.tel)) errors.tel = 'Numéro de téléphone invalide';
  return { data: d, errors };
}

function sign(payload) {
  return crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
}
function makeToken() {
  const exp = String(Date.now() + SESSION_HOURS * 3600e3);
  return exp + '.' + sign(exp);
}
function checkToken(tok) {
  if (!tok) return false;
  const [exp, sig] = tok.split('.');
  if (!exp || !sig) return false;
  const good = sign(exp);
  if (good.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return false;
  return Number(exp) > Date.now();
}
function readCookie(req, name) {
  const m = (req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : null;
}
function requireAdmin(req, res, next) {
  if (checkToken(readCookie(req, 'civ_admin'))) return next();
  res.status(401).json({ error: 'Non autorisé' });
}

function filtered(req) {
  const q = clean(req.query.q, 100).toLowerCase();
  const all = store.all();
  if (!q) return all;
  return all.filter((i) =>
    [i.ref, i.nom, i.prenoms, i.pays, i.secteur, i.fonction, i.email, i.tel].join(' ').toLowerCase().includes(q));
}

/* ---------------------------------------------------------- API public */
app.get('/api/stats/public', (req, res) => {
  res.json({ total: store.count(), pays: new Set(store.items.map((i) => i.pays)).size });
});

app.post('/api/register', rateLimit(30, 60e3), async (req, res) => {
  if (req.body && req.body.website) return res.json({ ok: true, ref: 'CIV-0000' }); // pot de miel anti-robot
  const { data, errors } = validate(req.body || {});
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Formulaire incomplet', fields: errors });
  const existing = store.findByEmail(data.email);
  if (existing) return res.json({ ok: true, already: true, ref: existing.ref, prenoms: existing.prenoms, nom: existing.nom });
  const item = await store.add(data);
  res.status(201).json({ ok: true, ref: item.ref, prenoms: item.prenoms, nom: item.nom });
});

/* ----------------------------------------------------------- API admin */
app.post('/api/admin/login', rateLimit(8, 5 * 60e3), (req, res) => {
  const pwd = String((req.body && req.body.password) || '');
  const a = crypto.createHash('sha256').update(pwd).digest();
  const b = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest();
  if (!crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Mot de passe incorrect' });
  res.setHeader('Set-Cookie',
    `civ_admin=${makeToken()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_HOURS * 3600}${req.secure ? '; Secure' : ''}`);
  res.json({ ok: true });
});

app.post('/api/admin/logout', (req, res) => {
  res.setHeader('Set-Cookie', 'civ_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/admin/registrations', requireAdmin, (req, res) => {
  const items = store.all();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Indian/Mauritius' }).format(new Date());
  const dayOf = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Indian/Mauritius' }).format(new Date(iso));
  res.json({
    items,
    stats: {
      total: items.length,
      today: items.filter((i) => dayOf(i.createdAt) === today).length,
      pays: tally(items, 'pays'),
      secteurs: tally(items, 'secteur'),
    },
  });
});

app.delete('/api/admin/registrations/:id', requireAdmin, async (req, res) => {
  const ok = await store.remove(req.params.id);
  res.status(ok ? 200 : 404).json({ ok });
});

const fileStamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');

app.get('/api/admin/export.xlsx', requireAdmin, async (req, res) => {
  const buf = await toExcel(filtered(req));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="inscriptions-stand-civ-${fileStamp()}.xlsx"`);
  res.send(Buffer.from(buf));
});

app.get('/api/admin/export.pdf', requireAdmin, (req, res) => {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="inscriptions-stand-civ-${fileStamp()}.pdf"`);
  toPdf(filtered(req), res);
});

app.get('/api/admin/export.csv', requireAdmin, (req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="inscriptions-stand-civ-${fileStamp()}.csv"`);
  res.send(toCsv(filtered(req)));
});

function qrTarget(req) {
  try {
    const u = new URL(String(req.query.u || ''));
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
  } catch { /* adresse invalide */ }
  return `${req.protocol}://${req.get('host')}/`;
}
app.get('/api/admin/qr.png', requireAdmin, async (req, res) => {
  res.type('png').send(await QRCode.toBuffer(qrTarget(req), { width: 1200, margin: 2, errorCorrectionLevel: 'M' }));
});
app.get('/api/admin/qr.svg', requireAdmin, async (req, res) => {
  res.type('image/svg+xml').send(await QRCode.toString(qrTarget(req), { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }));
});

/* -------------------------------------------------------------- static */
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public/admin/index.html')));

app.listen(PORT, () => {
  console.log(`\n  Stand Côte d'Ivoire — plateforme d'inscription`);
  console.log(`  ➜ Formulaire : http://localhost:${PORT}/`);
  console.log(`  ➜ Admin      : http://localhost:${PORT}/admin\n`);
});
