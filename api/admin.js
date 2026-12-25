// POST /api/admin (en-tête x-cle-admin obligatoire)
//   { action: "verifier" }
//   { action: "enregistrer", liste, base }   base = valeur "maj" de la liste sur laquelle tu as travaillé
//   { action: "liberer", id }                 libère n'importe quel cadeau
//   { action: "vider" }                       libère toutes les réservations (nouvelle occasion)
//   { action: "mercis" }                      qui a déjà été remercié ; rien n'en sort ailleurs
//   { action: "remercier", id, cle, fait }    coche ou décoche un merci (cle = clé publique de la personne)
import { redis, baseDisponible, CLES } from "./_lib/stockage.js";
import { json, erreurBase, lireCorps, memeSecret, nettoyerListe, lireListe, texte, parCadeau, nombreDeParts, champsDe, ID_VALIDE } from "./_lib/commun.js";

export async function POST(request) {
  const attendue = process.env.ADMIN_KEY;
  if (!attendue) return json({ erreur: "admin_non_configure", message: "Le mode admin n'est pas configuré." }, 503);
  const fournie = request.headers.get("x-cle-admin") || "";
  if (!fournie || !memeSecret(fournie, attendue)) {
    return json({ erreur: "cle_invalide", message: "Ce lien admin n'est pas valide." }, 401);
  }

  let corps;
  try { corps = await lireCorps(request); }
  catch (e) { return json({ erreur: e.message, message: "Requête invalide." }, e.statut || 400); }

  if (corps.action === "verifier") return json({ ok: true, base: baseDisponible() });
  if (!baseDisponible()) {
    return json({ erreur: "base_absente", message: "La base de données n'est pas encore branchée." }, 503);
  }

  try {
    if (corps.action === "enregistrer") {
      const { liste, erreurs } = nettoyerListe(corps.liste);
      if (erreurs.length) return json({ erreur: "liste_invalide", message: "Quelques champs sont à corriger.", erreurs }, 400);

      const [brut, resaBrut] = await redis(["GET", CLES.liste], ["HGETALL", CLES.resa]);
      const actuelle = lireListe(brut);
      if (corps.base !== undefined && Number(corps.base) !== Number(actuelle.maj || 0)) {
        return json({ erreur: "liste_modifiee", message: "La liste a été modifiée depuis un autre écran.", liste: actuelle }, 409);
      }
      const recus = new Map((Array.isArray(corps.liste.cadeaux) ? corps.liste.cadeaux : []).map(g => [String(g && g.id), g]));
      const prises = parCadeau(resaBrut), tropPeu = [];
      for (const c of liste.cadeaux) {
        // Un éditeur ouvert avant l'arrivée des parts ne les envoie pas : on garde celles de la liste.
        if (recus.get(c.id).parts === undefined) c.parts = nombreDeParts(actuelle.cadeaux.find(x => x.id === c.id));
        const k = (prises.get(c.id) || []).length;
        if (k > c.parts) tropPeu.push({ id: c.id, champ: "parts", message: `${k} personnes ont déjà pris une part : garde au moins ${k} parts, ou libère ce cadeau.` });
      }
      if (tropPeu.length) return json({ erreur: "liste_invalide", message: "Quelques champs sont à corriger.", erreurs: tropPeu }, 400);
      liste.maj = Date.now();
      // Un cadeau supprimé emporte sa réservation.
      const ids = new Set(liste.cadeaux.map(c => c.id));
      const orphelins = [];
      const t = Array.isArray(resaBrut) ? resaBrut : [];
      for (let i = 0; i < t.length; i += 2) if (!ids.has(String(t[i]).split("#")[0])) orphelins.push(t[i]);
      const commandes = [["SET", CLES.liste, JSON.stringify(liste)]];
      if (orphelins.length) commandes.push(["HDEL", CLES.resa, ...orphelins]);
      commandes.push(["INCR", CLES.version]);
      await redis(...commandes);
      return json({ ok: true, liste });
    }

    if (corps.action === "vider") {
      // Nouvelle occasion : toutes les réservations sont libérées d'un coup.
      await redis(["DEL", CLES.resa], ["DEL", CLES.mercis], ["INCR", CLES.version]);
      return json({ ok: true });
    }

    if (corps.action === "liberer") {
      const id = texte(corps.id, 40);
      if (!ID_VALIDE.test(id)) return json({ erreur: "cadeau_inconnu", message: "Ce cadeau n'existe pas." }, 404);
      await redis(["HDEL", CLES.resa, ...champsDe(id)], ["INCR", CLES.version]);
      return json({ ok: true });
    }

    if (corps.action === "mercis") {
      const [plat] = await redis(["HGETALL", CLES.mercis]);
      return json({ ok: true, mercis: (Array.isArray(plat) ? plat : []).filter((_, i) => i % 2 === 0) });
    }

    if (corps.action === "remercier") {
      const id = texte(corps.id, 40), cle = texte(corps.cle, 40);
      if (!ID_VALIDE.test(id) || !/^[a-f0-9]{16}$/.test(cle)) return json({ erreur: "merci_inconnu", message: "Ce merci n'existe pas." }, 404);
      await redis(corps.fait ? ["HSETNX", CLES.mercis, `${id}:${cle}`, "1"] : ["HDEL", CLES.mercis, `${id}:${cle}`]);
      return json({ ok: true });
    }

    return json({ erreur: "action_inconnue", message: "Action inconnue." }, 400);
  } catch (e) {
    return erreurBase(e);
  }
}
