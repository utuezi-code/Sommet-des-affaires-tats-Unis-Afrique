'use strict';
/** Lancement local (ou sur un serveur classique) : API + fichiers statiques. */
const path = require('path');
const express = require('express');
const api = require('./lib/app');

const PORT = Number(process.env.PORT) || 3000;
const server = express();
server.disable('x-powered-by');
server.use(api);
server.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
server.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public/admin/index.html')));

server.listen(PORT, () => {
  const db = process.env.DATABASE_URL || process.env.POSTGRES_URL ? 'PostgreSQL' : 'fichier JSON local';
  console.log(`\n  Stand Côte d'Ivoire — plateforme d'inscription (stockage : ${db})`);
  console.log(`  ➜ Formulaire : http://localhost:${PORT}/`);
  console.log(`  ➜ Admin      : http://localhost:${PORT}/admin\n`);
});
