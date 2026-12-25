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
- Vérification imposée en fin de tour (hook global) : `node outils/verifier-syntaxe.mjs` (`.claude/verify.json`) : syntaxe et fichiers liés, puis
  `outils/tester.mjs`, onze essais du serveur sur la base en mémoire (réservations simultanées, parts, page gardée, mercis).

## Architecture (repères)
- `page.html` est **toujours servie par `api/page.js`**, jamais directement, pour que le titre et l'aperçu de partage
  suivent l'occasion en cours.
- **La page est gardée une minute par Vercel** (`s-maxage=60`, puis la dernière est servie pendant qu'une neuve se fait). Elle ne doit donc
  contenir que ce que tout le monde voit : titre et textes de l'occasion, jamais un cadeau ni un prénom. La liste vient de `/api/etat`,
  jamais gardé, demandé dès la première ligne de la page (`window.__ETAT__`).
- **Cadeau à plusieurs** (`parts`, 2 à 12) : une part = un champ de la table des réservations (`id`, puis `id#2`, `id#3`…), chacun pris par
  `HSETNX`. Une réservation simple est la part n° 1 : rien à migrer. `/api/etat` rend `parts` en plus ; dans `reservations`, un cadeau à
  plusieurs n'apparaît qu'une fois complet, donc une page restée ouverte continue de marcher.
- **Mercis** : table `noel:mercis`, lue et écrite par `api/admin.js` seulement ; « Libérer toutes les réservations » l'efface.
- Étoiles et neige : une seule toile (`neige`), 60 images par seconde au plus. Ce qui sort de l'écran s'arrête (classe `loin`).
- `api/etat.js` (liste + réservations), `api/reserver.js` (prise **atomique** : un seul gagnant si deux clics simultanés),
  `api/admin.js` (enregistrer la liste, libérer un cadeau ou toutes les réservations), `api/commun.js`.
- `outils/` : serveur local et `generer-images.py` (images de partage, demande Chrome + Pillow) — non déployés.

## Décisions et ce qui a été écarté exprès
- Mode admin par clé dans le fragment d'URL : `https://<site>/#admin=<ADMIN_KEY>`.
- `MIGRATION_DEPUIS` / `MIGRATION_VERS` (facultatif) emmènent les réglages des visiteurs après un changement d'adresse.
- Une personne ne prend qu'une part par cadeau ; les filtres de prix comptent la part à payer, sur ce qui reste libre.
- Dans Orbit : catégorie Relations, pingouin de fête (ajouté le 2026-11-17). Le fond du réseau reste en `theme="default"` : la page a déjà sa neige.

## État actuel
- 2026-12-25, **en ligne** : les 14 points de l'audit. Secondes toujours visibles, page gardée, une toile au lieu de 80 animations (processeur
  au repos divisé par deux), intro d'une seconde et demie que tout geste passe, demandes espacées à 30 s sans geste, éditeur qui ne refait que la
  carte touchée, cadeau à plusieurs, filtres de prix, rappel d'agenda, mercis, ruban à la couleur de chacun, guirlande dorée quand tout est pris.
- 2026-12-24, **en ligne** : polices servies par le site au lieu de Google Fonts, mêmes familles et mêmes graisses (`polices/`, déclarées en tête du style de `page.html`). `outils/partage.html`, qui fabrique les images, reste sur Google.
- 2026-12-16 : `CLAUDE.md`, `CONTEXTE.md`, `.claude/` et `outils/verifier-syntaxe.mjs` commités et poussés ;
  `graphify-out/` ignoré par git et par Vercel.

## Tâche en cours
Aucune.

## Prochaines étapes / idées en attente
- À vérifier par l'utilisateur : le rappel d'agenda sur son téléphone (le fichier s'ouvre-t-il dans l'agenda ?), et un vrai cadeau à plusieurs avec deux personnes.

## Pièges connus
- **`LIEN-ADMIN.txt` contient le vrai lien admin** : ne jamais l'afficher, le copier ni le publier.
- Dépôt public : vérifier qu'aucun secret ni lien admin n'entre dans un commit (`LIEN-ADMIN.txt` et `.env*` sont ignorés).
