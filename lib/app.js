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

/* --------------------------------------------------------- configuration */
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
// il est dérivé du mot de passe admin (changer le mot de passe déconnecte donc toutes les sessions).
const SECRET = process.env.SESSION_SECRET
  || crypto.createHash('sha256').update('civ-session:' + ADMIN_PASSWORD).digest('hex');
const SESSION_HOURS = 12;

// Limites anti-abus (par adresse IP). Généreuses pour l'inscription : au stand,
// tous les visiteurs peuvent partager la même connexion Wi-Fi.
const LIMITS = {
  login: { max: 10, windowSec: 15 * 60 },
  register: { max: 120, windowSec: 10 * 60 },
};

/* ------------------------------------------------------------ stockage */
let store = null;
function getStore() {
  if (store) return store;
  if (DB_URL) {
    const PgStore = require('./store-pg');
    store = new PgStore(DB_URL);
  } else if (process.env.VERCEL) {
    const err = new Error('Base de données non configurée : ajoutez une base Postgres (Neon) au projet Vercel.');
    err.status = 503;
    throw err;
  } else {
    const FileStore = require('./store');
    store = new FileStore(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
  }
  return store;
}

/* ------------------------------------------------------------ helpers */
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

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

function tally(items, key) {
  const m = new Map();
  for (const i of items) m.set(i[key], (m.get(i[key]) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

/**
 * Limite de requêtes par IP. Compteur partagé en base (efficace même avec plusieurs
 * instances serverless) ; repli en mémoire si la base est indisponible.
 */
const memHits = new Map();
function memHit(key, windowSec) {
  const now = Date.now();
  if (memHits.size > 5000) for (const [k, v] of memHits) if (v.reset < now) memHits.delete(k);
  const e = memHits.get(key);
  if (!e || e.reset < now) { memHits.set(key, { n: 1, reset: now + windowSec * 1000 }); return 1; }
  e.n += 1;
  return e.n;
}
async function clearLimit(name, req) {
  const key = `${name}:${req.ip}`;
  memHits.delete(key);
  try { const s = getStore(); if (s.clearHits) await s.clearHits(key); } catch { /* sans gravité */ }
}
function rateLimit(name) {
  const { max, windowSec } = LIMITS[name];
  return h(async (req, res, next) => {
    const key = `${name}:${req.ip}`;
    let n;
    try {
      const s = getStore();
      n = s.hit ? await s.hit(key, windowSec) : memHit(key, windowSec);
    } catch (err) {
      if (err.status !== 503) console.error('[rate-limit]', err.message);
      n = memHit(key, windowSec);
    }
    if (n > max) {
      res.setHeader('Retry-After', String(windowSec));
      return res.status(429).json({ error: 'Trop de tentatives. Réessayez dans quelques minutes.' });
    }
    next();
  });
}

/* ------------------------------------------------------------ session admin */
const COOKIE = (req) => (req.secure ? '__Host-civ_admin' : 'civ_admin');
const sign = (payload) => crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
function makeToken() {
  const payload = `${Date.now() + SESSION_HOURS * 3600e3}.${crypto.randomBytes(9).toString('base64url')}`;
  return `${payload}.${sign(payload)}`;
}
function checkToken(tok) {
  if (!tok) return false;
  const i = tok.lastIndexOf('.');
  if (i < 1) return false;
  const payload = tok.slice(0, i);
  const sig = Buffer.from(tok.slice(i + 1));
  const good = Buffer.from(sign(payload));
  if (good.length !== sig.length || !crypto.timingSafeEqual(good, sig)) return false;
  return Number(payload.split('.')[0]) > Date.now();
}
function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) { try { return decodeURIComponent(v.join('=')); } catch { return null; } }
  }
  return null;
}
const isAdmin = (req) => !!ADMIN_PASSWORD && checkToken(readCookie(req, COOKIE(req)));
function requireAdmin(req, res, next) {
  if (isAdmin(req)) return next();
  res.status(401).json({ error: 'Non autorisé' });
}
function setSessionCookie(req, res, value, maxAge) {
  res.setHeader('Set-Cookie',
    `${COOKIE(req)}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${req.secure ? '; Secure' : ''}`);
}

/* ------------------------------------------------------------ application */
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
});

// Anti-CSRF : toute requête qui modifie des données doit venir du site lui-même.
app.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  const origin = req.headers.origin;
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch { /* origine invalide */ }
    if (host !== (req.headers['x-forwarded-host'] || req.headers.host)) return res.status(403).json({ error: 'Origine non autorisée' });
  }
  next();
});

app.use(express.json({ limit: '20kb' }));

/* ---------------------------------------------------------- diagnostic */
// Public : uniquement « ok » et la version. Le détail n'est visible qu'une fois connecté à l'admin.
app.get('/api/health', h(async (req, res) => {
  const details = {
    stockage: DB_URL ? 'postgres' : process.env.VERCEL ? 'MANQUANT (ajoutez Neon dans Storage)' : 'fichier local',
    motDePasseAdmin: ADMIN_PASSWORD ? 'configuré' : 'MANQUANT (ajoutez ADMIN_PASSWORD)',
    secretSession: process.env.SESSION_SECRET ? 'configuré' : 'dérivé du mot de passe (SESSION_SECRET conseillé)',
    base: 'non testée',
  };
  let ok = !!ADMIN_PASSWORD && !(process.env.VERCEL && !DB_URL);
  if (DB_URL) {
    try { await getStore().ping(); details.base = 'connectée'; }
    catch (err) { ok = false; details.base = 'erreur'; console.error('[health]', err.message); }
  }
  const out = { ok, version: (process.env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 7) };
  if (isAdmin(req)) Object.assign(out, details);
  res.status(ok ? 200 : 503).json(out);
}));

/* ---------------------------------------------------------- API public */
app.post('/api/register', rateLimit('register'), h(async (req, res) => {
  if (req.body && req.body.website) return res.status(201).json({ ok: true, ref: 'CIV-0000' }); // pot de miel anti-robot
  const { data, errors } = validate(req.body || {});
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Formulaire incomplet', fields: errors });
  const { item, already } = await getStore().add(data);
  // Pour un e-mail déjà inscrit, aucune donnée de la fiche existante n'est renvoyée.
  if (already) return res.json({ ok: true, already: true });
  res.status(201).json({ ok: true, ref: item.ref });
}));

/* ----------------------------------------------------------- API admin */
app.post('/api/admin/login', rateLimit('login'), h(async (req, res) => {
  if (!ADMIN_PASSWORD) return res.status(503).json({ error: "ADMIN_PASSWORD n'est pas configuré sur le serveur." });
  const pwd = String((req.body && req.body.password) || '').trim();
  const a = crypto.createHash('sha256').update(pwd).digest();
  const b = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest();
  if (!crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Mot de passe incorrect' });
  await clearLimit('login', req); // seuls les échecs comptent dans la limite
  setSessionCookie(req, res, makeToken(), SESSION_HOURS * 3600);
  res.json({ ok: true });
}));

app.post('/api/admin/logout', (req, res) => {
  setSessionCookie(req, res, '', 0);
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

async function filtered(req) {
  const q = clean(req.query.q, 100).toLowerCase();
  const all = await getStore().all();
  if (!q) return all;
  return all.filter((i) =>
    [i.ref, i.nom, i.prenoms, i.pays, i.secteur, i.fonction, i.email, i.tel].join(' ').toLowerCase().includes(q));
}
const fileStamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const attachment = (res, ext) =>
  res.setHeader('Content-Disposition', `attachment; filename="inscriptions-stand-civ-${fileStamp()}.${ext}"`);

app.get('/api/admin/export.xlsx', requireAdmin, h(async (req, res) => {
  const buf = await exporter().toExcel(await filtered(req));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  attachment(res, 'xlsx');
  res.send(Buffer.from(buf));
}));

app.get('/api/admin/export.pdf', requireAdmin, h(async (req, res) => {
  const items = await filtered(req);
  res.setHeader('Content-Type', 'application/pdf');
  attachment(res, 'pdf');
  exporter().toPdf(items, res);
}));

app.get('/api/admin/export.csv', requireAdmin, h(async (req, res) => {
  const csv = exporter().toCsv(await filtered(req));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  attachment(res, 'csv');
  res.send(csv);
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

// Erreurs : réponse JSON propre, détail uniquement dans les logs
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error('[api]', err);
  if (res.headersSent) return res.end();
  const message = status === 503 ? err.message
    : status === 413 ? 'Requête trop volumineuse'
      : status === 400 ? 'Requête invalide'
        : status < 500 ? (err.expose ? err.message : 'Requête invalide')
          : 'Erreur serveur, réessayez dans un instant.';
  res.status(status).json({ error: message });
});

module.exports = app;
