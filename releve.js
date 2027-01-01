'use strict';
// Relevé de carrière : lecture du PDF d'Info Retraite (sur l'appareil, rien n'est envoyé ailleurs
// que dans le classeur) et affichage. Seuls le tableau des périodes, les trimestres, les points et
// les totaux sont lus : ni le numéro de Sécurité sociale, ni l'identité.

const REGIMES = /^(Agirc-Arrco|CNRACL|Ircantec|RAFP|L.Assurance retraite|MSA)/i;

// pages : pour chaque page, les textes { s, x, y } (y croît vers le haut).
function analyserReleve(pages) {
  const r = { edite: '', requis: '', enregistres: '', points: {}, annees: [], periodes: [] };
  let employeur = null, groupe = [], regimes = [];
  const clore = () => {
    groupe.forEach(p => r.periodes.push([p.employeur, p.debut, p.fin, p.revenu, p.monnaie, regimes.join(', ')]));
    groupe = []; regimes = [];
  };
  pages.forEach(items => {
    const t = items.map(i => ({ s: i.s.replace(/\s+/g, ' ').trim(), x: i.x, y: i.y })).filter(i => i.s);
    const texte = t.map(i => i.s).join(' ');
    const trouve = m => (m.exec(texte) || [])[1];
    r.edite = r.edite || trouve(/Edit[ée] le (\d\d\/\d\d\/\d{4})/) || '';
    const requis = trouve(/(\d+) ?trimestres sont requis/), enr = trouve(/(\d+) trimestres enregistrés(?! année)/);
    if (requis) r.requis = +requis;
    if (enr) r.enregistres = +enr;
    // Totaux de points par régime (synthèse des droits).
    t.filter(i => i.s === 'Total des points').forEach(l => {
      const valeur = t.filter(i => Math.abs(i.x - l.x) < 6 && i.y < l.y && l.y - i.y < 22 && /^[\d ]+(,\d+)?$/.test(i.s))[0];
      const titre = t.filter(i => i.y >= l.y && i.x > 100 && i.x < l.x - 50 && REGIMES.test(i.s)).sort((a, b) => a.y - b.y)[0];
      if (valeur && titre) r.points[titre.s] = nombre(valeur.s);
    });
    const entete = s => t.find(i => i.s === s);
    if (entete('Points par régime')) lireAnnees(t, r);
    const debut = entete('Date début'), fin = entete('Date fin'), regime = entete('Régime(s)');
    if (!debut || !fin || !regime) return;
    const revenu = t.find(i => /^Revenus/.test(i.s));
    // Les textes d'une même ligne peuvent différer d'un point ou deux en hauteur.
    const lignes = [];
    t.filter(i => i.y < debut.y && i.x > 30 && !/^(Edit[ée] le|\*|\d+ ?\/ ?\d+$)/.test(i.s)).sort((a, b) => b.y - a.y || a.x - b.x).forEach(i => {
      const l = lignes[lignes.length - 1];
      if (l && l.y - i.y <= 2) l.t.push(i); else lignes.push({ y: i.y, t: [i] });
    });
    lignes.forEach(l => {
      l.t.sort((a, b) => a.x - b.x);
      if (l.t.some(i => /Employeur\/activit/.test(i.s))) return;
      const date = x => l.t.find(i => Math.abs(i.x - x) < 8 && /^\d\d\/\d\d\/\d{4}$/.test(i.s));
      const d = date(debut.x), f = date(fin.x);
      if (d && f) {
        const m = revenu && l.t.find(i => Math.abs(i.x - revenu.x) < 12);
        const montant = m && /^([\d ]+(?:,\d+)?) ?(€|FRF)$/.exec(m.s);
        groupe.push({ employeur: employeur || '', debut: d.s, fin: f.s, revenu: montant ? nombre(montant[1]) : '', monnaie: montant ? montant[2] : '' });
      } else if (l.t[0].x < debut.x - 100 && !/Date (début|fin)/.test(l.t[0].s)) {
        clore();
        employeur = l.t.filter(i => i.x < regime.x).map(i => i.s).join(' ');
      }
      l.t.filter(i => Math.abs(i.x - regime.x) < 8 && i.s !== 'Régime(s)').forEach(i => regimes.push(i.s));
    });
  });
  clore();
  return r;
}

const nombre = s => Number(String(s).replace(/ /g, '').replace(',', '.'));

// Tableau « année par année » : années et noms de régimes sont décalés en hauteur par rapport aux
// valeurs. On les associe dans l'ordre de lecture ; la hauteur d'une valeur la rattache à un total.
function lireAnnees(t, r) {
  const colonne = s => (t.find(i => i.s === s) || {}).x;
  const xPoints = colonne('Points par régime');
  const ordre = l => l.sort((a, b) => b.y - a.y);
  const bas = Math.max(0, ...t.filter(i => i.x < 60 && /^\(A\)/.test(i.s)).map(i => i.y));
  const corps = t.filter(i => i.y > bas + 4 && i.x > 30 && i.y < (t.find(i => i.s === 'Année') || {}).y);
  const totaux = ordre(corps.filter(i => i.x < 110 && /^\d ?trim\.?/.test(i.s)));
  const annees = ordre(corps.filter(i => i.x < 60 && /^(19|20)\d\d$/.test(i.s)));
  const noms = ordre(corps.filter(i => i.x > 120 && i.x < 250 && REGIMES.test(i.s)));
  const durees = ordre(corps.filter(i => i.x > 250 && i.x < 310 && /^\d ?trim/.test(i.s)));
  const regPoints = ordre(corps.filter(i => i.x > xPoints - 80 && i.x < xPoints + 20 && REGIMES.test(i.s)));
  const points = ordre(corps.filter(i => i.x > xPoints + 20 && /^[\d ]+(,\d+)? ?pts$/.test(i.s)));
  totaux.forEach((total, n) => {
    const suivant = totaux[n + 1];
    const dedans = i => i.y <= total.y + 4 && (!suivant || i.y > suivant.y + 4);
    // Autant d'années que de totaux : la n-ième va avec le n-ième.
    const annee = annees.length === totaux.length && annees[n];
    if (!annee) return;
    const detail = durees.map((d, i) => dedans(d) && `${noms[i] ? noms[i].s : 'Régime'} ${parseInt(d.s, 10)}`).filter(Boolean);
    const pts = points.map((p, i) => dedans(p) && `${regPoints[i] ? regPoints[i].s : 'Régime'} ${p.s.replace(/ ?pts$/, '')}`).filter(Boolean);
    r.annees.push([+annee.s, parseInt(total.s, 10), detail.join(' ; '), pts.join(' ; ')]);
  });
}

// Textes positionnés de chaque page d'un PDF.
async function textesPdf(fichier) {
  const pdfjs = await import('./vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()), isEvalSupported: false }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const contenu = await (await doc.getPage(p)).getTextContent();
    pages.push(contenu.items.map(i => ({ s: i.str, x: Math.round(i.transform[4]), y: Math.round(i.transform[5]), w: Math.round(i.width) })));
  }
  await doc.destroy();
  return pages;
}
const lirePdf = async fichier => analyserReleve(await textesPdf(fichier));

/* ---------- Affichage ---------- */
const anDe = d => +String(d).slice(-4);
const versIso = d => /^\d\d\/\d\d\/\d{4}$/.test(d) ? d.split('/').reverse().join('-') : '';
const versFr = d => /^\d{4}-\d\d-\d\d$/.test(d) ? d.split('-').reverse().join('/') : d;
const decimal = v => v === '' || v == null ? '' : String(v).replace('.', ',');

function releveDe(nom) {
  const tout = etat.donnees.releve || {};
  const de = l => (l || []).filter(x => String(x[0]) === nom).map(x => x.slice(1));
  return { periodes: de(tout.periodes), annees: de(tout.annees), synthese: de(tout.synthese)[0] || null };
}

function vueReleve(nom) {
  const { periodes, annees, synthese } = releveDe(nom);
  const boutons = `<input type="file" id="pdf" accept="application/pdf" hidden><button class="principal espace" data-importer>Importer un relevé (PDF)</button>
    <button class="espace large" data-periode="-1">＋ Ajouter une période</button><button class="espace large" data-trimestres="-1">＋ Ajouter une année de trimestres</button>`;
  if (!periodes.length && !annees.length) return `<div class="carte">Aucun relevé de carrière pour ${h(nom)}. Téléchargez-le sur info-retraite.fr puis importez le PDF, ou saisissez-le à la main.</div>${boutons}`;
  const [edite, requis, officiel, totalPoints] = synthese || [];
  const detaille = somme(annees.map(a => num(a[1]))) || 0;
  const acquis = Math.max(num(officiel) || 0, detaille);
  const liste = [...new Set([...annees.map(a => a[0]), ...periodes.map(p => anDe(p[1]))])].sort((a, b) => b - a);
  const montant = p => p[3] === '' ? '' : p[4] === 'FRF' ? `${Number(p[3]).toLocaleString('fr-FR')} F (${euros(enEuros(p[3]))})` : euros(num(p[3]));
  return `<div class="tuiles">
      <div class="carte"><small>Trimestres acquis</small><strong>${acquis}</strong>${edite ? `<br><span class="gris">relevé du ${h(edite)}</span>` : ''}</div>
      <div class="carte"><small>${num(requis) ? `Manquants sur ${requis}` : 'Trimestres requis'}</small><strong>${num(requis) ? Math.max(0, requis - acquis) : '—'}</strong></div>
    </div>
    ${totalPoints ? `<div class="carte"><h2>Points acquis</h2>${String(totalPoints).split(' ; ').map(x => `<div>${h(x)}</div>`).join('')}</div>` : ''}
    ${acquis > detaille ? `<div class="carte alerte">Le détail par année totalise ${detaille} trimestres sur ${acquis} : ${acquis - detaille} restent à détailler (années absentes du relevé importé).</div>` : ''}
    ${liste.map(an => {
      const i = annees.findIndex(a => a[0] === an), a = annees[i];
      const lignes = periodes.map((p, n) => [p, n]).filter(([p]) => anDe(p[1]) === an);
      return `<details class="carte"${an === liste[0] ? ' open' : ''}><summary><b>${an}</b><span>${a ? `${h(a[1])} trim.` : 'trimestres non renseignés'}</span></summary>
        ${a && (a[2] || a[3]) ? `<p class="gris">${h(a[2])}${a[3] ? `<br>Points : ${h(a[3])}` : ''}</p>` : ''}
        <div class="liste">${lignes.map(([p, n]) => `<button data-periode="${n}"><span>${h(p[0] || 'Période')}</span><span>${montant(p)}</span><small>${h(p[1])} → ${h(p[2])}${p[5] ? ' · ' + h(p[5]) : ''}</small></button>`).join('')}</div>
        <button class="large" data-trimestres="${i}" data-an-releve="${an}">${a ? 'Modifier les trimestres' : 'Saisir les trimestres'}</button></details>`;
    }).join('')}
    ${boutons}`;
}

/* ---------- Saisie ---------- */
let edition = null;   // ligne en cours de modification, ou relevé lu en attente de validation

// Les changements de structure passent directement par le script : connexion obligatoire.
function empechement() {
  return (etat.version || 2) < 4 ? 'Mettez d’abord à jour le script du classeur (voir ⚙).'
    : !navigator.onLine ? 'Connexion nécessaire pour modifier le relevé.'
    : enCours ? 'Synchronisation en cours, réessayez dans un instant.' : '';
}

function fiche(titre, champsHtml, boutonsHtml) {
  champs = [];
  $('#formulaire').innerHTML = `<h2>${h(titre)}</h2>${champsHtml}<p class="moins" id="erreur"></p><div class="boutons"><button type="button" data-fermer>Annuler</button>${boutonsHtml}</div>`;
  $('#fiche').showModal();
}
const champ = (nom, libelle, valeur, mode = 'type="text"') => `<label>${libelle}<input name="${nom}" ${mode} value="${h(valeur ?? '')}"></label>`;
const ENREGISTRER = '<button class="principal" value="ligne">Enregistrer</button>';

function saisirLigne(table, nom, index, annee) {
  const l = releveDe(nom)[table][index] || null;
  edition = { table, nom, ancienne: l };
  const supprimer = l ? '<button value="supprimer">Supprimer</button>' : '';
  if (table === 'periodes') fiche(`Période · ${nom}`,
    champ('employeur', 'Employeur ou activité', l?.[0]) + champ('debut', 'Début', versIso(l?.[1]), 'type="date"') + champ('fin', 'Fin', versIso(l?.[2]), 'type="date"')
    + champ('revenu', 'Revenu soumis à cotisations', decimal(l?.[3]), 'type="text" inputmode="decimal"')
    + `<label>Monnaie<select name="monnaie"><option value="€">Euros</option><option value="FRF" ${l?.[4] === 'FRF' ? 'selected' : ''}>Francs</option></select></label>`
    + champ('regimes', 'Régime(s)', l?.[5]), supprimer + ENREGISTRER);
  else fiche(`Trimestres · ${nom}`,
    champ('annee', 'Année', l?.[0] ?? annee, 'type="text" inputmode="numeric"') + champ('trim', 'Trimestres retenus (0 à 4)', l?.[1], 'type="text" inputmode="numeric"')
    + champ('detail', 'Détail par régime', l?.[2]) + champ('points', 'Points par régime', l?.[3]), supprimer + ENREGISTRER);
}

function ligneSaisie(f) {
  const v = n => f[n].value.trim();
  if (edition.table === 'periodes') {
    const montant = v('revenu') === '' ? '' : nombre(v('revenu').replace(/[\s  €]/g, ''));
    if (!v('debut') || !v('fin') || v('fin') < v('debut')) return 'Indiquez une date de début et une date de fin cohérentes.';
    if (Number.isNaN(montant)) return 'Revenu non reconnu.';
    return [v('employeur'), versFr(v('debut')), versFr(v('fin')), montant, montant === '' ? '' : v('monnaie'), v('regimes')];
  }
  const an = +v('annee'), trim = +v('trim');
  if (!Number.isInteger(an) || an < 1950 || an > 2100) return 'Saisissez une année entre 1950 et 2100.';
  if (v('trim') === '' || !Number.isInteger(trim) || trim < 0 || trim > 4) return 'Saisissez de 0 à 4 trimestres.';
  if (releveDe(edition.nom).annees.some(a => a[0] === an && a[0] !== edition.ancienne?.[0])) return `${an} est déjà renseignée.`;
  return [an, trim, v('detail'), v('points')];
}

function apercuImport(r) {
  const noms = lireMois().noms;
  const annees = [...r.periodes.map(p => anDe(p[1])), ...r.annees.map(a => a[0])];
  const detaille = somme(r.annees.map(a => a[1])) || 0;
  edition = { releve: r };
  fiche('Relevé lu', `<p>${r.periodes.length} périodes et ${r.annees.length} années de trimestres, de ${Math.min(...annees)} à ${Math.max(...annees)}.</p>
    <p>${r.enregistres === '' ? '' : `Trimestres enregistrés : <b>${r.enregistres}</b>`}${r.requis === '' ? '' : ` sur ${r.requis} requis`}.</p>
    ${r.enregistres !== '' && detaille < r.enregistres ? `<p class="moins">Le tableau année par année n'en détaille que ${detaille} : il manque peut-être une page. Vous pourrez compléter à la main.</p>` : ''}
    <label>Relevé de<select name="personne">${noms.map((n, i) => `<option ${i === choix.pers ? 'selected' : ''}>${h(n)}</option>`).join('')}</select></label>
    <p class="gris">Il remplacera le relevé déjà enregistré pour cette personne, saisies à la main comprises.</p>`, '<button class="principal" value="releve">Enregistrer</button>');
}

async function importer(entree) {
  const fichier = entree.files[0];
  entree.value = '';
  if (!fichier) return;
  message = 'Lecture du relevé…'; afficherEtat();
  try {
    const r = await lirePdf(fichier);
    if (!r.periodes.length && !r.annees.length) throw new Error('aucune période trouvée');
    message = ''; afficherEtat(); apercuImport(r);
  } catch (e) {
    console.error(e);
    message = 'Ce PDF n’a pas été reconnu comme un relevé d’Info Retraite'; afficherEtat();
  }
}

// Renvoie true si le bouton concerne le relevé.
function validerReleve(e) {
  const quoi = e.submitter?.value;
  if (!['releve', 'ligne', 'supprimer'].includes(quoi) || !edition) return false;
  const f = e.target.elements;
  let action, refus = empechement();
  if (!refus && quoi === 'releve') {
    const r = edition.releve;
    const points = Object.entries(r.points).map(([regime, v]) => `${regime} ${decimal(v)}`).join(' ; ');
    action = { type: 'releve', nom: f.personne.value, releve: { synthese: [r.edite, r.requis, r.enregistres, points], annees: r.annees, periodes: r.periodes } };
  } else if (!refus) {
    const nouvelle = quoi === 'supprimer' ? null : ligneSaisie(f);
    if (typeof nouvelle === 'string') refus = nouvelle;
    else action = { type: 'ligne', table: edition.table, nom: edition.nom, ancienne: edition.ancienne, nouvelle };
  }
  if (refus) { e.preventDefault(); $('#erreur').textContent = refus; }
  else if (quoi === 'supprimer' && !confirm('Supprimer cette ligne du relevé ?')) e.preventDefault();
  else synchroniser(action);
  return true;
}

if (typeof module !== 'undefined') module.exports = { analyserReleve };
