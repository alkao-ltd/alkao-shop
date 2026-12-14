import { doc, getDoc, setDoc, updateDoc, collection, getDocs } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js";

const PATRON = "CcX2yCoYiaPWejBsRNgF06nX6Go2";
const JOUR = 86400000;
const { auth, db } = window.__alkao;
let tarifs = {};

const el = (h) => { const d = document.createElement("div"); d.innerHTML = h.trim(); return d.firstChild; };
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const ms = (t) => { if (!t) return null; if (typeof t.toMillis === "function") return t.toMillis(); const n = Number(t); return Number.isFinite(n) ? n : null; };
const fmt = (m) => (m ? new Date(m).toLocaleDateString("fr-FR") : "—");

const S_IN = "width:100%;box-sizing:border-box;padding:10px;margin:4px 0 12px;border:1px solid #999;border-radius:8px;font-size:16px";
const S_BT = "padding:10px 14px;border:0;border-radius:8px;background:#111;color:#fff;font-weight:700;font-size:15px;margin:4px 4px 4px 0";

const bouton = el('<button id="btn-patron" style="display:none;position:fixed;right:12px;bottom:12px;z-index:9998;padding:12px 16px;border:0;border-radius:24px;background:#111;color:#fff;font-weight:700;font-size:15px">⚙ Espace patron</button>');
const ecran = el(`
<div id="ecran-patron" style="display:none;position:fixed;inset:0;z-index:9999;background:#fff;color:#111;overflow:auto;padding:16px">
  <h2 style="margin-top:0">Espace patron</h2>
  <label>Prix 1 mois (FCFA)<input id="p1" type="number" style="${S_IN}"></label>
  <label>Prix 90 jours (FCFA)<input id="p3" type="number" style="${S_IN}"></label>
  <label>Lien Chariow 1 mois<input id="u1" type="text" style="${S_IN}"></label>
  <label>Lien Chariow 90 jours<input id="u3" type="text" style="${S_IN}"></label>
  <label>Durée d'essai (jours) pour les nouveaux inscrits<input id="pj" type="number" style="${S_IN}"></label>
  <button id="p-save" style="${S_BT}">Enregistrer</button>
  <button id="p-close" style="${S_BT};background:#666">Fermer</button>
  <p id="p-msg" style="font-weight:700"></p>
  <h3>Abonnés</h3>
  <p id="p-stats"></p>
  <div id="liste"></div>
</div>`);
document.body.appendChild(bouton);
document.body.appendChild(ecran);
const $ = (s) => ecran.querySelector(s);
const msg = (t) => { $("#p-msg").textContent = t; };

function prixTexte(n) { return Number(n).toLocaleString("fr-FR"); }

function appliquer() {
  [["lien-achat-1", "price1", "buy1"], ["lien-achat-3", "price3", "buy3"]].forEach(([id, p, u]) => {
    const a = document.getElementById(id);
    if (!a) return;
    if (tarifs[u]) a.href = tarifs[u];
    if (tarifs[p] > 0) a.textContent = a.textContent.replace(/[\d\s\u202f\u00a0]+FCFA/, " " + prixTexte(tarifs[p]) + " FCFA");
  });
}

async function chargerTarifs() {
  try {
    const s = await getDoc(doc(db, "config", "tarifs"));
    tarifs = s.exists() ? s.data() : {};
  } catch (e) { tarifs = {}; }
  appliquer();
}

function remplir() {
  $("#p1").value = tarifs.price1 || 2000;
  $("#p3").value = tarifs.price3 || 5000;
  $("#u1").value = tarifs.buy1 || (document.getElementById("lien-achat-1") || {}).href || "";
  $("#u3").value = tarifs.buy3 || (document.getElementById("lien-achat-3") || {}).href || "";
  $("#pj").value = tarifs.essaiJours != null ? tarifs.essaiJours : 90;
}

async function enregistrer() {
  const v = (id) => $("#" + id).value.trim();
  const data = { price1: Number(v("p1")), price3: Number(v("p3")), buy1: v("u1"), buy3: v("u3"), essaiJours: Math.round(Number(v("pj"))) };
  if (!(data.price1 > 0 && data.price3 > 0)) return msg("Prix invalide");
  if (!(data.essaiJours >= 1 && data.essaiJours <= 3650)) return msg("Durée d'essai invalide");
  try {
    await setDoc(doc(db, "config", "tarifs"), data);
    tarifs = data;
    appliquer();
    msg("Enregistré ✔");
  } catch (e) { msg("Erreur : " + e.message); }
}

async function charger() {
  const zone = $("#liste");
  zone.textContent = "Chargement…";
  try {
    const s = await getDocs(collection(db, "abonnements"));
    const now = Date.now();
    const rows = [];
    s.forEach((d) => {
      const x = d.data();
      const debut = ms(x.debutEssai);
      const exp = ms(x.expireLe);
      const jours = x.essaiJours != null ? Number(x.essaiJours) : 90;
      const finEssai = debut ? debut + jours * JOUR : 0;
      const fin = Math.max(exp || 0, finEssai);
      const etat = exp && exp > now ? "Abonné" : finEssai > now ? "Essai" : "Expiré";
      rows.push({ id: d.id, debut, exp, fin, etat });
    });
    rows.sort((a, b) => (b.debut || 0) - (a.debut || 0));
    const c = (e) => rows.filter((r) => r.etat === e).length;
    $("#p-stats").textContent = rows.length + " au total · " + c("Abonné") + " abonnés · " + c("Essai") + " en essai · " + c("Expiré") + " expirés";
    zone.innerHTML = rows.map((r) => `
      <div style="border:1px solid #ccc;border-radius:8px;padding:10px;margin-bottom:8px">
        <b>${esc(r.id.slice(0, 8))}…${r.id === PATRON ? " (vous)" : ""}</b> — ${r.etat}<br>
        Début : ${fmt(r.debut)} · Fin : ${fmt(r.fin)}<br>
        <button data-a="1" data-id="${esc(r.id)}" style="${S_BT}">+1 mois</button>
        <button data-a="3" data-id="${esc(r.id)}" style="${S_BT}">+3 mois</button>
        <button data-a="0" data-id="${esc(r.id)}" style="${S_BT};background:#b00020">Suspendre</button>
      </div>`).join("") || "Aucun abonné pour le moment.";
  } catch (e) { zone.textContent = "Erreur : " + e.message; }
}

async function action(id, a) {
  const ref = doc(db, "abonnements", id);
  try {
    if (a === "0") {
      if (!confirm("Suspendre ce compte ?")) return;
      await updateDoc(ref, { expireLe: 0, essaiJours: 0 });
    } else {
      const s = await getDoc(ref);
      const x = s.exists() ? s.data() : {};
      const base = Math.max(Date.now(), ms(x.expireLe) || 0);
      await updateDoc(ref, { expireLe: base + Number(a) * 30 * JOUR });
    }
    msg("Fait ✔");
    charger();
  } catch (e) { msg("Erreur : " + e.message); }
}

bouton.addEventListener("click", () => { remplir(); msg(""); ecran.style.display = "block"; charger(); });
$("#p-close").addEventListener("click", () => { ecran.style.display = "none"; });
$("#p-save").addEventListener("click", enregistrer);
$("#liste").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-id]");
  if (b) action(b.dataset.id, b.dataset.a);
});

onAuthStateChanged(auth, async (u) => {
  bouton.style.display = "none";
  ecran.style.display = "none";
  if (!u) return;
  await chargerTarifs();
  if (u.uid === PATRON) bouton.style.display = "block";
});
