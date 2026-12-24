# Mes souhaits — contexte du projet

> Mémoire du projet pour Claude : ce qu'il faut savoir pour reprendre sans relire les conversations.

## But et utilisateurs
Liste de souhaits **à partager en famille**, pour Noël, un anniversaire ou une fête. Chaque idée est un paquet à déballer.
On dit « Je m'en occupe » avec son prénom, et tout le monde voit en direct qui s'occupe de quoi, **sans doublon possible**.

## Stack et déploiement
- Une page HTML (`page.html` : décor, animations, réservations, éditeur admin) + fonctions Vercel dans `api/`.
- Base **Redis Upstash** (`KV_REST_API_URL`, `KV_REST_API_TOKEN`, ajoutées en branchant la base au projet).
- Production : **https://mes-souhaits.vercel.app** (démo : `/demo`). Projet Vercel lié (`.vercel/`).
- Dépôt GitHub **public** `matvanghe2-boop/mes-souhaits`, branche `main`. Le dossier local y a été relié le 2026-12-16
  (il ne l'était pas) : le code était identique au dernier commit (2026-11-17), aux fins de ligne près.
- Local : `npm run dev` (= `node outils/serveur-local.mjs`), http://localhost:8790, base en mémoire ;
  admin local : `http://localhost:8790/#admin=cle-admin-de-test`.
- Vérification imposée en fin de tour (hook global) : `node outils/verifier-syntaxe.mjs` (`.claude/verify.json`). un test de fumée : syntaxe du JavaScript, blocs `<script>` des pages et fichiers locaux chargés par les pages. À remplacer par de vrais tests quand il y en aura.

## Architecture (repères)
- `page.html` est **toujours servie par `api/page.js`**, jamais directement, pour que le titre et l'aperçu de partage
  suivent l'occasion en cours.
- `api/etat.js` (liste + réservations), `api/reserver.js` (prise **atomique** : un seul gagnant si deux clics simultanés),
  `api/admin.js` (enregistrer la liste, libérer un cadeau ou toutes les réservations), `api/commun.js`.
- `outils/` : serveur local et `generer-images.py` (images de partage, demande Chrome + Pillow) — non déployés.

## Décisions et ce qui a été écarté exprès
- Mode admin par clé dans le fragment d'URL : `https://<site>/#admin=<ADMIN_KEY>`.
- `MIGRATION_DEPUIS` / `MIGRATION_VERS` (facultatif) emmènent les réglages des visiteurs après un changement d'adresse.
- Dans Orbit : catégorie Relations, pingouin de fête (ajouté le 2026-11-17). Le fond du réseau reste en `theme="default"` : la page a déjà sa neige.

## État actuel
- 2026-12-24, **en ligne** : polices servies par le site au lieu de Google Fonts, mêmes familles et mêmes graisses (`polices/`, déclarées en tête du style de `page.html`). `outils/partage.html`, qui fabrique les images, reste sur Google.
- En ligne. Dernière modification des fichiers le 2026-12-15.
- 2026-12-16 : `CLAUDE.md`, `CONTEXTE.md`, `.claude/` et `outils/verifier-syntaxe.mjs` commités et poussés ;
  `graphify-out/` ignoré par git et par Vercel.

## Tâche en cours

Aucune. Avant de modifier du code, écrire ici l'objectif, des lignes « Fini quand : … » vérifiables et, au fil du travail, les impasses (pistes essayées qui ont échoué).

## Prochaines étapes / idées en attente
- Aucune demande en cours.

## Pièges connus
- **`LIEN-ADMIN.txt` contient le vrai lien admin** : ne jamais l'afficher, le copier ni le publier.
- Dépôt public : vérifier qu'aucun secret ni lien admin n'entre dans un commit (`LIEN-ADMIN.txt` et `.env*` sont ignorés).
