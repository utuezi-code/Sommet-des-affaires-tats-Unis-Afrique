'use strict';
/**
 * Application Express (API). Utilisée :
 *  - en local par server.js (qui ajoute les fichiers statiques et écoute un port) ;
 *  - sur Vercel par api/index.js (les fichiers de public/ sont servis directement par Vercel).
 */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
// Bibliothèques lourdes (PDF, Excel, QR) chargées seulement au moment d'un export :
// un problème avec l'une d'elles ne peut pas empêcher l'inscription ni la connexion admin.
const exporter = () => require('./export');
const qrcode = () => require('qrcode');

function tally(items, key) {
  const m = new Map();
  for (const i of items) m.set(i[key], (m.get(i[key]) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

// Chargement minimal d'un fichier .env en local (sans dépendance)
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const PROD = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;
const DB_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';

let ADMIN_PASSWORD = (process.env.ADMIN_PASSWORD || '').trim();
if (!ADMIN_PASSWORD && !PROD) {
  ADMIN_PASSWORD = 'admin-civ-2026';
  console.warn('⚠  ADMIN_PASSWORD non défini — mot de passe de développement : admin-civ-2026');
}
// Le secret doit être identique sur toutes les instances serverless : à défaut de SESSION_SECRET,
// on le dérive du mot de passe admin (changer le mot de passe déconnecte donc toutes les sessions).
const SECRET = process.env.SESSION_SECRET
  || crypto.createHash('sha256').update('civ-session:' + ADMIN_PASSWORD).digest('hex');
const SESSION_HOURS = 12;

/* ------------------------------------------------------------ stockage */
let store = null;
function getStore() {
  if (store) return store;
  if (DB_URL) {
    const PgStore = require('./store-pg');
    store = new PgStore(DB_URL);
  } else if (process.env.VERCEL) {
    const err = new Error("Base de données non configurée : ajoutez une base Postgres (Neon) au projet Vercel.");
    err.status = 503;
    throw err;
  } else {
    const FileStore = require('./store');
    store = new FileStore(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
  }
  return store;
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '20kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
});

/* ------------------------------------------------------------ helpers */
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const hits = new Map(); // limite indicative (par instance)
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

const sign = (payload) => crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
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
  if (ADMIN_PASSWORD && checkToken(readCookie(req, 'civ_admin'))) return next();
  res.status(401).json({ error: 'Non autorisé' });
}

async function filtered(req) {
  const q = clean(req.query.q, 100).toLowerCase();
  const all = await getStore().all();
  if (!q) return all;
  return all.filter((i) =>
    [i.ref, i.nom, i.prenoms, i.pays, i.secteur, i.fonction, i.email, i.tel].join(' ').toLowerCase().includes(q));
}

/* ---------------------------------------------------------- diagnostic */
// Ouvrir /api/health dans un navigateur : indique si la configuration est complète.
app.get('/api/health', h(async (req, res) => {
  const out = {
    ok: true,
    version: (process.env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 7),
    stockage: DB_URL ? 'postgres' : process.env.VERCEL ? 'MANQUANT (ajoutez Neon dans Storage)' : 'fichier local',
    motDePasseAdmin: ADMIN_PASSWORD ? 'configuré' : 'MANQUANT (ajoutez ADMIN_PASSWORD)',
    base: 'non testée',
  };
  if (DB_URL) {
    try { await getStore().publicStats(); out.base = 'connectée'; }
    catch (err) { out.ok = false; out.base = 'ERREUR : ' + err.message; }
  }
  if (!ADMIN_PASSWORD || (!DB_URL && process.env.VERCEL)) out.ok = false;
  res.status(out.ok ? 200 : 503).json(out);
}));

/* ---------------------------------------------------------- API public */
app.get('/api/stats/public', h(async (req, res) => {
  res.json(await getStore().publicStats());
}));

app.post('/api/register', rateLimit(30, 60e3), h(async (req, res) => {
  if (req.body && req.body.website) return res.json({ ok: true, ref: 'CIV-0000' }); // pot de miel anti-robot
  const { data, errors } = validate(req.body || {});
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Formulaire incomplet', fields: errors });
  const { item, already } = await getStore().add(data);
  res.status(already ? 200 : 201).json({ ok: true, already, ref: item.ref, prenoms: item.prenoms, nom: item.nom });
}));

/* ----------------------------------------------------------- API admin */
app.post('/api/admin/login', rateLimit(8, 5 * 60e3), (req, res) => {
  if (!ADMIN_PASSWORD) {
    return res.status(503).json({ error: "ADMIN_PASSWORD n'est pas configuré sur le serveur." });
  }
  const pwd = String((req.body && req.body.password) || '').trim();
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

app.get('/api/admin/registrations', requireAdmin, h(async (req, res) => {
  const items = await getStore().all();
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Indian/Mauritius' });
  const today = fmt.format(new Date());
  res.json({
    items,
    stats: {
      total: items.length,
      today: items.filter((i) => fmt.format(new Date(i.createdAt)) === today).length,
      pays: tally(items, 'pays'),
      secteurs: tally(items, 'secteur'),
    },
  });
}));

app.delete('/api/admin/registrations/:id', requireAdmin, h(async (req, res) => {
  const ok = await getStore().remove(req.params.id);
  res.status(ok ? 200 : 404).json({ ok });
}));

const fileStamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');

app.get('/api/admin/export.xlsx', requireAdmin, h(async (req, res) => {
  const buf = await exporter().toExcel(await filtered(req));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="inscriptions-stand-civ-${fileStamp()}.xlsx"`);
  res.send(Buffer.from(buf));
}));

app.get('/api/admin/export.pdf', requireAdmin, h(async (req, res) => {
  const items = await filtered(req);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="inscriptions-stand-civ-${fileStamp()}.pdf"`);
  exporter().toPdf(items, res);
}));

app.get('/api/admin/export.csv', requireAdmin, h(async (req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="inscriptions-stand-civ-${fileStamp()}.csv"`);
  res.send(exporter().toCsv(await filtered(req)));
}));

function qrTarget(req) {
  try {
    const u = new URL(String(req.query.u || ''));
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
  } catch { /* adresse invalide */ }
  return `${req.protocol}://${req.get('host')}/`;
}
app.get('/api/admin/qr.png', requireAdmin, h(async (req, res) => {
  res.type('png').send(await qrcode().toBuffer(qrTarget(req), { width: 1200, margin: 2, errorCorrectionLevel: 'M' }));
}));
app.get('/api/admin/qr.svg', requireAdmin, h(async (req, res) => {
  res.type('image/svg+xml').send(await qrcode().toString(qrTarget(req), { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }));
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Introuvable' }));

// Erreurs : réponse JSON propre, détail dans les logs
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[api]', err);
  if (res.headersSent) return res.end();
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Erreur serveur, réessayez dans un instant.' });
});

module.exports = app;
