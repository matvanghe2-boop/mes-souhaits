// Contrôle de l'apparence, dans un vrai Chrome sans fenêtre :  node outils/controle-visuel.mjs [--captures dossier] [--seul noel]
// Ouvre les trois occasions (vraie page et base en mémoire), la démo et les états vides ou d'erreur, à 1360 et 390 px. Refuse : débordement,
// texte coupé, contraste sous 4,5:1, police autre que Rubik, deux cartes voisines de la même couleur, erreur de page. Passe aussi par
// les vrais boutons pour réserver, prendre une part et libérer. Rien n'est envoyé en ligne. Demande Google Chrome.
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const option = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : ""; };
const DOSSIER = option("--captures"), SEUL = option("--seul");
if (DOSSIER) mkdirSync(DOSSIER, { recursive: true });
const CHROME = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find(c => c && existsSync(c));
const dormir = ms => new Promise(r => setTimeout(r, ms));
const problemes = [], notes = [];
const ADMIN = "cle-admin-de-test";

/* ---------- Chrome, piloté par son protocole ---------- */
const profil = mkdtempSync(path.join(tmpdir(), "controle-"));
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profil}`, "--no-first-run", "--hide-scrollbars", "--mute-audio",
  "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "about:blank"], { stdio: "ignore" });
const serveurs = [];
async function finir(code) {
  chrome.kill(); serveurs.forEach(s => s.kill());
  await dormir(500);
  try { rmSync(profil, { recursive: true, force: true, maxRetries: 5 }); } catch { /* Chrome tient encore son profil */ }
  process.exit(code);
}
async function brancher() {
  const f = path.join(profil, "DevToolsActivePort");
  for (let i = 0; i < 100 && !existsSync(f); i++) await dormir(100);
  await dormir(100);
  const [port, chemin] = readFileSync(f, "utf8").split("\n");
  const ws = new WebSocket(`ws://127.0.0.1:${port}${chemin.trim()}`);
  await new Promise((r, e) => { ws.onopen = r; ws.onerror = e; });
  let n = 0; const attente = new Map(), ecoute = new Map();
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id) { const [r, e] = attente.get(d.id); attente.delete(d.id); d.error ? e(new Error(d.error.message)) : r(d.result); }
    else if (ecoute.has(d.sessionId)) ecoute.get(d.sessionId)(d);
  };
  return { ecoute, envoyer: (method, params = {}, sessionId) => new Promise((r, e) => { attente.set(++n, [r, e]); ws.send(JSON.stringify({ id: n, method, params, sessionId })); }) };
}

/* ---------- L'examen d'un écran, exécuté dans la page ---------- */
function examiner() {
  const sortie = [], vus = new Set();
  const dire = (quoi, el, plus = "") => {
    const nom = el.id ? `#${el.id}` : `${el.tagName.toLowerCase()}.${String(el.className.baseVal ?? el.className).split(" ").slice(0, 2).join(".")}`;
    const ligne = `${quoi} : ${nom} « ${(el.textContent || el.value || "").trim().replace(/\s+/g, " ").slice(0, 40)} »${plus}`;
    if (!vus.has(quoi + nom)) { vus.add(quoi + nom); sortie.push(ligne); }
  };
  const L = innerWidth, large = document.scrollingElement.scrollWidth;
  if (large > L + 1) {
    const qui = [...document.querySelectorAll("body *")].filter(e => !e.closest(".panneau") && e.getBoundingClientRect().right > L + 1).slice(0, 4).map(e => e.id || String(e.className.baseVal ?? e.className) || e.tagName);
    sortie.push(`débordement : la page fait ${large} px de large pour ${L} (${qui.join(", ")})`);
  }
  const toile = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  toile.canvas.width = toile.canvas.height = 1;
  const lire = c => { toile.clearRect(0, 0, 1, 1); toile.fillStyle = c; toile.fillRect(0, 0, 1, 1); const d = toile.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const poser = (dessus, a, fond) => [0, 1, 2].map(i => dessus[i] * a + fond[i] * (1 - a));
  const lum = c => { const [r, g, b] = c.map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  // Le fond réel derrière un élément : on empile les couleurs de ses parents, jusqu'à la page (ou au voile d'une fenêtre).
  const fondDe = el => {
    const pile = [];
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e), c = lire(s.backgroundColor);
      if (c[3] > 0) pile.push(c);
      if (c[3] === 1) break;
    }
    let f = [255, 250, 240];
    for (const c of pile.reverse()) f = poser(c, c[3], f);
    return f;
  };
  const fenetre = [...document.querySelectorAll("dialog[open]")].pop();
  const panneau = document.querySelector(".panneau.ouvert"), intro = document.documentElement.classList.contains("intro-active") && document.querySelector("#intro");
  const racineVue = fenetre || panneau || intro || document.body;
  const elements = [...racineVue.querySelectorAll("*")].filter(el => {
    if (["SCRIPT", "STYLE", "NOSCRIPT", "OPTION", "ORBIT-HEADER"].includes(el.tagName) || el.closest("svg,noscript")) return false;
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    if (racineVue === document.body && (el.closest(".panneau,dialog,.intro"))) return false;
    const face = el.closest(".face");
    return !(face && face.inert);
  });
  for (const el of elements) {
    const s = getComputedStyle(el), r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const champ = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/radio|checkbox/.test(el.type);
    const texte = champ || [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!texte) continue;
    const decor = !!el.closest(".objet,.illu,.ed-emoji,.emojis,.theme-choix b,[data-champ=emoji]");
    if (r.right > L + 1 || r.left < -1) dire("hors de l'écran", el, ` (${Math.round(r.left)} à ${Math.round(r.right)})`);
    if (!champ && el.scrollWidth > el.clientWidth + 1 && el.clientWidth && s.overflowX !== "visible" && s.overflowX !== "auto") dire("texte coupé", el);
    if (!champ && el.clientHeight && el.scrollHeight > el.clientHeight + 3 && s.overflowY === "hidden") dire("texte coupé en hauteur", el);
    if (decor) continue;
    // Un mot trop long qui sort de sa boîte, ou de sa carte, même quand rien ne le coupe.
    if (!champ) {
      const boite = el.closest(".pris-avant,.idee-avant,.fiche-carte,.face,.qui li,.dialogue") || el, b = boite.getBoundingClientRect(), portee = document.createRange();
      portee.selectNodeContents(el);
      const t = portee.getBoundingClientRect(), penche = getComputedStyle(boite).rotate !== "none" ? 8 : 1;
      if (t.width && (t.right > b.right + penche || t.left < b.left - penche)) dire("texte hors de sa boîte", el, ` (${Math.round(t.width)} px pour ${Math.round(b.width)})`);
    }
    if (!/^"?Rubik/.test(s.fontFamily)) dire("police", el, ` ${s.fontFamily.slice(0, 30)}`);
    let o = 1; for (let e = el; e && e !== racineVue; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
    if (el.disabled) continue;   // un bouton éteint n'est pas soumis au contraste
    const f = fondDe(el), c = lire(s.color), v = contraste(poser(c, c[3] * o, f), f);
    if (v < 4.5) dire("contraste", el, ` ${v.toFixed(2)}:1`);
    if (champ && el.placeholder && !el.value) {
      const p = lire(getComputedStyle(el, "::placeholder").color), w = contraste(poser(p, p[3] * Number(getComputedStyle(el, "::placeholder").opacity), f), f);
      if (w < 4.5) dire("contraste de l'exemple", el, ` ${w.toFixed(2)}:1`);
    }
  }
  if (!document.fonts.check("500 16px Rubik")) sortie.push("la police Rubik n'est pas chargée");
  const cartes = [...document.querySelectorAll(".carte")].filter(c => !c.hidden);
  const teinte = c => getComputedStyle(c.querySelector(".face-avant")).backgroundColor;
  cartes.forEach((c, i) => { if (i && teinte(c) === teinte(cartes[i - 1])) sortie.push(`deux cartes voisines de la même couleur : n° ${i} et ${i + 1}, ${teinte(c)}`); });
  // Aucune carte ne sort de sa case.
  for (const f of document.querySelectorAll(".carte:not([hidden]) .face-arriere:not([inert])")) if (f.scrollHeight > f.clientHeight + 2) sortie.push(`fiche plus haute que sa carte : ${f.querySelector("h3").textContent.slice(0, 30)}`);
  const h = document.querySelector(".hero img");
  if (h && !h.naturalWidth) sortie.push("image d'ouverture absente");
  return sortie;
}

/* ---------- Un onglet ---------- */
async function onglet(cdp, nom, mobile) {
  const { browserContextId } = await cdp.envoyer("Target.createBrowserContext");
  const { targetId } = await cdp.envoyer("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await cdp.envoyer("Target.attachToTarget", { targetId, flatten: true });
  const e = (m, p) => cdp.envoyer(m, p, sessionId);
  const titre = `${nom} ${mobile ? 390 : 1360}`;
  let silence = false;
  cdp.ecoute.set(sessionId, d => {
    if (d.method === "Runtime.exceptionThrown") problemes.push(`${titre} · erreur de page : ${d.params.exceptionDetails.exception?.description?.slice(0, 200) || d.params.exceptionDetails.text}`);
    if (d.method === "Network.responseReceived" && d.params.response.status >= 400 && !silence && !/orbit-/.test(d.params.response.url)) problemes.push(`${titre} · ${d.params.response.status} sur ${d.params.response.url}`);
  });
  await Promise.all([e("Page.enable"), e("Runtime.enable"), e("Network.enable")]);
  await e("Emulation.setDeviceMetricsOverride", mobile ? { width: 390, height: 844, deviceScaleFactor: 2, mobile: true } : { width: 1360, height: 900, deviceScaleFactor: 1, mobile: false });
  if (mobile) await e("Emulation.setTouchEmulationEnabled", { enabled: true });
  const o = {
    e, mobile, taire(v) { silence = v; },
    async js(expr) {
      const r = await e("Runtime.evaluate", { expression: typeof expr === "function" ? `(${expr})()` : expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(`${titre} : ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
      return r.result.value;
    },
    async attendre(expr, quoi = expr) {
      for (let i = 0; i < 80; i++) { if (await o.js(`!!(${expr})`)) return true; await dormir(100); }
      problemes.push(`${titre} · attendu en vain : ${quoi}`); return false;
    },
    async cliquer(sel) { await o.attendre(`document.querySelector(${JSON.stringify(sel)})`, sel); await o.js(`document.querySelector(${JSON.stringify(sel)})?.click()`); },
    aller: async url => { await e("Page.navigate", { url: "about:blank" }); await dormir(60); await e("Page.navigate", { url }); await o.attendre(`document.readyState==="complete"`); },
    async voir(etape, plein = false) {
      // On regarde un écran posé : fin des mouvements qui ont une fin (3 s au plus), sinon on mesurerait des couleurs à mi-chemin.
      await o.js(`Promise.race([Promise.allSettled(document.getAnimations().filter(a => a.playState === "running" && a.effect?.getComputedTiming().endTime < 3000).map(a => a.finished)), new Promise(r => setTimeout(r, 3000))]).then(() => 1)`);
      let vus = await o.js(examiner);
      // Un élément qui arrive juste pendant l'examen est encore pâle : on ne garde que ce qui dure.
      if (vus.length && etape !== "intro") { await dormir(900); const encore = await o.js(examiner); vus = vus.filter(v => encore.includes(v)); }
      for (const p of vus) problemes.push(`${titre} · ${etape} · ${p}`);
      notes.push(`${titre} · ${etape}`);
      if (!DOSSIER) return;
      const H = plein ? await o.js("document.documentElement.scrollHeight") : 0, L = mobile ? 390 : 1360;
      const img = await e("Page.captureScreenshot", { format: "jpeg", quality: 82, captureBeyondViewport: plein, ...(plein ? { clip: { x: 0, y: 0, width: L, height: Math.min(H, 7000), scale: mobile ? 1 : .8 } } : {}) });
      writeFileSync(path.join(DOSSIER, `${nom}-${mobile ? 390 : 1360}-${etape.replace(/[^a-z0-9]+/gi, "-")}.jpg`), Buffer.from(img.data, "base64"));
    }
  };
  return o;
}

/* ---------- Les listes d'essai ---------- */
const base = (id, plus) => ({ id, emoji: "🎁", nom: id, note: "", prix: "", ou: "", details: "", lien: "", coeur: false, papier: 1, parts: 1, suggestion: "", mot: "", ...plus });
const riches = [
  base("velo", { emoji: "🚲", nom: "Un vélo pour aller au travail", note: "D'occasion, c'est très bien. Taille M, avec un porte-bagages.", prix: "240 €", ou: "Atelier vélo du quartier", details: "Taille M, plutôt sombre", lien: "https://www.exemple.fr/velo", coeur: true, papier: 5, parts: 4, suggestion: "Les parents et les cousins", mot: "On peut se cotiser." }),
  base("livre", { emoji: "📖", nom: "Le roman que tu as préféré cette année", note: "Avec un petit mot sur la première page.", prix: "Environ 20 €", ou: "Ta librairie préférée", papier: 2, coeur: true }),
  base("long", { emoji: "🧳", nom: "Une valise-cabine anticonstitutionnellement solide pour les week-ends", note: "J'aimerais une valise légère, avec quatre roues qui roulent vraiment et une poche devant pour l'ordinateur, parce que la mienne a rendu l'âme cet été sur un quai de gare.", prix: "Entre 60 et 90 € selon le modèle", ou: "N'importe quel magasin de bagages", details: "Bleu nuit, vert ou gris, moins de 55 cm de haut", lien: "https://www.exemple.fr/valise", papier: 4, suggestion: "Tante Marie-Christine et Oncle Jean-Baptiste", mot: "Regarde les soldes de janvier, il y a souvent de belles affaires sur les bagages." }),
  base("sec", { nom: "Des chaussettes", papier: 3 }),
  base("plante", { emoji: "🪴", nom: "Une petite plante", prix: "Environ_vingt_a_trente_euros_environ", papier: 6, suggestion: "Anticonstitutionnellement" }),
  base("jeu", { emoji: "🎲", nom: "Un jeu de société", note: "Pour jouer tous ensemble.", prix: "25 €", papier: 1 }),
  base("pris", { emoji: "☕", nom: "Un joli mug", prix: "18 €", papier: 2 })
];
const jour = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const LISTES = {
  noel: null,   // la liste d'exemple du site
  anniversaire: { config: { theme: "anniversaire", date: jour(24), destinataires: "les copains", lettre: ["Merci de passer par ici.", "Prends ce qui te plaît."], salutation: "Coucou les copains,", signature: "Camille" }, cadeaux: riches },
  fete: { config: { theme: "fete", titre: "Ma liste pour la grande", motDore: "crémaillère", sousTitre: "Un nouvel appartement, une table trop petite et beaucoup de place pour vous recevoir.", date: jour(0), destinataires: "tous les voisins du 14 bis", lettre: ["À très vite."] }, cadeaux: riches.slice(0, 5) }
};

async function lancerServeur(port) {
  const s = spawn(process.execPath, [path.join(racine, "outils/serveur-local.mjs")], { env: { ...process.env, PORT: String(port), ADMIN_KEY: ADMIN }, stdio: "ignore" });
  serveurs.push(s);
  for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${port}/api/etat`); return `http://localhost:${port}`; } catch { await dormir(100); } }
  throw new Error("le serveur local ne démarre pas");
}
const poster = (url, corps) => fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-cle-admin": ADMIN }, body: JSON.stringify(corps) }).then(r => r.json());

/* ---------- Le parcours d'un invité puis de l'admin ---------- */
async function parcours(cdp, theme, mobile, port) {
  const site = await lancerServeur(port), o = await onglet(cdp, theme, mobile);
  const etat = () => fetch(`${site}/api/etat`).then(r => r.json());
  if (LISTES[theme]) await poster(`${site}/api/admin`, { action: "enregistrer", base: 0, liste: LISTES[theme] });
  const liste = (await etat()).liste.cadeaux.map(c => ({ ...c, parts: c.parts || 1 }));
  const autre = (id, nom, n) => poster(`${site}/api/reserver`, { action: "prendre", id, nom, message: "Avec Paul, on passe samedi", jeton: String(n).padStart(32, "b") });
  await autre(liste.at(-1).id, theme === "anniversaire" ? "Mariechristinedelafontaine" : "Marie-Christine", 1); await autre(liste.at(-2).id, "Papi Jo", 2);
  if (liste[0].parts > 1) await autre(liste[0].id, "Julie", 3);

  await o.aller(site + "/");
  await o.attendre(`document.querySelector(".carte")`, "les paquets");
  await o.js(`document.documentElement.classList.add("intro-active")`);
  if (await o.js(`!document.querySelector("#intro").hidden`)) await o.voir("intro");
  await o.js(`document.documentElement.classList.remove("intro-active")`);
  await dormir(1700);
  await o.voir("paquets", true);
  await o.cliquer("#enveloppe"); await dormir(1100);
  await o.voir("petit-mot");
  await o.cliquer("#enveloppe");

  // Réserver un cadeau simple, par les vrais boutons.
  const simple = liste.find(c => c.parts === 1), partage = liste.find(c => c.parts > 1);
  const zone = id => (mobile ? "#fiche-carte" : `.carte[data-id="${id}"] .face-arriere`);
  const prendre = async (id, nom, etape) => {
    await o.cliquer(`.carte[data-id="${id}"] .face-avant`);
    await o.attendre(mobile ? `document.querySelector("#fiche").open` : `document.querySelector('.carte[data-id="${id}"]').classList.contains("retourne")`, `la fiche de ${id}`);
    await dormir(1000);
    await o.js(`document.querySelector('.carte[data-id="${id}"]').scrollIntoView({block:"center"})`);
    await o.voir(`${etape}-libre`);
    await o.cliquer(`${zone(id)} [data-action=prendre]`); await dormir(450);
    await o.js(`document.querySelector("#dlg-prenom").value="";document.querySelector("#dlg-ok").click()`);
    await o.attendre(`!document.querySelector("#dlg-erreur").hidden`, "l'erreur de prénom vide");
    await o.voir(`${etape}-fenetre`);
    await o.js(`document.querySelector("#dlg-prenom").value=${JSON.stringify(nom)};document.querySelector("#dlg-message").value="Je m'en charge";document.querySelector("#dlg-ok").click()`);
    await o.attendre(`document.querySelector('${zone(id)} [data-action=liberer]')`, "la réservation affichée");
    await dormir(700);
    await o.voir(`${etape}-a-moi`);
  };
  const rendre = async id => {
    if (mobile && !(await o.js(`document.querySelector("#fiche").open`))) await o.cliquer(`.carte[data-id="${id}"] .face-avant`);
    await o.cliquer(`${zone(id)} [data-action=liberer]`); await o.cliquer(`${zone(id)} [data-action=liberer]`);
    await o.attendre(`document.querySelector('${zone(id)} [data-action=prendre]')`, "le cadeau rendu");
  };
  await prendre(simple.id, "Ana", "cadeau");
  if ((await etat()).reservations[simple.id]?.nom !== "Ana") problemes.push(`${theme} · la réservation n'est pas sur le serveur`);
  await rendre(simple.id);
  if ((await etat()).reservations[simple.id]) problemes.push(`${theme} · le cadeau rendu est encore pris`);
  if (mobile) { await o.cliquer(".fiche-fermer"); await o.attendre(`!document.querySelector("#fiche").open`); }
  if (partage) {
    await prendre(partage.id, "Ana", "part");
    if ((await etat()).parts[partage.id]?.length !== 2) problemes.push(`${theme} · la part prise n'est pas sur le serveur`);
    await rendre(partage.id);
    if ((await etat()).parts[partage.id]?.length !== 1) problemes.push(`${theme} · la part rendue est encore prise`);
    if (mobile) { await o.cliquer(".fiche-fermer"); await o.attendre(`!document.querySelector("#fiche").open`); }
  }

  // Tout déballer, puis chaque filtre.
  await o.cliquer("#tout-deballer");
  await o.attendre(`[...document.querySelectorAll(".carte")].every(c=>c.classList.contains("deballe"))`, "tout déballé");
  await dormir(1200);
  await o.js("scrollTo(0,0)"); await dormir(200);
  await o.voir("tout-deballe", true);
  for (const f of ["libres", "coeur", "plus50", "tout"]) { await o.cliquer(`[data-filtre=${f}]`); await dormir(60); await o.voir(`filtre-${f}`); }

  // L'admin : barre, éditeur, erreurs de saisie, aperçu, mercis.
  await o.js(`location.hash="admin=${ADMIN}"`);
  await o.attendre(`!document.querySelector("#barre-admin").hidden`, "le mode admin");
  await o.js(`document.querySelector("#barre-admin").scrollIntoView({block:"center"})`); await dormir(200);
  await o.voir("admin-barre");
  await o.cliquer("#btn-mercis"); await o.attendre(`document.querySelector("#dialogue-mercis").open`, "les mercis"); await dormir(450);
  await o.js(`document.querySelector("#mercis-liste input").click()`); await dormir(200);
  await o.voir("mercis"); await o.cliquer("#mercis-fermer");
  await o.cliquer("#btn-modifier"); await dormir(700);
  await o.voir("editeur");
  await o.js(`document.querySelectorAll(".ed-cadeau")[0].open=true;document.querySelectorAll(".ed-cadeau")[0].scrollIntoView({block:"start"})`); await dormir(200);
  await o.voir("editeur-cadeau");
  await o.cliquer("#btn-ajouter"); await dormir(500);
  await o.cliquer("#btn-enregistrer"); await dormir(700);
  await o.voir("editeur-erreur");
  await o.cliquer("#pn-fermer"); await dormir(700);
  await o.js("scrollTo(0,0)"); await o.voir("apercu");
  await o.cliquer("#bb-reprendre"); await dormir(500);
  await o.cliquer("#btn-annuler"); await o.cliquer("#btn-annuler"); await dormir(400);
  await o.cliquer("#pn-fermer");

  // Tout est pris, filtre vide, puis liste vide.
  for (const [i, c] of liste.entries()) for (let k = 0; k < c.parts; k++) await autre(c.id, ["Tom", "Léa", "Mamie", "Hugo", "Inès"][(i + k) % 5], 100 + i * 20 + k);
  await o.js(`dispatchEvent(new Event("focus"))`); await o.attendre(`document.documentElement.classList.contains("tout-pris")`, "tout est pris"); await dormir(4200);
  await o.js(`document.querySelector("#piste").scrollIntoView({block:"center"})`); await dormir(200);
  await o.voir("tout-pris");
  await o.cliquer("[data-filtre=libres]"); await o.js(`document.querySelector("#vide").scrollIntoView({block:"center"})`); await dormir(200);
  await o.voir("filtre-vide");
  const { liste: actuelle } = await etat();
  await poster(`${site}/api/admin`, { action: "enregistrer", base: actuelle.maj, liste: { ...actuelle, cadeaux: [] } });
  await o.aller(site + "/"); await o.attendre(`/Aucun/.test(document.querySelector("#liste-sous").textContent)`, "la liste vide"); await dormir(900);
  await o.voir("liste-vide", true);

  // Le serveur ne répond plus.
  o.taire(true);
  await o.e("Network.setBlockedURLs", { urls: ["*/api/etat*"] });
  await o.aller(site + "/"); await o.attendre(`/Impossible/.test(document.querySelector("#grille").textContent)`, "le message de panne"); await dormir(900);
  await o.voir("panne", true);
}
async function demo(cdp, theme, mobile, port) {
  const site = await lancerServeur(port), o = await onglet(cdp, `demo-${theme}`, mobile);
  await o.aller(`${site}/demo?theme=${theme}`);
  await o.attendre(`document.querySelector(".carte")`, "les paquets de la démo"); await dormir(2600);
  await o.voir("paquets", true);
}

const depart = Date.now();
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => finir(1));
try {
  const cdp = await brancher();
  const taches = [];
  let port = 8800 + (process.pid % 400) * 12;   // deux contrôles lancés ensemble ne se gênent pas
  for (const theme of ["noel", "anniversaire", "fete"]) for (const mobile of [false, true]) {
    if (SEUL && SEUL !== theme) continue;
    taches.push(() => parcours(cdp, theme, mobile, port++), () => demo(cdp, theme, mobile, port++));
  }
  // Six onglets à la fois : ils passent surtout leur temps à attendre les animations.
  await Promise.all(Array.from({ length: 6 }, async () => { for (let t; (t = taches.shift());) await t().catch(e => problemes.push(String(e.message || e))); }));
} catch (e) { problemes.push(String(e.stack || e)); }
if (problemes.length) console.error(`${problemes.length} problème(s) :\n- ` + problemes.join("\n- "));
else console.log(`OK : ${notes.length} écrans contrôlés en ${Math.round((Date.now() - depart) / 1000)} s.`);
await finir(problemes.length ? 1 : 0);
