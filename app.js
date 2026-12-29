'use strict';
// Aucune donnée personnelle ici : noms, montants et dates viennent du classeur.
const VERSION = '1.0.0';
const STOCK = 'mes-revenus';
const MOIS = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];

let etat = { url: '', cle: '', donnees: null, file: [], maj: null };
try { Object.assign(etat, JSON.parse(localStorage.getItem(STOCK)) || {}); } catch (e) {}
const choix = { vue: 'mois', annee: null, pers: 0, depart: 0 };
let message = '', enCours = false;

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

function lireMois() {
  const g = etat.donnees.mois.v;
  const annees = {};
  g[0].forEach((x, c) => { if (typeof x === 'number' && x > 1900) annees[x] = c; });
  const premiere = Math.min(...Object.keys(annees));
  const lignes = [];
  g.forEach((l, r) => { if (lignes.length < 12 && r > 1 && String(l[0]).trim()) lignes.push(r); });
  const col0 = annees[premiere];
  const noms = [0, 2].map(i => nomPropre(String(g[1][col0 + i]).replace(/\s+S$/i, '')));
  // Colonnes d'un bloc annuel : net A, imposable A, net B, imposable B, impôt.
  const cellules = (a, m) => [0, 1, 2, 3, 4].map(i => ({ s: 'mois', r: lignes[m], c: annees[a] + i }));
  const lire = (a, m, i) => annees[a] === undefined ? null : num(val('mois', lignes[m], annees[a] + i));
  // Remboursement : ligne « RBT / RVT », colonne impôt la 1re année, colonne écart ensuite.
  const rRbt = g.findIndex(l => l.some(x => /RBT\s*\/\s*RVT/i.test(x)));
  const rbt = a => rRbt < 0 ? null : { s: 'mois', r: rRbt, c: annees[a] + (+a === premiere ? 4 : 5) };
  return { annees: Object.keys(annees).map(Number).sort((a, b) => a - b), noms, lire, cellules, rbt };
}

function lireCarriere() {
  const g = etat.donnees.annuel.v, m = lireMois();
  const noms = [nomPropre(g[0][1]), nomPropre(g[0][2])];
  const lignes = [], notes = [];
  g.forEach((l, r) => {
    const a = l[0];
    if (typeof a !== 'number') { if (r && String(a).trim()) notes.push(String(a)); return; }
    const v = [0, 1].map(p => {
      // Une formule est recalculée depuis les mois, pour suivre les saisies hors connexion.
      if (estFormule('annuel', r, p + 1) && m.annees.includes(a)) return somme(MOIS.map((_, i) => m.lire(a, i, p * 2)));
      return num(val('annuel', r, p + 1));
    });
    lignes.push({ a, r, v, total: somme(v) });
  });
  while (lignes.length && !lignes[lignes.length - 1].total) lignes.pop();
  return { noms, lignes, notes };
}

const BLOCS = [0, 8]; // colonne de départ de chaque personne dans l'onglet des indices
function lireEchelons(p) {
  const g = etat.donnees.indices.v, c = BLOCS[p];
  const lignes = [];
  let libre = null;
  for (let r = 2; r < Math.max(g.length + 1, 3); r++) {
    const l = g[r] || [];
    const vide = [0, 1, 2, 3, 4].every(i => (l[c + i] ?? '') === '');
    if (vide) { if (libre === null) libre = r; continue; }
    lignes.push({ r, date: l[c], echelon: l[c + 1], indice: l[c + 2], brut: num(l[c + 3]), net: num(l[c + 4]), avant: p === 0 ? num(l[c + 5]) : null });
  }
  return { nom: nomPropre(val('indices', 0, c)), lignes, libre: libre ?? g.length };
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
const puces = (cle, libelles) => `<div class="puces">${libelles.map((t, i) => `<button data-choix="${cle}" data-v="${i}" aria-pressed="${choix[cle] === i}">${h(t)}</button>`).join('')}</div>`;

/* ---------- Saisie ---------- */
let champs = [];
// champ = {s, r, c, libelle, type: montant | texte | nombre | date | decote | remboursement}
function ouvrir(titre, liste) {
  champs = liste.filter(x => !estFormule(x.s, x.r, x.c));
  const f = $('#formulaire');
  f.innerHTML = `<h2>${h(titre)}</h2>` + champs.map((x, i) => {
    const v = val(x.s, x.r, x.c);
    let montre = v;
    if (typeof v === 'number') montre = String(x.type === 'decote' ? Math.round(v * 10000) / 100 : x.type === 'remboursement' ? Math.abs(v) : v).replace('.', ',');
    const sens = x.type === 'remboursement' ? `<select name="s${i}" aria-label="Sens"><option value="1">Remboursement reçu</option><option value="-1" ${v < 0 ? 'selected' : ''}>Somme à reverser</option></select>` : '';
    const mode = x.type === 'date' ? 'type="date"' : x.type === 'texte' ? 'type="text"' : `type="text" inputmode="${x.type === 'decote' ? 'text' : 'decimal'}"`;
    return `<label>${h(x.libelle)}${sens}<input name="c${i}" ${mode} value="${h(montre)}"></label>`;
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

function modifier(x, v) {
  const ancien = val(x.s, x.r, x.c);
  if (ancien === v) return;
  const g = etat.donnees[x.s].v, largeur = g[0].length;
  while (g.length <= x.r) g.push(Array(largeur).fill(''));
  g[x.r][x.c] = v;
  const deja = etat.file.find(e => e.s === x.s && e.r === x.r && e.c === x.c && !e.parti);
  if (deja) deja.v = v; else etat.file.push({ s: x.s, r: x.r, c: x.c, v, old: ancien });
}

$('#formulaire').addEventListener('submit', e => {
  if (e.submitter?.value !== 'ok') return;
  const f = e.target.elements;
  const valeurs = champs.map((x, i) => convertir(x, f['c' + i].value, f['s' + i] ? +f['s' + i].value : 1));
  const faux = valeurs.indexOf(null);
  if (faux >= 0) { e.preventDefault(); $('#erreur').textContent = 'Valeur non reconnue : ' + champs[faux].libelle; return; }
  champs.forEach((x, i) => modifier(x, valeurs[i]));
  sauver(); afficher(); synchroniser();
});

/* ---------- Synchronisation ---------- */
async function synchroniser() {
  if (!etat.url || enCours || !navigator.onLine) { afficherEtat(); return; }
  enCours = true; message = 'Synchronisation…'; afficherEtat();
  const envoi = etat.file.slice();
  envoi.forEach(e => e.parti = true);
  let encore = false;
  try {
    const rep = await fetch(etat.url, { method: 'POST', body: JSON.stringify({ cle: etat.cle, saisies: envoi }), signal: AbortSignal.timeout(45000) });
    const j = await rep.json();
    if (!j.ok) throw new Error(j.erreur === 'cle' ? 'Clé refusée' : j.erreur);
    etat.file = etat.file.filter(e => !envoi.includes(e));
    etat.donnees = j.donnees;
    // Saisies faites pendant l'envoi : réaffichées, envoyées juste après.
    etat.file.forEach(e => { const g = etat.donnees[e.s].v; while (g.length <= e.r) g.push(Array(g[0].length).fill('')); g[e.r][e.c] = e.v; });
    etat.maj = new Date().toISOString();
    message = j.refus.length ? `${j.refus.length} saisie(s) non enregistrée(s) : la cellule avait changé dans le classeur` : '';
    encore = etat.file.length > 0;
  } catch (e) {
    etat.file.forEach(x => delete x.parti);
    message = 'Synchronisation impossible : ' + (e.message === 'Failed to fetch' ? 'vérifiez la connexion et l’adresse du script' : e.message);
  }
  enCours = false; sauver(); afficher();
  if (encore) synchroniser();
}

function afficherEtat() {
  const n = etat.file.length;
  $('#etat').textContent = message || (n ? `${n} saisie(s) en attente d'envoi` : etat.maj ? 'À jour le ' + new Date(etat.maj).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'Non reliée au classeur');
}

/* ---------- Vues ---------- */
const vues = {
  mois() {
    const m = lireMois(), an = new Date().getFullYear();
    const remplies = m.annees.filter(a => MOIS.some((_, i) => m.lire(a, i, 0) !== null));
    if (!m.annees.includes(choix.annee)) choix.annee = remplies.includes(an) ? an : remplies[remplies.length - 1] ?? m.annees[0];
    const a = choix.annee, p = choix.pers, net = (y, i) => m.lire(y, i, p * 2);
    // Comparaison à périmètre égal : seulement les mois saisis les deux années.
    const communs = k => MOIS.map((_, i) => i).filter(i => m.lire(a, i, k) !== null && m.lire(a - 1, i, k) !== null);
    const diff = k => communs(k).length ? somme(communs(k).map(i => m.lire(a, i, k) - m.lire(a - 1, i, k))) : null;
    const total = k => somme(MOIS.map((_, i) => m.lire(a, i, k)));
    const c = m.rbt(a), rbt = c ? num(val(c.s, c.r, c.c)) : null, impot = total(4);
    const infos = MOIS.map((t, i) => `${t} : ${euros(net(a, i), 2)} en ${a}, ${euros(net(a - 1, i), 2)} en ${a - 1}`);
    return `<div class="filtres"><select data-annee aria-label="Année">${m.annees.map(y => `<option ${y === a ? 'selected' : ''}>${y}</option>`).join('')}</select>${puces('pers', m.noms)}</div>
    <div class="tuiles">
      <div class="carte"><small>Net perçu en ${a}</small><strong>${euros(total(p * 2))}</strong><br>${ecart(diff(p * 2))} <span class="gris">${diff(p * 2) === null ? '' : 'à mois égaux'}</span></div>
      <div class="carte"><small>Net imposable</small><strong>${euros(total(p * 2 + 1))}</strong></div>
      <div class="carte"><small>Impôt du foyer prélevé</small><strong>${euros(impot)}</strong><br>${ecart(diff(4))}</div>
      <div class="carte"><small>Impôt réel après régularisation</small><strong>${rbt === null || impot === null ? '—' : euros(impot - rbt)}</strong><br><span class="gris">${rbt === null ? 'Régularisation non saisie' : (rbt < 0 ? 'Reversé : ' : 'Remboursé : ') + euros(Math.abs(rbt))}</span></div>
    </div>
    <div class="carte"><h2>Net mensuel</h2>${legende([['var(--a)', String(a)], ['var(--ref)', String(a - 1)]])}${barres(MOIS.map(t => t[0]), [{ couleur: 'var(--ref)', valeurs: MOIS.map((_, i) => net(a - 1, i)) }, { couleur: 'var(--a)', valeurs: MOIS.map((_, i) => net(a, i)) }], infos)}</div>
    <div class="carte liste">${MOIS.map((t, i) => `<button data-mois="${i}"><span>${t}</span><span>${euros(net(a, i), 2)}</span><small>impôt ${euros(m.lire(a, i, 4), 2)}</small><span><small>${net(a, i) !== null && net(a - 1, i) !== null ? ecart(net(a, i) - net(a - 1, i)) + ' / ' + (a - 1) : ''}</small></span></button>`).join('')}</div>
    <button class="principal" data-rbt>Saisir la régularisation d'impôt ${a}</button>`;
  },
  carriere() {
    const { noms, lignes, notes } = lireCarriere();
    const total = somme(lignes.map(l => l.total));
    return `<div class="tuiles">${[0, 1].map(p => `<div class="carte"><small>Cumul ${h(noms[p])}</small><strong>${euros(somme(lignes.map(l => l.v[p])))}</strong></div>`).join('')}</div>
    <div class="carte"><h2>Revenus annuels · ${euros(total)} au total</h2>${legende([['var(--a)', noms[0]], ['var(--b)', noms[1]]])}${barres(lignes.map(l => '’' + String(l.a).slice(2)), [0, 1].map(p => ({ couleur: p ? 'var(--b)' : 'var(--a)', valeurs: lignes.map(l => l.v[p]) })), lignes.map(l => `${l.a} : ${noms[0]} ${euros(l.v[0])}, ${noms[1]} ${euros(l.v[1])}`), true)}</div>
    <div class="carte liste">${lignes.slice().reverse().map(l => `<button data-an="${l.r}"><span>${l.a}</span><span>${euros(l.total)}</span><small>${h(noms[0])} ${euros(l.v[0])}</small><span><small>${h(noms[1])} ${euros(l.v[1])}</small></span></button>`).join('')}</div>
    <p class="gris">${notes.map(h).join('<br>')}<br>Les années calculées à partir des mois se modifient dans l'onglet Mois.</p>`;
  },
  echelons() {
    const noms = [0, 1].map(p => lireEchelons(p).nom), e = lireEchelons(choix.pers), j = aujourdhui();
    const l = e.lignes.slice().sort((x, y) => String(x.date).localeCompare(String(y.date)));
    const passes = l.filter(x => x.date <= j), actuel = passes[passes.length - 1], suivant = l.find(x => x.date > j);
    const mois = s => { const d = new Date(s + 'T12:00'), n = new Date(); return Math.max(0, (d.getFullYear() - n.getFullYear()) * 12 + d.getMonth() - n.getMonth()); };
    const dans = s => { const n = mois(s); return n < 1 ? 'ce mois-ci' : n < 24 ? `dans ${n} mois` : `dans ${Math.floor(n / 12)} ans`; };
    return `<div class="filtres">${puces('pers', noms)}</div>
    <div class="tuiles">
      <div class="carte"><small>Échelon actuel</small><strong>${actuel ? h(actuel.echelon) : '—'}</strong><br><span class="gris">${actuel ? `indice ${h(actuel.indice)} · ${euros(actuel.net, 2)} net` : ''}</span></div>
      <div class="carte"><small>Prochain échelon</small><strong>${suivant ? h(suivant.echelon) : '—'}</strong><br><span class="gris">${suivant ? `${dans(suivant.date)} · ${actuel && suivant.net !== null && actuel.net !== null ? ecart(suivant.net - actuel.net) : ''}` : ''}</span></div>
    </div>
    <div class="carte"><h2>Salaire net par échelon</h2>${barres(l.map(x => String(x.date).slice(2, 4)), [{ couleur: choix.pers ? 'var(--b)' : 'var(--a)', valeurs: l.map(x => x.net) }], l.map(x => `${x.echelon} (${dateFr(x.date)}) : ${euros(x.net, 2)} net`))}<p class="gris">Années en abscisse. Les dates à venir sont des prévisions.</p></div>
    <div class="carte liste">${l.map((x, i) => `<button data-echelon="${x.r}" class="${x === actuel ? 'actuel' : ''}"><span><b>${h(x.echelon)}</b> · indice ${h(x.indice)}</span><span>${euros(x.net, 2)}</span><small>${h(dateFr(x.date))}${x.date > j ? ' · prévision' : ''}${x.brut !== null ? ' · brut ' + euros(x.brut, 2) : ''}${x.avant !== null ? ' · avant impôt ' + euros(x.avant, 2) : ''}</small><span><small>${i && x.net !== null && l[i - 1].net !== null ? ecart(x.net - l[i - 1].net) : ''}</small></span></button>`).join('')}</div>
    <button class="principal" data-echelon="${e.libre}">Ajouter un échelon</button>`;
  },
  retraite() {
    const noms = [0, 1].map(p => lireRetraite(p).nom), t = lireRetraite(choix.pers);
    const l = t.lignes, simulees = l.filter(x => x.pension !== null);
    choix.depart = Math.min(choix.depart, Math.max(0, l.length - 1));
    const x = l[choix.depart];
    const e = lireEchelons(choix.pers).lignes.filter(y => y.date <= aujourdhui() && y.net !== null).sort((a, b) => String(a.date).localeCompare(String(b.date))).pop();
    const ref = e ? (e.avant ?? e.net) : null;
    const bloc = !simulees.length || !x ? `<div class="carte">Aucune simulation saisie pour ${h(t.nom)}. Touchez une date ci-dessous pour en ajouter une.</div>` :
    `<div class="carte"><label for="depart">Date de départ : <b>${h(dateFr(x.date))}</b></label>
      <input id="depart" type="range" min="0" max="${l.length - 1}" value="${choix.depart}">
      <span class="chiffre">${euros(x.pension)}</span><span class="gris">retraite nette par mois${x.pension !== null && ref ? ` · ${Math.round(x.pension / ref * 100)} % du dernier net${e.avant !== null ? ' avant impôt' : ''} (${euros(ref)})` : ''}</span></div>
    <div class="tuiles">
      <div class="carte"><small>Âge au départ</small><strong>${h(x.age)} ans</strong></div>
      <div class="carte"><small>Trimestres</small><strong>${h(x.trim)}</strong></div>
      <div class="carte"><small>Décote</small><strong>${x.decote === null ? '—' : (x.decote * 100).toLocaleString('fr-FR') + ' %'}</strong></div>
      <div class="carte"><small>Années restantes (classeur)</small><strong>${h(String(x.reste).replace('.', ','))}</strong></div>
    </div>
    <div class="carte"><h2>Pension selon la date de départ</h2>${barres(l.map(y => String(y.date).slice(5, 7) + '/' + String(y.date).slice(2, 4)), [{ couleur: choix.pers ? 'var(--b)' : 'var(--a)', valeurs: l.map(y => y.pension) }], l.map(y => `${dateFr(y.date)} : ${euros(y.pension)}`))}</div>`;
    return `<div class="filtres">${puces('pers', noms)}</div>${bloc}
    <div class="carte liste">${l.map(y => `<button data-retraite="${y.r}"><span>${h(dateFr(y.date))}</span><span>${euros(y.pension)}</span><small>${h(y.trim)} trimestres</small><span><small>Modifier</small></span></button>`).join('')}</div>
    <button class="principal" data-retraite="${etat.donnees.retraite.v.length}">Ajouter une date de départ</button>
    <p class="gris">Montants tels que saisis dans le classeur : l'application ne calcule pas de pension.</p>`;
  },
  reglages() {
    return `<div class="carte"><h2>Classeur Google Sheets</h2>
    <ol><li>Dans le classeur : Extensions › Apps Script, coller le fichier <a href="apps-script/Code.gs" download>Code.gs</a>.</li><li>Exécuter « installer » et copier la clé.</li><li>Déployer en application Web (Moi / Tout le monde) et copier l'adresse en /exec.</li></ol>
    <form id="liaison"><label>Adresse du script<br><input name="url" type="url" required value="${h(etat.url)}" style="width:100%" placeholder="https://script.google.com/macros/s/…/exec"></label><br>
    <label>Clé<br><input name="cle" type="password" required value="${h(etat.cle)}" style="width:100%" autocomplete="off"></label><div class="boutons"><button class="principal">Relier et synchroniser</button></div></form></div>
    <div class="carte"><h2>Cet appareil</h2><p class="gris">Une copie des données est gardée ici pour la consultation hors connexion. Protégez l'appareil par un code.</p><button data-effacer>Déconnecter et effacer les données d'ici</button></div>
    <p class="gris">Version ${VERSION}</p>`;
  }
};

function afficher() {
  const v = etat.donnees ? choix.vue : 'reglages';
  try { $('#vue').innerHTML = vues[v](); }
  catch (e) { console.error(e); $('#vue').innerHTML = `<div class="carte alerte">Le classeur n'a pas la forme attendue (${h(e.message)}).</div>` + vues.reglages(); }
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-pressed', b.dataset.vue === v));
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
  else if (d.choix) { choix[d.choix] = +d.v; afficher(); }
  else if ('fermer' in d) $('#fiche').close();
  else if (d.mois !== undefined) {
    const m = lireMois(), a = choix.annee;
    const lib = [`Net ${m.noms[0]}`, `Imposable ${m.noms[0]}`, `Net ${m.noms[1]}`, `Imposable ${m.noms[1]}`, 'Impôt du foyer'];
    ouvrir(`${MOIS[d.mois]} ${a}`, m.cellules(a, +d.mois).map((c, i) => ({ ...c, libelle: lib[i], type: 'montant' })));
  }
  else if ('rbt' in d) ouvrir(`Régularisation d'impôt ${choix.annee}`, [{ ...lireMois().rbt(choix.annee), libelle: 'Montant', type: 'remboursement' }]);
  else if (d.an) {
    const { noms } = lireCarriere(), r = +d.an;
    const liste = [0, 1].map(p => ({ s: 'annuel', r, c: p + 1, libelle: noms[p], type: 'montant' })).filter(x => !estFormule(x.s, x.r, x.c));
    if (liste.length) ouvrir(`Année ${val('annuel', r, 0)}`, liste);
    else { choix.vue = 'mois'; choix.annee = val('annuel', r, 0); afficher(); scrollTo(0, 0); }
  }
  else if (d.echelon) {
    const c = BLOCS[choix.pers], r = +d.echelon;
    const def = [['Date', 'date'], ['Échelon', 'texte'], ['Indice', 'nombre'], ['Salaire brut', 'montant'], ['Salaire net', 'montant']];
    if (choix.pers === 0) def.push(['Net avant impôt', 'montant']);
    ouvrir(`Échelon · ${lireEchelons(choix.pers).nom}`, def.map(([libelle, type], i) => ({ s: 'indices', r, c: c + i, libelle, type })));
  }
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
  if ('annee' in e.target.dataset) { choix.annee = +e.target.value; afficher(); }
  if (e.target.id === 'depart') { choix.depart = +e.target.value; afficher(); $('#depart').focus(); }
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'liaison') return;
  e.preventDefault();
  const url = e.target.url.value.trim();
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) { message = 'L’adresse doit venir de script.google.com et finir par /exec'; afficherEtat(); return; }
  etat.url = url; etat.cle = e.target.cle.value.trim(); message = ''; choix.vue = 'mois'; sauver(); synchroniser();
});
addEventListener('online', synchroniser);
document.addEventListener('visibilitychange', () => { if (!document.hidden && (etat.file.length || Date.now() - Date.parse(etat.maj || 0) > 3e5)) synchroniser(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
etat.file.forEach(e => delete e.parti);
afficher();
synchroniser();
