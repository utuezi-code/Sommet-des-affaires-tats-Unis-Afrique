'use strict';
// Point d'entrée Vercel : toutes les routes /api/* sont servies par l'application Express.
// Les fichiers de public/ (formulaire, admin, images) sont servis directement par Vercel.
module.exports = require('../lib/app');
