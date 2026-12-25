// Tests du serveur, sur la base en mémoire (rien n'est envoyé en ligne) :  node outils/tester.mjs
// Aussi lancés par outils/verifier-syntaxe.mjs.
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

process.env.NOEL_MEMOIRE = "1";
process.env.ADMIN_KEY = "cle-de-test";
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(racine);
const charger = f => import(pathToFileURL(path.join(racine, f)).href);
const page = await charger("api/page.js"), etat = await charger("api/etat.js");
const reserver = await charger("api/reserver.js"), administrer = await charger("api/admin.js");
const { redis, CLES } = await charger("api/_lib/stockage.js");

const BASE = "http://localhost";
const lire = async r => ({ statut: r.status, corps: await r.json(), entetes: r.headers });
const poster = (module, corps, entetes = {}) => module.POST(new Request(`${BASE}/`, { method: "POST", headers: entetes, body: JSON.stringify(corps) })).then(lire);
const voir = () => etat.GET(new Request(`${BASE}/api/etat`)).then(lire);
const admin = corps => poster(administrer, corps, { "x-cle-admin": "cle-de-test" });
const jeton = n => String(n).padStart(32, "a");
const prendre = (id, n, nom = `Personne ${n}`) => poster(reserver, { action: "prendre", id, nom, message: "", jeton: jeton(n) });
const rendre = (id, n) => poster(reserver, { action: "liberer", id, jeton: jeton(n) });
const cadeau = (id, plus = {}) => ({ id, emoji: "🎁", nom: `Cadeau ${id}`, note: "", prix: "120 €", ou: "", details: "", lien: "", coeur: false, papier: 1, suggestion: "", mot: "", ...plus });
const enregistrer = async (cadeaux, config = {}) => admin({ action: "enregistrer", liste: { config, cadeaux } });
const vider = () => redis(["DEL", CLES.liste], ["DEL", CLES.resa], ["DEL", CLES.version], ["DEL", CLES.mercis || "noel:mercis"]);

const essais = {
  "la page est gardée une minute par Vercel, et ne contient ni cadeau ni prénom": async () => {
    await enregistrer([cadeau("velo", { nom: "Un vélo secret" })], { titre: "Ma liste de", motDore: "test" });
    await prendre("velo", 1, "Prénom-secret");
    const r = await page.GET(new Request(`${BASE}/`));
    assert.match(r.headers.get("cache-control"), /s-maxage=60/);
    assert.match(r.headers.get("cache-control"), /max-age=0/);
    const html = await r.text();
    assert.ok(html.includes("<em>test</em>") && !html.includes("vélo secret") && !html.includes("Prénom-secret"));
  },
  "une réservation se voit tout de suite, l'état n'est jamais gardé": async () => {
    await enregistrer([cadeau("velo")]);
    assert.equal((await voir()).corps.reservations.velo, undefined);
    await prendre("velo", 1, "Ana");
    const e = await voir();
    assert.equal(e.corps.reservations.velo.nom, "Ana");
    assert.equal(e.entetes.get("cache-control"), "no-store");
  },
  "une liste et une réservation d'avant se lisent sans migration": async () => {
    const { parts, ...vieux } = cadeau("velo");
    await redis(["SET", CLES.liste, JSON.stringify({ exemple: false, maj: 5, config: { theme: "noel" }, cadeaux: [vieux] })],
      ["HSETNX", CLES.resa, "velo", JSON.stringify({ nom: "Ana", message: "ok", quand: 12, h: "f".repeat(64) })]);
    assert.deepEqual((await voir()).corps.reservations.velo, { nom: "Ana", message: "ok", quand: 12, cle: "f".repeat(16) });
    assert.equal((await prendre("velo", 2)).statut, 409);
  },
  "deux personnes en même temps sur un cadeau simple : une seule l'obtient": async () => {
    await enregistrer([cadeau("velo")]);
    const r = await Promise.all([prendre("velo", 1), prendre("velo", 2)]);
    assert.deepEqual(r.map(x => x.statut).sort(), [200, 409]);
  },
  "à plusieurs : cinq personnes en même temps sur trois parts, trois servies": async () => {
    await enregistrer([cadeau("velo", { parts: 3 })]);
    const r = await Promise.all([1, 2, 3, 4, 5].map(n => prendre("velo", n)));
    assert.deepEqual(r.map(x => x.statut).sort(), [200, 200, 200, 409, 409]);
    const e = (await voir()).corps;
    assert.equal(e.parts.velo.length, 3);
    assert.ok(e.reservations.velo, "complet : l'ancienne page le voit pris");
  },
  "à plusieurs : les deux dernières parts demandées ensemble ne débordent pas": async () => {
    await enregistrer([cadeau("velo", { parts: 2 })]);
    await prendre("velo", 1);
    const r = await Promise.all([prendre("velo", 2), prendre("velo", 3)]);
    assert.deepEqual(r.map(x => x.statut).sort(), [200, 409]);
  },
  "à plusieurs : un double clic ne prend qu'une part, et chacun ne rend que la sienne": async () => {
    await enregistrer([cadeau("velo", { parts: 4 })]);
    await Promise.all([prendre("velo", 1), prendre("velo", 1), prendre("velo", 1)]);
    let e = (await voir()).corps;
    assert.equal(e.parts.velo.length, 1);
    assert.equal(e.reservations.velo, undefined, "il reste des parts : l'ancienne page le voit libre");
    await prendre("velo", 2);
    assert.equal((await rendre("velo", 3)).statut, 403);
    assert.equal((await rendre("velo", 1)).statut, 200);
    e = (await voir()).corps;
    assert.deepEqual(e.parts.velo.map(p => p.nom), ["Personne 2"]);
  },
  "une réservation simple devient la première part quand le cadeau passe à plusieurs": async () => {
    await enregistrer([cadeau("velo")]);
    await prendre("velo", 1, "Ana");
    await enregistrer([cadeau("velo", { parts: 3 })]);
    await prendre("velo", 2, "Bob");
    assert.deepEqual((await voir()).corps.parts.velo.map(p => p.nom), ["Ana", "Bob"]);
  },
  "pas moins de parts que de personnes, et l'éditeur d'avant n'efface pas les parts": async () => {
    await enregistrer([cadeau("velo", { parts: 4 })]);
    for (const n of [1, 2, 3]) await prendre("velo", n);
    const r = await enregistrer([cadeau("velo", { parts: 2 })]);
    assert.equal(r.statut, 400);
    assert.equal(r.corps.erreurs[0].champ, "parts");
    const ancien = await enregistrer([cadeau("velo")]);
    assert.equal(ancien.statut, 200);
    assert.equal(ancien.corps.liste.cadeaux[0].parts, 4);
  },
  "retirer un cadeau, le libérer ou tout vider emporte toutes ses parts": async () => {
    await enregistrer([cadeau("velo", { parts: 3 }), cadeau("livre", { parts: 2 })]);
    for (const n of [1, 2]) { await prendre("velo", n); await prendre("livre", n); }
    await admin({ action: "liberer", id: "velo" });
    assert.equal((await voir()).corps.parts.velo, undefined);
    await enregistrer([cadeau("velo", { parts: 3 })]);
    const [reste] = await redis(["HGETALL", CLES.resa]);
    assert.equal(reste.length, 0);
  },
  "les mercis : pour l'admin seulement, gardés, puis effacés avec l'occasion": async () => {
    await enregistrer([cadeau("velo")]);
    const { corps } = await prendre("velo", 1, "Ana");
    const cle = corps.reservation.cle;
    assert.equal((await poster(administrer, { action: "mercis" })).statut, 401);
    assert.equal((await admin({ action: "remercier", id: "velo", cle, fait: true })).statut, 200);
    assert.deepEqual((await admin({ action: "mercis" })).corps.mercis, [`velo:${cle}`]);
    assert.ok(!JSON.stringify((await voir()).corps).includes("merci"));
    await admin({ action: "remercier", id: "velo", cle, fait: false });
    assert.deepEqual((await admin({ action: "mercis" })).corps.mercis, []);
    await admin({ action: "remercier", id: "velo", cle, fait: true });
    await admin({ action: "vider" });
    assert.deepEqual((await admin({ action: "mercis" })).corps.mercis, []);
  }
};

let rates = 0;
for (const [nom, essai] of Object.entries(essais)) {
  await vider();
  try { await essai(); console.log(`OK    ${nom}`); }
  catch (e) { rates++; console.error(`RATÉ  ${nom}\n      ${String(e.message).split("\n").slice(0, 3).join(" ")}`); }
}
console.log(`${Object.keys(essais).length - rates} essai(s) sur ${Object.keys(essais).length} réussis.`);
process.exit(rates ? 1 : 0);
