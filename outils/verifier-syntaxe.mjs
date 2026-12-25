// Test de fumée du projet, lancé par .claude/verify.json à la fin de chaque tour de Claude.
// Vérifie, sans rien exécuter :
//   1. la syntaxe de chaque fichier .js / .mjs / .cjs ;
//   2. la syntaxe des blocs <script> écrits dans les pages HTML ;
//   3. que les fichiers locaux chargés par les pages (<script src>, <link href> de styles,
//      manifeste, icônes) existent bien.
// Sortie : code 0 si tout va bien, 1 sinon, avec la liste des problèmes.
import { readdirSync, readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { join, extname, relative, dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const racine = process.cwd();
const IGNORES = new Set(["node_modules", "android", "ios", "www", "dist", "build", "out",
  "coverage", "graphify-out", "supabase"]);
const problemes = [];
const tmp = mkdtempSync(join(tmpdir(), "verif-"));

function fichiers(dossier) {
  const liste = [];
  for (const e of readdirSync(dossier, { withFileTypes: true })) {
    if (e.name.startsWith(".") || IGNORES.has(e.name)) continue;
    const chemin = join(dossier, e.name);
    if (e.isDirectory()) liste.push(...fichiers(chemin));
    else liste.push(chemin);
  }
  return liste;
}

function verifierSyntaxe(chemin, nomAffiche) {
  const r = spawnSync(process.execPath, ["--check", chemin], { encoding: "utf8" });
  if (r.status !== 0) {
    const detail = (r.stderr || r.stdout || "").trim().split("\n").slice(0, 6).join("\n    ");
    problemes.push(`Syntaxe invalide : ${nomAffiche}\n    ${detail}`);
  }
}

const tous = fichiers(racine);
let nScripts = 0;

for (const f of tous) {
  if ([".js", ".mjs", ".cjs"].includes(extname(f).toLowerCase())) {
    verifierSyntaxe(f, relative(racine, f));
    nScripts++;
  }
}

let nBlocs = 0;
for (const page of tous.filter((f) => extname(f).toLowerCase() === ".html")) {
  const html = readFileSync(page, "utf8");
  const nomPage = relative(racine, page);

  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attributs = m[1];
    const type = (attributs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i) || [])[1] || "";
    const local = (attributs.match(/\bsrc\s*=\s*["']([^"']+)["']/i) || [])[1];
    if (local) {
      verifierLien(local, page, nomPage);
      continue;
    }
    if (type && !/^(module|text\/javascript|application\/javascript)$/i.test(type)) continue;
    if (!m[2].trim()) continue;
    nBlocs++;
    const temp = join(tmp, `bloc-${nBlocs}${type.toLowerCase() === "module" ? ".mjs" : ".cjs"}`);
    writeFileSync(temp, m[2]);
    verifierSyntaxe(temp, `${nomPage}, bloc <script> n°${nBlocs}`);
  }

  for (const m of html.matchAll(/<link\b([^>]*)>/gi)) {
    const rel = (m[1].match(/\brel\s*=\s*["']([^"']+)["']/i) || [])[1] || "";
    const href = (m[1].match(/\bhref\s*=\s*["']([^"']+)["']/i) || [])[1];
    if (href && /stylesheet|manifest|icon/i.test(rel)) verifierLien(href, page, nomPage);
  }
}

function verifierLien(lien, page, nomPage) {
  if (/^([a-z]+:|\/\/|#|data:)/i.test(lien) || lien.startsWith("/api/") || lien.includes("{")) return;
  const propre = decodeURI(lien.split(/[?#]/)[0]);
  if (!propre) return;
  const cible = propre.startsWith("/") ? join(racine, propre) : resolve(dirname(page), propre);
  if (!existsSync(cible)) problemes.push(`Fichier introuvable : ${lien} (chargé par ${nomPage})`);
}

rmSync(tmp, { recursive: true, force: true });

if (problemes.length) {
  console.error(`${problemes.length} problème(s) :\n- ` + problemes.join("\n- "));
  process.exit(1);
}
console.log(`OK : ${nScripts} fichier(s) JavaScript et ${nBlocs} bloc(s) <script> vérifiés, liens locaux présents.`);

// Puis les essais du serveur (parts, réservations, page gardée, mercis), sur une base en mémoire.
process.exit(spawnSync(process.execPath, [join(racine, "outils/tester.mjs")], { stdio: "inherit" }).status ?? 1);
