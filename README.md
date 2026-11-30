# Stand Côte d'Ivoire — Plateforme d'enregistrement des visiteurs

**Sommet des affaires États-Unis / Afrique — Île Maurice, 06–09 décembre 2026**

Formulaire d'inscription animé pour les visiteurs du stand, avec un espace administrateur
pour consulter les inscriptions et les exporter en **Excel**, **PDF** ou **CSV**.

## Fonctionnalités

**Formulaire visiteur (`/`)**
- Design sombre « high-tech » aux couleurs ivoiriennes : réseau de particules interactif, aurores, sol en grille animé, panneau en verre avec bordure lumineuse.
- Formulaire en 3 étapes animées : *Identité* (Nom, Prénoms, Pays d'origine) → *Profil* (Secteur d'activité, Fonction) → *Contact* (E-mail, Téléphone).
- Recherche de pays avec autocomplétion (sans accents requis), secteurs en tuiles cliquables (+ « Autre » libre).
- Validation en temps réel, compteur des visiteurs en direct, compte à rebours du sommet (« En direct · Jour X/4 » pendant l'événement).
- Écran de succès : animation, confettis, badge visiteur numérique avec référence `CIV-0001`…
- **Mode borne** : retour automatique au formulaire vide après 25 s pour le visiteur suivant.
- **Tolérance aux coupures réseau** : si la connexion tombe, l'inscription est gardée sur l'appareil et renvoyée automatiquement.
- Un e-mail déjà enregistré n'est pas dupliqué (le visiteur est accueilli par « Re-bonjour »).

**Espace admin (`/admin`)**
- Connexion par mot de passe (session de 12 h).
- Indicateurs : total, inscriptions du jour (heure de Maurice), pays représentés, secteurs ; classements par pays et par secteur.
- Tableau avec recherche instantanée, actualisation automatique toutes les 10 s, suppression d'une entrée.
- **Exports** (tiennent compte de la recherche en cours) :
  - **Excel (.xlsx)** : feuille « Inscriptions » mise en forme (filtres, en-tête figé) + feuille « Statistiques ».
  - **PDF** : registre A4 paysage aux couleurs nationales, paginé.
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
| `SESSION_SECRET` | Secret de signature des sessions (chaîne aléatoire longue) |
| `PORT` | Port HTTP (3000 par défaut) |
| `DATA_DIR` | Dossier de stockage des inscriptions (`./data` par défaut) |

Les inscriptions sont enregistrées dans `DATA_DIR/registrations.json` (écriture atomique),
avec une copie de sauvegarde quotidienne `backup-AAAA-MM-JJ.json`.

## Mise en ligne

L'application est un unique serveur Node.js : elle se déploie sur n'importe quel hébergeur Node
(VPS, Render, Railway, Fly.io…). Points à respecter :

1. **Stockage persistant** : montez un disque/volume persistant et pointez `DATA_DIR` dessus,
   sinon les inscriptions peuvent être perdues lors d'un redémarrage.
2. **HTTPS** : servez le site en HTTPS (fourni par ces hébergeurs ou par un reverse proxy).
3. Définissez `NODE_ENV=production`, `ADMIN_PASSWORD` et `SESSION_SECRET`.

### Sur le stand
- Ouvrez le formulaire en plein écran sur une ou plusieurs tablettes (mode kiosque du navigateur).
- Affichez un **QR code** pointant vers l'URL publique pour que les visiteurs s'inscrivent depuis leur téléphone.
- Gardez `/admin` ouvert sur un poste de l'équipe pour suivre les arrivées en direct.

## Structure

```
server.js            API + serveur web (Express)
lib/store.js         Stockage JSON (écritures atomiques + sauvegardes)
lib/export.js        Génération Excel / PDF / CSV
public/              Formulaire visiteur (HTML/CSS/JS)
public/admin/        Espace administrateur
```
