'use strict';
// Aucune donnée personnelle ici : noms, montants et dates viennent du classeur.
const STOCK = 'mes-revenus';
const MOIS = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];

let etat = { url: '', cle: '', donnees: null, file: [], maj: null };
try { Object.assign(etat, JSON.parse(localStorage.getItem(STOCK)) || {}); } catch (e) {}
const choix = { vue: 'revenus', annee: null, pers: 0, depart: 0, ret: 0 };
let message = '', enCours = false, structure = false;
// L'onglet des échelons n'est plus affiché : ses données ne sont pas gardées sur l'appareil.
const alleger = () => { if (etat.donnees) delete etat.donnees.indices; };
alleger();

const $ = s => document.querySelector(s);
const sauver = () => { try { localStorage.setItem(STOCK, JSON.stringify(etat)); } catch (e) { message = 'Enregistrement impossible sur cet appareil'; } };
const h = t => String(t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = v => typeof v === 'number' ? v : null;
const euros = (v, dec = 0) => v === null ? '—' : v.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: dec, maximumFractionDigits: dec });
const ecart = v => v === null ? '' : `<span class="${v < 0 ? 'moins' : 'plus'}">${v > 0 ? '+' : ''}${euros(v)}</span>`;
const somme = l => l.some(v => v !== null) ? Math.round(l.reduce((a, v) => a + (v || 0), 0) * 100) / 100 : null;
const dateFr = s => /^\d{4}-/.test(s) ? new Date(s + 'T12:00').toLocaleDateString('fr-FR') : String(s);
const aujourdhui = () => new Date().toLocaleDateString('sv-SE');
const nomPropre = s => String(s).trim().toLowerCase().replace(/(^|[\s-])\S/g, c => c.toUpperCase());

/* ---------- Lecture des cellules ---------- */
const val = (s, r, c) => ((etat.donnees[s].v[r] || [])[c]) ?? '';
const estFormule = (s, r, c) => etat.donnees[s].f.includes(r + ',' + c);

// Google Sheets peut avoir lu « 02 Février » comme une date (2026-02-02) : le mois est alors au milieu.
const numeroMois = x => { const d = /^\d{4}-(\d\d)-/.exec(x); return d ? +d[1] : parseInt(x, 10); };

// Onglet « Mensuel » : une ligne par mois. Les colonnes sont retrouvées par leur titre
// (« Net <prénom> » pour chaque personne, « Impôt »).
function lireMois() {
  const g = etat.donnees.mois.v;
  const titres = g[0].map(String);
  const rangs = {}, annees = new Set();
  g.forEach((l, r) => {
    if (r && typeof l[0] === 'number') { annees.add(l[0]); rangs[l[0] + '/' + (numeroMois(l[1]) - 1)] = r; }
  });
  const colonnes = titres.map((t, c) => /^Net /.test(t) ? c : -1).filter(c => c >= 0);
  const noms = colonnes.map(c => titres[c].slice(4));
  const impotCol = titres.indexOf('Impôt');
  const lire = (a, m, c) => rangs[a + '/' + m] === undefined || c === undefined ? null : num(val('mois', rangs[a + '/' + m], c));
  const net = (a, m, p) => lire(a, m, colonnes[p]);
  const impot = (a, m) => lire(a, m, impotCol);
  const caseNet = (a, m, p) => ({ s: 'mois', r: rangs[a + '/' + m], c: colonnes[p] });
  const caseImpot = (a, m) => ({ s: 'mois', r: rangs[a + '/' + m], c: impotCol });
  const rbt = a => {
    const r = etat.donnees.regul.v.findIndex(l => l[0] === a);
    return r < 0 ? null : { s: 'regul', r, c: 1 };
  };
  return { annees: [...annees].sort((a, b) => a - b), noms, net, impot, caseNet, caseImpot, rbt };
}

// Colonne d'une personne dans « Evolution salaires ».
const colonneAnnuelle = nom => etat.donnees.annuel.v[0].findIndex(t => String(t).trim().toLowerCase() === nom.toLowerCase());

function lireCarriere() {
  const g = etat.donnees.annuel.v, m = lireMois();
  const noms = m.noms, cols = noms.map(colonneAnnuelle);
  const lignes = [], notes = [];
  g.forEach((l, r) => {
    const a = l[0];
    if (typeof a !== 'number') { if (r && String(a).trim()) notes.push(String(a)); return; }
    const v = cols.map((c, p) => {
      if (c < 0) return null;
      // Une formule est recalculée depuis les mois, pour suivre les saisies hors connexion.
      if (estFormule('annuel', r, c) && m.annees.includes(a)) return somme(MOIS.map((_, i) => m.net(a, i, p)));
      return num(val('annuel', r, c));
    });
    lignes.push({ a, r, v, total: somme(v) });
  });
  // Seules les dernières années vides sont masquées : un 0 saisi est une vraie valeur.
  while (lignes.length && lignes[lignes.length - 1].total === null) lignes.pop();
  return { noms, cols, lignes, notes };
}

function lireRetraite(p) {
  const g = etat.donnees.retraite.v, c = 1 + p * 5;
  const lignes = [];
  g.forEach((l, r) => {
    if (r < 2 || (l[0] ?? '') === '') return;
    lignes.push({ r, date: l[0], pension: num(l[c]), trim: l[c + 1] ?? '', decote: num(l[c + 2]), age: l[c + 3] ?? '', reste: l[c + 4] ?? '' });
  });
  return { nom: nomPropre(val('retraite', 0, c)), lignes };
}

/* ---------- Graphiques ---------- */
const court = v => Math.abs(v) >= 1000 ? (v / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' k' : String(v);
// Barres : series = [{couleur, valeurs[]}], empilées ou côte à côte.
function barres(etiquettes, series, infos, empile) {
  const L = 360, H = 170, g = 34, bas = 18;
  const totaux = etiquettes.map((_, i) => empile ? series.reduce((a, s) => a + (s.valeurs[i] || 0), 0) : Math.max(...series.map(s => s.valeurs[i] || 0)));
  const brut = Math.max(1, ...totaux);
  const pas = [1, 2, 2.5, 5, 10].map(k => k * 10 ** Math.floor(Math.log10(brut / 3))).find(x => brut / x <= 4);
  const max = Math.ceil(brut / pas) * pas;
  const y = v => (H - bas) - v / max * (H - bas - 8);
  let svg = '';
  for (let v = 0; v <= max; v += pas) svg += `<line x1="${g}" x2="${L}" y1="${y(v)}" y2="${y(v)}"/><text x="${g - 4}" y="${y(v) + 4}" text-anchor="end">${court(v)}</text>`;
  const w = (L - g) / etiquettes.length;
  const saut = Math.ceil(etiquettes.length / 12);
  etiquettes.forEach((e, i) => {
    const x = g + i * w;
    let cumul = 0;
    const n = empile ? 1 : series.length, lb = Math.max(2, (w - 3) / n - (n > 1 ? 1 : 0));
    series.forEach((s, k) => {
      const v = s.valeurs[i] || 0;
      if (v <= 0) return;
      const haut = y(cumul + v), h0 = Math.max(0, y(cumul) - haut - (empile && cumul ? 2 : 0));
      const px = x + 1.5 + (empile ? 0 : k * (lb + 1)), r = Math.min(3, lb / 2, h0);
      svg += `<path fill="${s.couleur}" d="M${px} ${haut + h0}V${haut + r}q0-${r} ${r}-${r}h${lb - 2 * r}q${r} 0 ${r} ${r}V${haut + h0}z"/>`;
      if (empile) cumul += v;
    });
    if (i % saut === 0) svg += `<text x="${x + w / 2}" y="${H - 4}" text-anchor="middle">${h(e)}</text>`;
    svg += `<rect x="${x}" y="0" width="${w}" height="${H - bas}" fill="transparent" data-info="${h(infos[i])}" tabindex="0"><title>${h(infos[i])}</title></rect>`;
  });
  return `<svg viewBox="0 0 ${L} ${H}" role="img" aria-label="Graphique, valeurs détaillées dans la liste ci-dessous">${svg}</svg><p class="lecture" aria-live="polite">Touchez une barre pour le détail.</p>`;
}
const legende = l => `<div class="legende">${l.map(([c, t]) => `<span><i style="background:${c}"></i>${h(t)}</span>`).join('')}</div>`;
const COULEURS = ['var(--a)', 'var(--b)', 'var(--c)', 'var(--d)', 'var(--e)'];
const puces = (cle, libelles) => `<div class="puces">${libelles.map((t, i) => `<button data-choix="${cle}" data-v="${i}" aria-pressed="${choix[cle] === i}">${h(t)}</button>`).join('')}</div>`;

/* ---------- Saisie ---------- */
// Mois et régularisations sont repérés par l'année (a) et le mois (m), pas par leur ligne :
// ajouter une année ou trier le classeur ne déplace aucune saisie.
function reperer(x) {
  if (x.s === 'mois') return { ...x, a: val('mois', x.r, 0), m: numeroMois(val('mois', x.r, 1)) };
  if (x.s === 'regul') return { ...x, a: val('regul', x.r, 0) };
  return x;
}
function ligne(e) {
  if (e.s !== 'mois' && e.s !== 'regul') return e.r;
  return etat.donnees[e.s].v.findIndex(l => l[0] === e.a && (e.s === 'regul' || numeroMois(l[1]) === e.m));
}
let champs = [];
// Jusqu'en 2001, la paie était en francs. Le classeur reste en euros (taux officiel fixe).
const FRANC = 6.55957, DERNIERE_ANNEE_FRANC = 2001;
let devise = 'F';
const enEuros = n => Math.round(n / FRANC * 100) / 100;
const estMontant = x => x.type === 'montant' || x.type === 'remboursement';
function ouvrir(titre, liste, annee) {
  if (structure) { message = 'Classeur en cours de modification, patientez'; afficherEtat(); return; }
  champs = liste.filter(x => !estFormule(x.s, x.r, x.c)).map(reperer);
  const f = $('#formulaire');
  const francs = annee <= DERNIERE_ANNEE_FRANC && champs.some(estMontant);
  const choixDevise = francs ? `<label>Montants saisis en<select name="devise"><option value="F" ${devise === 'F' ? 'selected' : ''}>Francs (conversion automatique en euros)</option><option value="E" ${devise === 'E' ? 'selected' : ''}>Euros</option></select></label><p class="gris">1 € = 6,55957 F. Les montants déjà enregistrés sont affichés en euros et ne sont pas reconvertis.</p>` : '';
  f.innerHTML = `<h2>${h(titre)}</h2>` + choixDevise + champs.map((x, i) => {
    const v = val(x.s, x.r, x.c);
    let montre = v;
    if (typeof v === 'number') montre = String(x.type === 'decote' ? Math.round(v * 10000) / 100 : x.type === 'remboursement' ? Math.abs(v) : v).replace('.', ',');
    const sens = x.type === 'remboursement' ? `<select name="s${i}" aria-label="Sens"><option value="1">Remboursement reçu</option><option value="-1" ${v < 0 ? 'selected' : ''}>Somme à reverser</option></select>` : '';
    const mode = x.type === 'date' ? 'type="date"' : x.type === 'texte' ? 'type="text"' : `type="text" inputmode="${x.type === 'decote' ? 'text' : 'decimal'}"`;
    return `<label>${h(x.libelle)}${sens}<input name="c${i}" ${mode} value="${h(montre)}">${francs && estMontant(x) ? `<span class="apercu" data-apercu="${i}"></span>` : ''}</label>`;
  }).join('') + `<p class="moins" id="erreur"></p><div class="boutons"><button type="button" data-fermer>Annuler</button><button class="principal" value="ok">Enregistrer</button></div>`;
  $('#fiche').showModal();
}

function convertir(x, texte, sens) {
  const t = texte.trim();
  if (t === '') return '';
  if (x.type === 'texte' || x.type === 'date') return t;
  const n = Number(t.replace(/[\s\u00a0\u202f€%]/g, '').replace(',', '.').replace('−', '-'));
  if (!Number.isFinite(n)) return null;
  if (x.type === 'decote') return n === 0 ? 0 : (t.startsWith('+') ? n : -Math.abs(n)) / 100;
  if (x.type === 'remboursement') return Math.abs(n) * sens;
  return n;
}

// Montre l'équivalent en euros pendant la saisie en francs.
function apercus() {
  const f = $('#formulaire').elements;
  if (f.devise) devise = f.devise.value;
  document.querySelectorAll('[data-apercu]').forEach(s => {
    const i = +s.dataset.apercu, saisi = f['c' + i];
    const n = convertir(champs[i], saisi.value, 1);
    s.textContent = devise === 'F' && saisi.value !== saisi.defaultValue && typeof n === 'number' ? '= ' + euros(enEuros(Math.abs(n)), 2) : '';
  });
}
$('#formulaire').addEventListener('input', apercus);
$('#formulaire').addEventListener('change', apercus);

function modifier(champ, v) {
  const x = { ...champ, r: ligne(champ) };
  if (x.r < 0) return;
  const ancien = val(x.s, x.r, x.c);
  if (ancien === v) return;
  const g = etat.donnees[x.s].v, largeur = g[0].length;
  while (g.length <= x.r) g.push(Array(largeur).fill(''));
  g[x.r][x.c] = v;
  const deja = etat.file.find(e => e.s === x.s && ligne(e) === x.r && e.c === x.c && !e.parti);
  if (deja) deja.v = v; else etat.file.push({ s: x.s, r: x.r, c: x.c, k: x.s === 'mois' ? String(etat.donnees.mois.v[0][x.c]) : undefined, a: x.a, m: x.m, v, old: ancien });
}

$('#formulaire').addEventListener('submit', e => {
  if (validerReleve(e) || validerBulletins(e)) return;
  if (e.submitter?.value === 'annee') {
    const a = Number(e.target.elements.annee.value.trim());
    const refus = !Number.isInteger(a) || a < 1950 || a > 2100 ? 'Saisissez une année entre 1950 et 2100.'
      : lireMois().annees.includes(a) ? `${a} existe déjà.`
      : !navigator.onLine ? 'Connexion nécessaire pour ajouter une année.'
      : enCours ? 'Synchronisation en cours, réessayez dans un instant.' : '';
    if (refus) { e.preventDefault(); $('#erreur').textContent = refus; }
    else synchroniser({ type: 'ajouter', annee: a });
    return;
  }
  if (e.submitter?.value === 'personne') {
    const nom = e.target.elements.nom.value.trim(), noms = lireMois().noms;
    const refus = !/^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ' -]{0,19}$/.test(nom) || nom.toLowerCase() === 'total' ? 'Saisissez un prénom (lettres, 20 au maximum).'
      : noms.some(n => n.toLowerCase() === nom.toLowerCase()) ? `${nom} fait déjà partie du foyer.`
      : noms.length >= 5 ? 'Cinq personnes au maximum.'
      : !navigator.onLine ? 'Connexion nécessaire pour ajouter une personne.'
      : enCours ? 'Synchronisation en cours, réessayez dans un instant.' : '';
    if (refus) { e.preventDefault(); $('#erreur').textContent = refus; }
    else synchroniser({ type: 'personne', nom });
    return;
  }
  if (e.submitter?.value !== 'ok') return;
  const f = e.target.elements;
  const valeurs = champs.map((x, i) => {
    const saisi = f['c' + i], sens = f['s' + i];
    // Montant laissé tel quel : rien à changer, et surtout pas de seconde conversion.
    if (saisi.value === saisi.defaultValue) {
      const initial = val(x.s, ligne(x), x.c);
      const memeSens = !sens || +sens.value === (initial < 0 ? -1 : 1);
      return memeSens ? undefined : convertir(x, saisi.value, +sens.value);
    }
    const v = convertir(x, saisi.value, sens ? +sens.value : 1);
    if (f.devise?.value === 'F' && estMontant(x) && typeof v === 'number') return Math.sign(v) * enEuros(Math.abs(v));
    return v;
  });
  const faux = valeurs.indexOf(null);
  if (faux >= 0) { e.preventDefault(); $('#erreur').textContent = 'Valeur non reconnue : ' + champs[faux].libelle; return; }
  champs.forEach((x, i) => { if (valeurs[i] !== undefined) modifier(x, valeurs[i]); });
  sauver(); afficher(); synchroniser();
});

/* ---------- Synchronisation ---------- */
async function synchroniser(action) {
  if (!etat.url || enCours || !navigator.onLine) { afficherEtat(); return; }
  if (!action?.type) action = null;
  structure = !!action;
  enCours = true; message = 'Synchronisation…'; afficherEtat();
  const envoi = etat.file.slice();
  envoi.forEach(e => e.parti = true);
  let encore = false;
  try {
    const rep = await fetch(etat.url, { method: 'POST', body: JSON.stringify({ cle: etat.cle, saisies: envoi, action }), signal: AbortSignal.timeout(action ? 180000 : 45000) });
    const j = await rep.json();
    if (!j.ok) throw new Error(j.erreur === 'cle' ? 'Clé refusée' : j.erreur);
    etat.file = etat.file.filter(e => !envoi.includes(e));
    etat.donnees = j.donnees;
    etat.version = j.version || 2;
    alleger();
    // Saisies faites pendant l'envoi : réaffichées, envoyées juste après.
    etat.file.forEach(e => { if (!etat.donnees[e.s]) return; const r = ligne(e); if (r < 0) return; e.r = r; if (e.k) { const c = etat.donnees.mois.v[0].indexOf(e.k); if (c < 0) return; e.c = c; } const g = etat.donnees[e.s].v; while (g.length <= e.r) g.push(Array(g[0].length).fill('')); g[e.r][e.c] = e.v; });
    etat.maj = new Date().toISOString();
    message = j.refus.length ? `${j.refus.length} saisie(s) non enregistrée(s) : la cellule avait changé dans le classeur` : '';
    if (action) {
      if (j.fait !== action.type) message = 'Script à mettre à jour dans le classeur (voir ⚙)';
      else {
        if (action.annee) choix.annee = action.annee;
        if (action.type === 'personne') choix.pers = Math.max(0, lireMois().noms.findIndex(n => n.toLowerCase() === action.nom.toLowerCase()));
        if (!message) message = { ajouter: `Année ${action.annee} ajoutée`, reporter: 'Total reporté dans Carrière', personne: `${action.nom} fait partie du foyer`, releve: `Relevé de ${action.nom} enregistré`, ligne: 'Relevé mis à jour' }[action.type];
      }
    }
    encore = etat.file.length > 0;
  } catch (e) {
    etat.file.forEach(x => delete x.parti);
    message = 'Synchronisation impossible : ' + (e.message === 'Failed to fetch' ? 'vérifiez la connexion et l’adresse du script' : e.message);
  }
  enCours = false; structure = false; sauver(); afficher();
  if (encore) synchroniser();
}

function afficherEtat() {
  const n = etat.file.length;
  $('#etat').textContent = message || (n ? `${n} saisie(s) en attente d'envoi` : etat.maj ? 'À jour le ' + new Date(etat.maj).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'Non reliée au classeur');
}

/* ---------- Vues ---------- */
// Année affichée : celle en cours si elle a des saisies, sinon la dernière saisie.
function anneeChoisie(m) {
  const an = new Date().getFullYear();
  const remplies = m.annees.filter(y => MOIS.some((_, i) => m.noms.some((_, p) => m.net(y, i, p) !== null)));
  if (!m.annees.includes(choix.annee)) choix.annee = remplies.includes(an) ? an : remplies[remplies.length - 1] ?? m.annees[0];
  return choix.annee;
}
// Comparaison à périmètre égal : seulement les mois saisis les deux années.
function ecartAnnuel(a, lire) {
  const communs = MOIS.map((_, i) => i).filter(i => lire(a, i) !== null && lire(a - 1, i) !== null);
  return communs.length ? somme(communs.map(i => lire(a, i) - lire(a - 1, i))) : null;
}
// Moyenne des valeurs saisies : un 0 compte, une case vide non.
const moyenne = l => { const v = l.filter(x => x !== null); return v.length ? somme(v) / v.length : null; };
function demanderPersonne() {
  champs = [];
  $('#formulaire').innerHTML = `<h2>Ajouter une personne au foyer</h2><label>Prénom<input name="nom" type="text" maxlength="20" autocomplete="off"></label><p class="moins" id="erreur"></p><div class="boutons"><button type="button" data-fermer>Annuler</button><button class="principal" value="personne">Ajouter</button></div>`;
  $('#fiche').showModal();
}
const boutonPersonne = () => `<button class="espace large" data-personne>＋ Ajouter une personne</button>`;
const selectAnnee = (m, a) => `<select data-annee aria-label="Année">${m.annees.map(y => `<option ${y === a ? 'selected' : ''}>${y}</option>`).join('')}</select>`;

const boutonAjouter = () => `<button class="espace large" data-nouvelle>＋ Ajouter une année</button>`;
function demanderAnnee() {
  champs = [];
  $('#formulaire').innerHTML = `<h2>Ajouter une année</h2><label>Année<input name="annee" type="text" inputmode="numeric" maxlength="4" placeholder="ex. 1995" autocomplete="off"></label><p class="moins" id="erreur"></p><div class="boutons"><button type="button" data-fermer>Annuler</button><button class="principal" value="annee">Ajouter</button></div>`;
  $('#fiche').showModal();
}
// Proposé quand les douze mois d'une personne sont saisis et que Carrière garde encore un total manuel.
function boutonReporter(m, a, p) {
  const nets = MOIS.map((_, i) => m.net(a, i, p));
  const r = etat.donnees.annuel.v.findIndex(l => l[0] === a), c = colonneAnnuelle(m.noms[p]);
  if (nets.some(v => v === null) || c < 0 || (r >= 0 && estFormule('annuel', r, c))) return '';
  const manuel = r >= 0 ? num(val('annuel', r, c)) : null;
  return `<button class="principal espace" data-reporter="${a}">Reporter ${euros(somme(nets))} dans Carrière${manuel === null ? '' : ` (remplace ${euros(manuel)})`}</button>`;
}

const vues = {
  revenus() {
    const m = lireMois(), a = anneeChoisie(m), p = choix.pers = Math.min(choix.pers, m.noms.length - 1);
    const net = (y, i) => m.net(y, i, p);
    const foyer = (y, i) => somme(m.noms.map((_, q) => m.net(y, i, q)));
    const total = lire => somme(MOIS.map((_, i) => lire(a, i)));
    const mensuel = lire => moyenne(MOIS.map((_, i) => lire(a, i)));
    const diff = ecartAnnuel(a, net);
    // Moyenne sur la carrière : années terminées seulement.
    const an = new Date().getFullYear();
    const annuels = lireCarriere().lignes.filter(l => l.a < an).map(l => l.v[p]);
    const saisies = annuels.filter(v => v !== null).length;
    const infos = MOIS.map((t, i) => `${t} : ${euros(net(a, i), 2)} en ${a}, ${euros(net(a - 1, i), 2)} en ${a - 1}`);
    return `<div class="filtres">${selectAnnee(m, a)}${puces('pers', m.noms)}</div>
    ${boutonReporter(m, a, p)}
    <div class="tuiles">
      <div class="carte"><small>Net perçu en ${a}</small><strong>${euros(total(net))}</strong><br>${ecart(diff)} <span class="gris">${diff === null ? '' : 'à mois égaux'}</span></div>
      <div class="carte"><small>Salaire mensuel moyen ${a}</small><strong>${euros(mensuel(net))}</strong></div>
      <div class="carte"><small>Salaire annuel moyen</small><strong>${euros(moyenne(annuels))}</strong><br><span class="gris">${saisies ? `sur ${saisies} année${saisies > 1 ? 's' : ''} avant ${an}` : ''}</span></div>
      <div class="carte"><small>Foyer en ${a}</small><strong>${euros(total(foyer))}</strong><br><span class="gris">${mensuel(foyer) === null ? '' : euros(mensuel(foyer)) + ' par mois en moyenne'}</span></div>
    </div>
    <div class="carte"><h2>Net mensuel</h2>${legende([['var(--a)', String(a)], ['var(--ref)', String(a - 1)]])}${barres(MOIS.map(t => t[0]), [{ couleur: 'var(--ref)', valeurs: MOIS.map((_, i) => net(a - 1, i)) }, { couleur: 'var(--a)', valeurs: MOIS.map((_, i) => net(a, i)) }], infos)}</div>
    <div class="carte liste">${MOIS.map((t, i) => `<button data-mois="${i}"><span>${t}</span><span>${euros(net(a, i), 2)}</span><small>foyer ${euros(foyer(a, i), 2)}</small><span><small>${net(a, i) !== null && net(a - 1, i) !== null ? ecart(net(a, i) - net(a - 1, i)) + ' / ' + (a - 1) : ''}</small></span></button>`).join('')}</div>
    <input type="file" id="bulletins" accept="application/pdf" multiple hidden><button class="principal espace" data-paie>Importer des bulletins de salaire (PDF)</button>
    ${boutonAjouter()}${boutonPersonne()}`;
  },
  impots() {
    const m = lireMois(), a = anneeChoisie(m);
    const preleve = y => somme(MOIS.map((_, i) => m.impot(y, i)));
    const regul = y => { const c = m.rbt(y); return c ? num(val(c.s, c.r, c.c)) : null; };
    const reel = y => preleve(y) === null || regul(y) === null ? null : preleve(y) - regul(y);
    const libelle = v => v === null ? 'non saisie' : (v < 0 ? 'reversé ' : 'remboursé ') + euros(Math.abs(v));
    const diff = ecartAnnuel(a, m.impot);
    const annees = m.annees.filter(y => preleve(y) !== null);
    return `<div class="filtres">${selectAnnee(m, a)}</div>
    ${boutonAjouter()}
    <div class="tuiles">
      <div class="carte"><small>Prélevé en ${a}</small><strong>${euros(preleve(a))}</strong><br>${ecart(diff)} <span class="gris">${diff === null ? '' : 'à mois égaux'}</span></div>
      <div class="carte"><small>Impôt réel après régularisation</small><strong>${euros(reel(a))}</strong><br><span class="gris">Régularisation ${libelle(regul(a))}</span></div>
    </div>
    <button class="principal espace" data-rbt>Saisir la régularisation ${a}</button>
    <div class="carte"><h2>Prélèvement mensuel</h2>${legende([['var(--a)', String(a)], ['var(--ref)', String(a - 1)]])}${barres(MOIS.map(t => t[0]), [{ couleur: 'var(--ref)', valeurs: MOIS.map((_, i) => m.impot(a - 1, i)) }, { couleur: 'var(--a)', valeurs: MOIS.map((_, i) => m.impot(a, i)) }], MOIS.map((t, i) => `${t} : ${euros(m.impot(a, i), 2)} en ${a}, ${euros(m.impot(a - 1, i), 2)} en ${a - 1}`))}</div>
    <div class="carte liste">${MOIS.map((t, i) => `<button data-impot="${i}"><span>${t}</span><span>${euros(m.impot(a, i), 2)}</span></button>`).join('')}</div>
    <div class="carte"><h2>Impôt prélevé par année</h2>${barres(annees.map(y => '’' + String(y).slice(2)), [{ couleur: 'var(--a)', valeurs: annees.map(preleve) }], annees.map(y => `${y} : ${euros(preleve(y))} prélevés, impôt réel ${euros(reel(y))}`))}</div>
    <div class="carte liste">${annees.slice().reverse().map(y => `<button data-voir="${y}"><span>${y}</span><span>${euros(preleve(y))}</span><small>Régularisation ${libelle(regul(y))}</small><span><small>${reel(y) === null ? '' : 'réel ' + euros(reel(y))}</small></span></button>`).join('')}</div>`;
  },
  carriere() {
    const { noms, lignes, notes } = lireCarriere();
    const p = choix.pers = Math.min(choix.pers, noms.length - 1);
    const total = somme(lignes.map(l => l.total));
    const detail = l => noms.map((n, q) => `${n} ${euros(l.v[q])}`).join(' · ');
    return `<div class="tuiles">${noms.map((n, q) => `<div class="carte"><small>Cumul ${h(n)}</small><strong>${euros(somme(lignes.map(l => l.v[q])))}</strong></div>`).join('')}</div>
    <div class="carte"><h2>Revenus annuels · ${euros(total)} au total</h2>${legende(noms.map((n, q) => [COULEURS[q], n]))}${barres(lignes.map(l => '’' + String(l.a).slice(2)), noms.map((_, q) => ({ couleur: COULEURS[q], valeurs: lignes.map(l => l.v[q]) })), lignes.map(l => `${l.a} : ${detail(l)}`), true)}</div>
    <p class="gris">Saisie d'une année pour :</p><div class="filtres">${puces('pers', noms)}</div>
    <div class="carte liste">${lignes.slice().reverse().map(l => `<button data-an="${l.r}"><span>${l.a}</span><span>${euros(l.total)}</span><small>${h(detail(l))}</small></button>`).join('')}</div>
    <p class="gris">${notes.map(h).join('<br>')}<br>Les années calculées à partir des mois se modifient dans l'onglet Revenus.</p>`;
  },
  retraite() {
    const foyer = lireMois().noms;
    choix.pers = Math.min(choix.pers, foyer.length - 1);
    const filtres = `<div class="filtres">${puces('pers', foyer)}</div><div class="filtres">${puces('ret', ['Simulation', 'Relevé de carrière'])}</div>`;
    if (choix.ret) return filtres + vueReleve(foyer[choix.pers]);
    // La simulation suit l'onglet « Retraite » du classeur, prévu pour deux personnes.
    if (choix.pers > 1) return filtres + `<div class="carte">La simulation du classeur ne concerne que ${h(foyer[0])} et ${h(foyer[1])}.</div>`;
    const t = lireRetraite(choix.pers);
    const l = t.lignes, simulees = l.filter(x => x.pension !== null);
    choix.depart = Math.min(choix.depart, Math.max(0, l.length - 1));
    const x = l[choix.depart];
    const m = lireMois();
    const nets = m.annees.flatMap(y => MOIS.map((t, i) => ({ v: m.net(y, i, choix.pers), quand: `${t.toLowerCase()} ${y}` }))).filter(y => y.v !== null);
    const dernier = nets[nets.length - 1];
    const bloc = !simulees.length || !x ? `<div class="carte">Aucune simulation saisie pour ${h(t.nom)}. Touchez une date ci-dessous pour en ajouter une.</div>` :
    `<div class="carte"><label for="depart">Date de départ : <b>${h(dateFr(x.date))}</b></label>
      <input id="depart" type="range" min="0" max="${l.length - 1}" value="${choix.depart}">
      <span class="chiffre">${euros(x.pension)}</span><span class="gris">retraite nette par mois${x.pension !== null && dernier?.v ? ` · ${Math.round(x.pension / dernier.v * 100)} % du net de ${dernier.quand} (${euros(dernier.v)})` : ''}</span></div>
    <div class="tuiles">
      <div class="carte"><small>Âge au départ</small><strong>${h(x.age)} ans</strong></div>
      <div class="carte"><small>Trimestres</small><strong>${h(x.trim)}</strong></div>
      <div class="carte"><small>Décote</small><strong>${x.decote === null ? '—' : (x.decote * 100).toLocaleString('fr-FR') + ' %'}</strong></div>
      <div class="carte"><small>Années restantes (classeur)</small><strong>${h(String(x.reste).replace('.', ','))}</strong></div>
    </div>
    <div class="carte"><h2>Pension selon la date de départ</h2>${barres(l.map(y => String(y.date).slice(5, 7) + '/' + String(y.date).slice(2, 4)), [{ couleur: choix.pers ? 'var(--b)' : 'var(--a)', valeurs: l.map(y => y.pension) }], l.map(y => `${dateFr(y.date)} : ${euros(y.pension)}`))}</div>`;
    return `${filtres}${bloc}
    <div class="carte liste">${l.map(y => `<button data-retraite="${y.r}"><span>${h(dateFr(y.date))}</span><span>${euros(y.pension)}</span><small>${h(y.trim)} trimestres</small><span><small>Modifier</small></span></button>`).join('')}</div>
    <button class="principal" data-retraite="${etat.donnees.retraite.v.length}">Ajouter une date de départ</button>
    <p class="gris">Montants tels que saisis dans le classeur : l'application ne calcule pas de pension.</p>`;
  },
  script() {
    return `<div class="carte alerte"><h2>Mettre à jour le script du classeur</h2><p>Cette version utilise les nouveaux onglets « Mensuel » et « Régularisations ».</p>
    <ol><li>Faire une copie du classeur.</li><li>Extensions › Apps Script : remplacer tout le code par le nouveau <a href="apps-script/Code.gs" download>Code.gs</a>, enregistrer.</li><li>Exécuter « installer ».</li><li>Déployer › Gérer les déploiements › Modifier › Nouvelle version.</li></ol>
    <button class="principal" data-resync>J'ai mis à jour le script</button></div>`;
  },
  reglages() {
    return `<div class="carte"><h2>Classeur Google Sheets</h2>
    <ol><li>Dans le classeur : Extensions › Apps Script, coller le fichier <a href="apps-script/Code.gs" download>Code.gs</a>.</li><li>Exécuter « installer » et copier la clé.</li><li>Déployer en application Web (Moi / Tout le monde) et copier l'adresse en /exec.</li></ol>
    <form id="liaison"><label>Adresse du script<br><input name="url" type="url" required value="${h(etat.url)}" style="width:100%" placeholder="https://script.google.com/macros/s/…/exec"></label><br>
    <label>Clé<br><input name="cle" type="password" required value="${h(etat.cle)}" style="width:100%" autocomplete="off"></label><div class="boutons"><button class="principal">Relier et synchroniser</button></div></form></div>
    <div class="carte"><h2>Cet appareil</h2><p class="gris">Une copie des données est gardée ici pour la consultation hors connexion. Protégez l'appareil par un code.</p><button data-effacer>Déconnecter et effacer les données d'ici</button></div>
    <button class="large" data-notes>Version ${VERSION} · notes de mise à jour</button>`;
  }
};

const TITRES = { revenus: 'Revenus', impots: 'Impôts', carriere: 'Carrière', retraite: 'Retraite', reglages: 'Réglages', script: 'Mise à jour' };

function afficher() {
  const v = !etat.donnees ? 'reglages' : !etat.donnees.regul && choix.vue !== 'reglages' ? 'script' : choix.vue;
  try { $('#vue').innerHTML = vues[v](); }
  catch (e) { console.error(e); $('#vue').innerHTML = `<div class="carte alerte">Le classeur n'a pas la forme attendue (${h(e.message)}).</div>` + vues.reglages(); }
  document.body.dataset.vue = v;
  $('h1').textContent = TITRES[v];
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-pressed', b.dataset.vue === choix.vue));
  afficherEtat();
}

/* ---------- Actions ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('button, rect');
  if (!t) return;
  const d = t.dataset;
  if (d.info) t.closest('svg').nextElementSibling.textContent = d.info;
  else if (d.vue) { choix.vue = d.vue; afficher(); scrollTo(0, 0); }
  else if (t.id === 'reglages') { choix.vue = 'reglages'; afficher(); }
  else if (t.id === 'sync') { message = ''; synchroniser(); }
  else if ('nouvelle' in d) demanderAnnee();
  else if ('resync' in d) { message = ''; synchroniser(); }
  else if (d.reporter) {
    const action = { type: 'reporter', annee: +d.reporter, nom: lireMois().noms[choix.pers], p: choix.pers };
    if (!navigator.onLine) { message = 'Connexion nécessaire pour modifier le classeur'; afficherEtat(); }
    else if (enCours) { message = 'Synchronisation en cours, réessayez dans un instant'; afficherEtat(); }
    else if (confirm(`Remplacer le total ${d.reporter} de ${lireMois().noms[choix.pers]} dans « Evolution salaires » par la somme des douze mois ?`)) synchroniser(action);
  }
  else if (d.choix) { choix[d.choix] = +d.v; afficher(); }
  else if ('fermer' in d) $('#fiche').close();
  else if ('notes' in d) notes(CHANGES);
  else if ('personne' in d) {
    if ((etat.version || 2) < 3) { message = 'Mettez d’abord à jour le script du classeur (voir ⚙)'; afficherEtat(); }
    else demanderPersonne();
  }
  else if (d.mois !== undefined) {
    // Seule la personne sélectionnée est saisie.
    const m = lireMois(), a = choix.annee, p = choix.pers;
    ouvrir(`${m.noms[p]} · ${MOIS[d.mois]} ${a}`, [{ ...m.caseNet(a, +d.mois, p), libelle: 'Salaire net', type: 'montant' }], a);
  }
  else if (d.impot !== undefined) ouvrir(`Impôt · ${MOIS[d.impot]} ${choix.annee}`, [{ ...lireMois().caseImpot(choix.annee, +d.impot), libelle: 'Impôt prélevé', type: 'montant' }], choix.annee);
  else if (d.voir) { choix.annee = +d.voir; afficher(); scrollTo(0, 0); }
  else if ('rbt' in d && lireMois().rbt(choix.annee)) ouvrir(`Régularisation d'impôt ${choix.annee}`, [{ ...lireMois().rbt(choix.annee), libelle: 'Montant', type: 'remboursement' }], choix.annee);
  else if (d.an) {
    const { noms, cols } = lireCarriere(), r = +d.an, p = choix.pers, a = val('annuel', r, 0);
    if (cols[p] < 0) return;
    if (!estFormule('annuel', r, cols[p])) ouvrir(`${noms[p]} · année ${a}`, [{ s: 'annuel', r, c: cols[p], libelle: 'Salaire net de l’année', type: 'montant' }], a);
    else { choix.vue = 'revenus'; choix.annee = a; afficher(); scrollTo(0, 0); }
  }
  else if ('paie' in d) $('#bulletins').click();
  else if ('importer' in d) {
    const refus = empechement();
    if (refus) { message = refus; afficherEtat(); } else $('#pdf').click();
  }
  else if (d.periode !== undefined) saisirLigne('periodes', lireMois().noms[choix.pers], +d.periode);
  else if (d.trimestres !== undefined) saisirLigne('annees', lireMois().noms[choix.pers], +d.trimestres, d.anReleve);
  else if (d.retraite) {
    const c = 1 + choix.pers * 5, r = +d.retraite;
    const def = [['Retraite nette par mois', 'montant'], ['Nombre de trimestres', 'nombre'], ['Décote (%), « + » pour une surcote', 'decote'], ['Âge', 'nombre'], ['Années restantes', 'nombre']];
    ouvrir(`Simulation · ${lireRetraite(choix.pers).nom}`, [{ s: 'retraite', r, c: 0, libelle: 'Date de départ', type: 'date' }, ...def.map(([libelle, type], i) => ({ s: 'retraite', r, c: c + i, libelle, type }))]);
  }
  else if ('effacer' in d && confirm(etat.file.length ? `${etat.file.length} saisie(s) non envoyée(s) seront perdues. Effacer ?` : 'Effacer les données et la clé de cet appareil ? Le classeur reste intact.')) {
    etat = { url: '', cle: '', donnees: null, file: [], maj: null }; message = ''; sauver(); afficher();
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'pdf') importer(e.target);
  if (e.target.id === 'bulletins') importerBulletins(e.target);
  if (e.target.dataset.autre) autreMontant(e.target);
  if (e.target.form?.id === 'formulaire' && document.querySelector('[data-deja]')) dejaSaisi();
  if ('annee' in e.target.dataset) { choix.annee = +e.target.value; afficher(); }
  if (e.target.id === 'depart') { choix.depart = +e.target.value; afficher(); $('#depart').focus(); }
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'liaison') return;
  e.preventDefault();
  const url = e.target.url.value.trim();
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) { message = 'L’adresse doit venir de script.google.com et finir par /exec'; afficherEtat(); return; }
  etat.url = url; etat.cle = e.target.cle.value.trim(); message = ''; choix.vue = 'revenus'; sauver(); synchroniser();
});
addEventListener('online', () => synchroniser());
document.addEventListener('visibilitychange', () => { if (!document.hidden && (etat.file.length || Date.now() - Date.parse(etat.maj || 0) > 3e5)) synchroniser(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
etat.file.forEach(e => delete e.parti);

/* ---------- Version et nouveautés ---------- */
const VU = 'mes-revenus-version';
function notes(liste) {
  $('#formulaire').innerHTML = `<h2>Notes de mise à jour</h2><div class="notes">${liste.map(([v, date, points]) => `<h3>${h(v)} <span class="gris">${h(date)}</span></h3><ul>${points.map(t => `<li>${h(t)}</li>`).join('')}</ul>`).join('')}</div><div class="boutons"><button type="button" class="principal" data-fermer>Fermer</button></div>`;
  $('#fiche').showModal();
}
$('#version').textContent = 'Version ' + VERSION;
afficher();
// Après une mise à jour, les nouveautés sont montrées une fois.
try {
  const vu = localStorage.getItem(VU);
  if (vu !== VERSION && etat.donnees) notes(CHANGES.slice(0, Math.max(1, CHANGES.findIndex(c => c[0] === vu))));
  localStorage.setItem(VU, VERSION);
} catch (e) {}
synchroniser();
