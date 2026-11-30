'use strict';
/**
 * Stockage des inscriptions dans PostgreSQL (Neon, Vercel Postgres, Supabase…).
 * Utilisé automatiquement dès que DATABASE_URL (ou POSTGRES_URL) est défini.
 * La table est créée au premier appel.
 */
const { Pool } = require('pg');

const COLS = 'id, number, nom, prenoms, pays, secteur, fonction, email, tel, created_at';

function toItem(r) {
  return {
    id: r.id,
    number: r.number,
    ref: 'CIV-' + String(r.number).padStart(4, '0'),
    nom: r.nom,
    prenoms: r.prenoms,
    pays: r.pays,
    secteur: r.secteur,
    fonction: r.fonction,
    email: r.email,
    tel: r.tel,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

class PgStore {
  constructor(url) {
    // Un petit pool : en mode serverless chaque instance garde au plus quelques connexions.
    this.pool = new Pool({ connectionString: url, max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 10000 });
    // Neon ferme les connexions inactives : sans ce gestionnaire, l'erreur ferait planter la fonction.
    this.pool.on('error', (err) => console.error('[pg] connexion inactive fermée :', err.message));
    this._ready = null;
  }

  ready() {
    if (!this._ready) {
      this._ready = this.pool.query(`
        CREATE TABLE IF NOT EXISTS registrations (
          id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          number      serial UNIQUE,
          nom         text NOT NULL,
          prenoms     text NOT NULL,
          pays        text NOT NULL,
          secteur     text NOT NULL,
          fonction    text NOT NULL,
          email       text NOT NULL UNIQUE,
          tel         text NOT NULL,
          created_at  timestamptz NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS rate_limits (
          key       text PRIMARY KEY,
          hits      integer NOT NULL,
          reset_at  timestamptz NOT NULL
        );`).catch((err) => { this._ready = null; throw err; });
    }
    return this._ready;
  }

  async all() {
    await this.ready();
    const { rows } = await this.pool.query(`SELECT ${COLS} FROM registrations ORDER BY created_at DESC, number DESC`);
    return rows.map(toItem);
  }

  async clearHits(key) {
    await this.ready();
    await this.pool.query('DELETE FROM rate_limits WHERE key = $1', [String(key).slice(0, 200)]);
  }

  /** Vérifie que la base répond (diagnostic). */
  async ping() {
    await this.ready();
    await this.pool.query('SELECT 1');
  }

  /**
   * Compteur anti-abus partagé entre toutes les instances : incrémente `key`
   * et renvoie le nombre de requêtes dans la fenêtre courante.
   */
  async hit(key, windowSec) {
    await this.ready();
    const { rows } = await this.pool.query(
      `INSERT INTO rate_limits (key, hits, reset_at)
       VALUES ($1, 1, now() + make_interval(secs => $2))
       ON CONFLICT (key) DO UPDATE SET
         hits     = CASE WHEN rate_limits.reset_at < now() THEN 1 ELSE rate_limits.hits + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at < now() THEN now() + make_interval(secs => $2) ELSE rate_limits.reset_at END
       RETURNING hits`,
      [String(key).slice(0, 200), windowSec]);
    // Ménage occasionnel des compteurs expirés
    if (Math.random() < 0.02) this.pool.query('DELETE FROM rate_limits WHERE reset_at < now()').catch(() => {});
    return rows[0].hits;
  }

  async findByEmail(email) {
    await this.ready();
    const { rows } = await this.pool.query(`SELECT ${COLS} FROM registrations WHERE email = $1`, [String(email).toLowerCase()]);
    return rows[0] ? toItem(rows[0]) : null;
  }

  /** Ajoute une inscription. Si l'e-mail existe déjà, renvoie l'existante avec already = true. */
  async add(d) {
    await this.ready();
    // Vérification préalable : évite de consommer un numéro de séquence pour un doublon.
    const existing = await this.findByEmail(d.email);
    if (existing) return { item: existing, already: true };
    const { rows } = await this.pool.query(
      `INSERT INTO registrations (nom, prenoms, pays, secteur, fonction, email, tel)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (email) DO NOTHING
       RETURNING ${COLS}`,
      [d.nom, d.prenoms, d.pays, d.secteur, d.fonction, d.email, d.tel]);
    if (rows[0]) return { item: toItem(rows[0]), already: false };
    return { item: await this.findByEmail(d.email), already: true };
  }

  async remove(id) {
    await this.ready();
    if (!/^[0-9a-f-]{36}$/i.test(String(id))) return false;
    const { rowCount } = await this.pool.query('DELETE FROM registrations WHERE id = $1', [id]);
    return rowCount > 0;
  }
}

module.exports = PgStore;
