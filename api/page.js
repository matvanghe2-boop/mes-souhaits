// GET / (via une réécriture dans vercel.json) : sert page.html avec le titre, l'aperçu de partage
// et le thème de l'occasion en cours. Les messageries (WhatsApp, SMS…) lisent ces balises sans exécuter
// la page : c'est ici que l'aperçu du lien suit le thème choisi dans le mode admin.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { redis, baseDisponible, CLES } from "./_lib/stockage.js";
import { lireListe, listeInitiale, texte, THEMES } from "./_lib/commun.js";

// Mêmes textes par défaut que la table THEMES de page.html.
const META = {
  noel: { emoji: "🎄", titre: "Ma liste de", motDore: "Noël", couleur: "#fffaf0", sousTitre: "Quelques idées pour remplir la hotte.",
    intro: "Chut… on allume les lumières", rubrique: "Sous le sapin", pied: "Joyeux Noël à tous." },
  anniversaire: { emoji: "🎂", titre: "Ma liste d'", motDore: "anniversaire", couleur: "#fffaf0", sousTitre: "Quelques idées pour souffler les bougies en beauté.",
    intro: "Chut… on allume les bougies", rubrique: "La pile de cadeaux", pied: "Merci d'avance, et vive la fête !" },
  fete: { emoji: "🎉", titre: "Ma liste pour la", motDore: "fête", couleur: "#fffaf0", sousTitre: "Quelques idées pour faire plaisir.",
    intro: "Chut… on allume les lampions", rubrique: "La table des cadeaux", pied: "Merci d'avance, et à très vite !" }
};
const DESCRIPTION = "Déballe les paquets et dis à la famille de quel cadeau tu t'occupes.";
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const joindre = (debut, mot) => (/['’]$/.test(debut) ? debut + mot : `${debut} ${mot}`);

// La démo (/demo, lien de la carte dans le hub Orbit) : la liste d'exemple et trois réservations fictives.
// Tout se joue ensuite dans le navigateur du visiteur ; la vraie liste n'est jamais lue.
const DEMO_RESERVATIONS = {
  ecouteurs: { nom: "Julie", message: "Je le prends avec Paul", cle: "demo-julie" },
  jeu: { nom: "Papi Jo", message: "", cle: "demo-papi-jo" },
  cafe: { nom: "Léa", message: "", cle: "demo-lea" }
};

let gabarit = null;

export async function GET(request) {
  if (!gabarit) gabarit = await readFile(path.join(process.cwd(), "page.html"), "utf8");
  const adresse = new URL(request.url);
  const demo = adresse.pathname === "/demo" || adresse.searchParams.has("demo");
  let config = {}, lue = true;
  let donneesDemo = null;
  if (demo) {
    const liste = listeInitiale();
    const themeDemande = adresse.searchParams.get("theme");
    if (THEMES.includes(themeDemande)) liste.config.theme = themeDemande;
    const maintenant = Date.now();
    const reservations = Object.fromEntries(Object.entries(DEMO_RESERVATIONS)
      .map(([id, r], i) => [id, { ...r, quand: maintenant - (i + 1) * 3600000 }]));
    // Un cadeau à plusieurs, à moitié rempli.
    liste.cadeaux.find(c => c.id === "ecouteurs").parts = 4;
    const { ecouteurs, ...simples } = reservations;
    const parts = { ecouteurs: [{ ...ecouteurs, message: "Bonne idée !" }, { ...ecouteurs, nom: "Paul", message: "", cle: "demo-paul" }] };
    donneesDemo = { liste, reservations: simples, parts };
    config = liste.config;
  } else if (baseDisponible()) {
    try {
      const [brut] = await redis(["GET", CLES.liste]);
      config = lireListe(brut).config || {};
    } catch (e) {
      console.error(e);
      lue = false;   // page de secours : à ne pas garder
    }
  }
  const theme = THEMES.includes(config.theme) ? config.theme : "noel";
  const m = META[theme];
  const debut = texte(config.titre, 40) || m.titre, mot = texte(config.motDore, 30) || m.motDore;
  const titre = joindre(debut, mot);
  const long = titre.length > 22 || Math.max(...titre.split(/\s+/).map(x => x.length)) > 11;
  const h1 = /['’]$/.test(debut) ? `${esc(debut)}<em>${esc(mot)}</em>` : `${esc(debut)} <em>${esc(mot)}</em>`;
  const base = adresse.origin;
  const bloc = [
    `<title>${esc(titre)}</title>`,
    `<meta name="description" content="${esc(DESCRIPTION)}">`,
    // La vraie liste porte des prénoms : elle ne doit pas apparaître dans les moteurs de recherche.
    ...(demo ? [] : [`<meta name="robots" content="noindex, nofollow">`]),
    `<meta property="og:type" content="website">`,
    `<meta property="og:url" content="${esc(base)}${demo ? "/demo" : "/"}">`,
    `<meta property="og:title" content="${esc(`${titre} ${m.emoji}`)}">`,
    `<meta property="og:description" content="${esc(DESCRIPTION)}">`,
    `<meta property="og:image" content="${esc(base)}/partage-${theme}.jpg">`,
    `<meta property="og:image:type" content="image/jpeg">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="Un pingouin en pâte à modeler entouré de cadeaux, et le titre Ma liste de souhaits">`,
    `<meta property="og:locale" content="fr_FR">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="theme-color" content="${m.couleur}">`
  ].join("\n");
  // Remplacements par fonction : un « $ » tapé dans un titre ne doit jamais être interprété.
  const entre = (re, contenu) => html => html.replace(re, (_, avant, apres) => avant + contenu + apres);
  const etapes = [
    h => h.replace(/<!--meta:debut-->[\s\S]*?<!--meta:fin-->/, () => `<!--meta:debut-->\n${bloc}\n<!--meta:fin-->`),
    h => h.replace('<html lang="fr">', () => `<html lang="fr" data-theme="${theme}">`),
    h => h.replace(/<h1 id="titre-page">[\s\S]*?<\/h1>/, () => `<h1 id="titre-page"${long ? ' class="long"' : ""}>${h1}</h1>`),
    entre(/(<p class="sous-titre" id="sous-titre">)[\s\S]*?(<\/p>)/, esc(texte(config.sousTitre, 120) || m.sousTitre)),
    entre(/(<p class="intro-texte" id="intro-texte">)[\s\S]*?(<\/p>)/, esc(m.intro)),
    entre(/(<h2 id="titre-liste">)[\s\S]*?(<\/h2>)/, esc(m.rubrique)),
    entre(/(<p class="signe" id="pied-signe">)[\s\S]*?(<\/p>)/, esc(m.pied))
  ];
  // Ancienne adresse (réglée dans Vercel : MIGRATION_DEPUIS → MIGRATION_VERS) : la page emmène
  // les réglages du visiteur vers la nouvelle adresse. Les adresses ne sont pas écrites dans le code.
  const depuis = process.env.MIGRATION_DEPUIS, vers = process.env.MIGRATION_VERS;
  if (!demo && depuis && vers && adresse.hostname === depuis && /^[a-z0-9.-]+$/i.test(vers)) {
    etapes.push(h => h.replace("<head>", () => `<head>\n<script>window.__MIGRATION_VERS__=${JSON.stringify(vers)}</script>`));
  }
  if (donneesDemo) {
    const json = JSON.stringify(donneesDemo).replace(/</g, "\\u003c");
    etapes.push(h => h.replace("<head>", () => `<head>\n<script>window.__DEMO__=${json}</script>`));
  }
  const html = etapes.reduce((h, f) => f(h), gabarit);
  // La page est la même pour tous (ni cadeau, ni prénom : la liste arrive par /api/etat, jamais gardé) : Vercel la
  // garde une minute, puis sert la dernière en refaisant la suivante derrière. Le navigateur, lui, redemande toujours.
  const garder = lue ? "public, max-age=0, s-maxage=60, stale-while-revalidate=86400" : "no-store";
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": garder }
  });
}
