'use strict';
/**
 * Stockage local dans un fichier JSON (développement, ou serveur classique avec disque persistant).
 * - Écritures atomiques (fichier temporaire + rename), sérialisées
 * - Sauvegarde horodatée quotidienne (backup-AAAA-MM-JJ.json)
 * Même interface (asynchrone) que lib/store-pg.js.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class FileStore {
  constructor(dir) {
    this.dir = path.resolve(dir);
    this.file = path.join(this.dir, 'registrations.json');
    fs.mkdirSync(this.dir, { recursive: true });
    this.items = [];
    this.seq = 0;
    this._queue = Promise.resolve();
    if (fs.existsSync(this.file)) {
      const data = JSON.parse(fs.readFileSync(this.file, 'utf8') || '{}');
      this.items = Array.isArray(data.items) ? data.items : [];
      this.seq = Number(data.seq) || this.items.reduce((m, i) => Math.max(m, i.number || 0), 0);
    }
  }

  _persist() {
    const snapshot = JSON.stringify({ seq: this.seq, items: this.items }, null, 2);
    this._queue = this._queue.then(async () => {
      const tmp = this.file + '.tmp';
      await fs.promises.writeFile(tmp, snapshot, 'utf8');
      await fs.promises.rename(tmp, this.file);
      const day = new Date().toISOString().slice(0, 10);
      await fs.promises.writeFile(path.join(this.dir, `backup-${day}.json`), snapshot, 'utf8');
    }).catch((err) => console.error('[store] Échec écriture :', err));
    return this._queue;
  }

  async all() {
    return [...this.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.number - a.number);
  }

  async publicStats() {
    return { total: this.items.length, pays: new Set(this.items.map((i) => i.pays)).size };
  }

  async findByEmail(email) {
    const e = String(email).toLowerCase();
    return this.items.find((i) => i.email.toLowerCase() === e) || null;
  }

  async add(data) {
    const existing = await this.findByEmail(data.email);
    if (existing) return { item: existing, already: true };
    this.seq += 1;
    const item = {
      id: crypto.randomUUID(),
      number: this.seq,
      ref: 'CIV-' + String(this.seq).padStart(4, '0'),
      ...data,
      createdAt: new Date().toISOString(),
    };
    this.items.push(item);
    await this._persist();
    return { item, already: false };
  }

  async remove(id) {
    const before = this.items.length;
    this.items = this.items.filter((i) => i.id !== id);
    if (this.items.length !== before) await this._persist();
    return this.items.length !== before;
  }
}

module.exports = FileStore;
