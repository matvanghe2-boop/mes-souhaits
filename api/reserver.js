// POST /api/reserver : { action: "prendre" | "liberer", id, nom, message, jeton }
// La prise d'un cadeau est atomique (HSETNX) : si deux personnes cliquent en même temps,
// une seule l'obtient et l'autre reçoit 409 avec le nom de celle qui l'a eu.
// Cadeau à plusieurs : autant de places que de parts, chacune prise de la même façon.
import { redis, baseDisponible, CLES } from "./_lib/stockage.js";
import { json, erreurBase, lireCorps, texte, empreinte, lireListe, reservationPublique, reservationCommune, parCadeau, nombreDeParts, champPart, ID_VALIDE } from "./_lib/commun.js";

/** Réponse à celui qui a (déjà) sa place : sa réservation, et toutes les parts si le cadeau est à plusieurs. */
function servie(places, h, n) {
  const mienne = places.find(p => p.h === h);
  const corps = { ok: true, reservation: reservationPublique(mienne.brut) };
  if (n > 1) corps.parts = places.map(p => reservationPublique(p.brut)).filter(Boolean);
  return json(corps);
}
function complet(places, n) {
  const publiques = places.map(p => reservationPublique(p.brut)).filter(Boolean);
  const pub = publiques.length ? (n > 1 ? reservationCommune(publiques) : publiques[0]) : null;
  const corps = { erreur: "deja_pris", message: n > 1 ? "Toutes les parts sont déjà prises." : `${pub ? pub.nom : "Quelqu'un"} s'en occupe déjà.`, reservation: pub };
  if (n > 1) corps.parts = publiques;
  return json(corps, 409);
}

export async function POST(request) {
  if (!baseDisponible()) {
    return json({ erreur: "base_absente", message: "Les réservations ne sont pas encore activées." }, 503);
  }
  let corps;
  try { corps = await lireCorps(request, 5000); }
  catch (e) { return json({ erreur: e.message, message: "Requête invalide." }, e.statut || 400); }

  const action = corps.action;
  const id = texte(corps.id, 40);
  const jeton = texte(corps.jeton, 80);
  if (!ID_VALIDE.test(id)) return json({ erreur: "cadeau_inconnu", message: "Ce cadeau n'existe pas." }, 404);
  if (!/^[a-f0-9]{32,64}$/.test(jeton)) return json({ erreur: "jeton_invalide", message: "Recharge la page puis réessaie." }, 400);
  const h = empreinte(jeton);

  try {
    if (action === "prendre") {
      const nom = texte(corps.nom, 40).replace(/\s+/g, " ");
      const message = texte(corps.message, 140).replace(/\s+/g, " ");
      if (!nom) return json({ erreur: "nom_manquant", message: "Indique ton prénom." }, 400);

      const [listeBrute, avant] = await redis(["GET", CLES.liste], ["HGETALL", CLES.resa]);
      const cadeau = lireListe(listeBrute).cadeaux.find(c => c.id === id);
      if (!cadeau) return json({ erreur: "cadeau_inconnu", message: "Ce cadeau n'est plus dans la liste." }, 404);
      const n = nombreDeParts(cadeau);
      let places = parCadeau(avant).get(id) || [];
      if (places.some(p => p.h === h)) return servie(places, h, n);   // double clic
      if (places.length >= n) return complet(places, n);
      const entree = JSON.stringify({ nom, message, quand: Date.now(), h });
      for (let rang = 1; rang <= n; rang++) {
        const champ = champPart(id, rang);
        if (places.some(p => p.champ === champ)) continue;
        const [pose, apres] = await redis(["HSETNX", CLES.resa, champ, entree], ["HGETALL", CLES.resa]);
        places = parCadeau(apres).get(id) || [];
        // Deux envois du même navigateur au même instant : la place la plus basse reste, l'autre se rend.
        const miennes = places.filter(p => p.h === h);
        if (Number(pose) === 1) {
          if (miennes.length > 1 && miennes[0].champ !== champ) {
            await redis(["HDEL", CLES.resa, champ]);
            places = places.filter(p => p.champ !== champ);
          }
          await redis(["INCR", CLES.version]);
          return servie(places, h, n);
        }
        if (miennes.length) return servie(places, h, n);
      }
      return complet(places, n);
    }

    if (action === "liberer") {
      const [resa] = await redis(["HGETALL", CLES.resa]);
      const places = parCadeau(resa).get(id) || [];
      if (!places.length) return json({ ok: true });
      const miennes = places.filter(p => p.h === h);
      if (!miennes.length) {
        return json({ erreur: "pas_a_toi", message: "Seule la personne qui s'en occupe peut se retirer." }, 403);
      }
      await redis(["HDEL", CLES.resa, ...miennes.map(p => p.champ)], ["INCR", CLES.version]);
      return json({ ok: true });
    }

    return json({ erreur: "action_inconnue", message: "Action inconnue." }, 400);
  } catch (e) {
    return erreurBase(e);
  }
}
