# Stand Côte d'Ivoire — Plateforme d'enregistrement des visiteurs

**Sommet des affaires États-Unis / Afrique — Île Maurice, 06–09 décembre 2026**

Formulaire d'inscription animé pour les visiteurs du stand, avec un espace administrateur
pour consulter les inscriptions et les exporter en **Excel**, **PDF** ou **CSV**.

## Fonctionnalités

**Formulaire visiteur (`/`)** — le visiteur scanne le QR code et arrive directement dessus.
- Design blanc, épuré, une seule couleur d'accent (orange), **une question par écran** à la manière de Typeform.
- **Bilingue : anglais par défaut**, bouton **EN / FR** en haut à droite (le choix est mémorisé sur l'appareil).
  Les pays et secteurs sont toujours **enregistrés en français**, quelle que soit la langue du visiteur,
  pour que l'admin et les exports restent homogènes. Textes modifiables dans `public/js/i18n.js`.
- Typographie : *Fraunces* (titres et questions, mots clés en italique orange), *Inter* (texte),
  *JetBrains Mono* (numéros de question, référence, petites mentions).
- Écran d'accueil → 7 questions (Nom, Prénoms, Pays d'origine, Secteur d'activité, Fonction, E-mail, Téléphone) → écran de remerciement avec une référence (`CIV-0001`…).
- Barre de progression, transitions verticales, touche **Entrée** pour valider, lettres **A, B, C…** pour choisir un secteur, flèches ↑ ↓ pour naviguer.
- Pays : recherche instantanée (accents facultatifs) ; secteur : liste de choix + « Autre » libre ; la question suivante s'affiche automatiquement après un choix.
- La question du pays salue le visiteur par son prénom.
- Les logos des entités participantes défilent en bas de l'écran d'accueil.
- Un e-mail déjà enregistré n'est pas dupliqué ; si la connexion tombe, l'inscription est gardée sur le téléphone et renvoyée automatiquement.

**Espace admin (`/admin`)**
- Connexion par mot de passe (session de 12 h).
- Indicateurs : total, inscriptions du jour (heure de Maurice), pays représentés, secteurs ; classements par pays et par secteur.
- Tableau avec recherche instantanée, actualisation automatique toutes les 10 s, suppression d'une entrée.
- Bouton **QR code** : génère le QR code vers le formulaire, à télécharger en PNG ou SVG pour l'impression.
- **Exports** (tiennent compte de la recherche en cours) :
  - **Excel (.xlsx)** : feuille « Inscriptions » mise en forme (filtres, en-tête figé) + feuille « Statistiques ».
  - **PDF** : registre A4 paysage, paginé.
  - **CSV** compatible Excel (séparateur `;`, UTF-8).

## Démarrage rapide

Il faut Node.js 18 ou plus récent.

```bash
npm install
```

```bash
cp .env.example .env   # puis modifiez ADMIN_PASSWORD et SESSION_SECRET
```

```bash
npm start
```

- Formulaire : http://localhost:3000/
- Admin : http://localhost:3000/admin

Sans `.env` en développement, le mot de passe admin est `admin-civ-2026` (un avertissement s'affiche).
En production (`NODE_ENV=production`), le serveur refuse de démarrer sans `ADMIN_PASSWORD`.

## Configuration

| Variable | Rôle |
|---|---|
| `ADMIN_PASSWORD` | Mot de passe de l'espace admin (**obligatoire en production**) |
| `DATABASE_URL` | Base PostgreSQL (Neon…). Créée automatiquement par l'intégration Neon de Vercel. Sans elle, en local, les inscriptions vont dans un fichier JSON. |
| `SESSION_SECRET` | **Conseillé.** Chaîne aléatoire longue qui signe les sessions admin (sinon dérivée du mot de passe) |
| `PORT` | Port HTTP en local (3000 par défaut) |
| `DATA_DIR` | Dossier du fichier JSON en local (`./data` par défaut) |

## Mise en ligne sur Vercel

Le projet est prêt pour Vercel (`vercel.json`, fonction `api/index.js`, pages statiques dans `public/`).
Sur Vercel, les fichiers ne sont pas conservés : les inscriptions sont donc stockées dans une base
**PostgreSQL Neon** (offre gratuite suffisante). La table est créée automatiquement.

1. Sur [vercel.com](https://vercel.com) : **Add New… → Project**, importez ce dépôt GitHub.
   Laissez *Framework Preset* sur **Other** et ne changez aucun réglage de build.
2. **Avant ou juste après le premier déploiement**, ouvrez le projet → onglet **Storage** →
   **Create Database** → **Neon (Serverless Postgres)** → connectez-la au projet.
   Vercel ajoute alors `DATABASE_URL` automatiquement.
3. Onglet **Settings → Environment Variables** : ajoutez `ADMIN_PASSWORD` (un mot de passe solide).
4. Onglet **Deployments** : **Redeploy** pour que les variables soient prises en compte.
5. Vérifiez : ouvrez l'adresse du site, faites une inscription test, puis `/admin`, supprimez-la.

Sans base configurée, le formulaire répond « Base de données non configurée » au lieu de perdre les inscriptions.

**Nom de domaine** : dans *Settings → Domains*, vous pouvez remplacer l'adresse `….vercel.app` par un
domaine à vous. Générez le QR code **après** avoir choisi l'adresse définitive.

### Autre hébergeur

`npm start` lance un serveur Node classique (VPS, Render, Railway…). Définissez `DATABASE_URL`
ou, à défaut, un `DATA_DIR` sur un disque persistant, ainsi que `NODE_ENV=production` et `ADMIN_PASSWORD`.

### Sur le stand
- Une fois le site en ligne, ouvrez `/admin` → **QR code** (l'adresse publique est préremplie), téléchargez-le et imprimez-le.
- Gardez `/admin` ouvert sur un poste de l'équipe pour suivre les arrivées en direct.

## Sécurité

- **Admin** : mot de passe comparé en temps constant ; session signée (HMAC-SHA256) de 12 h dans un cookie
  `HttpOnly`, `Secure`, `SameSite=Strict` (préfixe `__Host-` en HTTPS).
- **Force brute** : 10 échecs de connexion par IP et par 15 minutes, compteur partagé en base
  (efficace même avec plusieurs instances Vercel). Une connexion réussie remet le compteur à zéro.
- **Inscription** : 120 envois par IP / 10 min (le Wi-Fi du stand est partagé), champ piège anti-robot,
  validation et nettoyage côté serveur (balises HTML supprimées, longueurs limitées).
- **Données personnelles** : un e-mail déjà inscrit ne renvoie jamais les informations de la fiche existante.
- **CSRF** : les requêtes qui modifient des données doivent provenir du site lui-même (en-tête `Origin`).
- **Exports** : les cellules commençant par `=`, `+`, `-` ou `@` sont neutralisées dans le CSV
  (pas de formule exécutée à l'ouverture dans Excel).
- **En-têtes** : Content-Security-Policy stricte, HSTS, `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy`, `Permissions-Policy` ; l'admin n'est pas indexé par les moteurs de recherche.
- **Diagnostic** : `/api/health` n'indique publiquement que `ok` et la version ; le détail
  (base, mot de passe, secret) n'apparaît qu'une fois connecté à l'admin.

### Avant le salon
1. Mot de passe admin long (12 caractères ou plus), partagé uniquement avec l'équipe.
2. `SESSION_SECRET` défini sur Vercel (par exemple 40 caractères aléatoires), puis **Redeploy**.
3. Ouvrir `/admin`, puis `/api/health` : tout doit être « configuré » et « connectée ».
4. Supprimer les inscriptions de test, générer et imprimer le QR code.

## Ajouter un logo au bandeau défilant

1. Déposez le fichier (PNG, JPG, WebP ou SVG, fond blanc ou transparent, marges rognées) dans `public/img/logos/`.
2. Ajoutez une ligne dans `public/js/data.js`, liste `CIV_LOGOS` :
   ```js
   { src: "/img/logos/mon-logo.png", alt: "Nom complet de l'entité" },
   ```
L'ordre de la liste est l'ordre d'affichage ; la vitesse s'adapte au nombre de logos.

## Structure

```
server.js            Lancement local (API + fichiers statiques)
api/index.js         Point d'entrée Vercel
lib/app.js           API (Express)
lib/store-pg.js      Stockage PostgreSQL (production)
lib/store.js         Stockage fichier JSON (local)
lib/export.js        Génération Excel / PDF / CSV
public/              Formulaire visiteur (HTML/CSS/JS) ; textes EN/FR dans public/js/i18n.js
public/admin/        Espace administrateur
```
