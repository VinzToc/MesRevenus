/**
 * Mes Revenus (version 4) : passerelle entre l'application et ce classeur.
 * 1. Exécuter la fonction "installer" : elle crée les onglets « Mensuel » et « Régularisations »
 *    à partir de l'ancien tableau (conservé en archive) et affiche la clé dans le journal.
 * 2. Déployer > Gérer les déploiements > Modifier > Version : Nouvelle version.
 *    (Première installation : Nouveau déploiement > Application Web,
 *    exécuter en tant que Moi, accès Tout le monde.)
 * La clé reste dans les propriétés du script : ne pas l'écrire dans ce fichier.
 *
 * La saisie ne modifie jamais une formule. La structure ne change que pour la bascule
 * initiale, la suppression des colonnes « Imposable », « Ajouter une année », « Ajouter une
 * personne » et « Reporter le total ».
 */
const ONGLETS = {
  mois: /^mensuel$/i,
  regul: /^r[eé]gularisations$/i,
  annuel: /[eé]volution salaires/i,
  retraite: /retraite/i
};
const MOIS = ['01 Janvier', '02 Février', '03 Mars', '04 Avril', '05 Mai', '06 Juin',
  '07 Juillet', '08 Août', '09 Septembre', '10 Octobre', '11 Novembre', '12 Décembre'];

function installer() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('CLE')) props.setProperty('CLE', Utilities.getUuid().replace(/-/g, ''));
  preparer();
  lireDonnees();
  console.log('Clé à saisir dans l’application : ' + props.getProperty('CLE'));
}

function classeur() { return SpreadsheetApp.getActiveSpreadsheet(); }

function chercher(motif) {
  return classeur().getSheets().filter(s => motif.test(s.getName()))[0] || null;
}

function onglet(cle) {
  const f = chercher(ONGLETS[cle]);
  if (!f) throw new Error('Onglet introuvable : ' + cle);
  return f;
}

// Numéro du mois d'une cellule « 01 Janvier », même si Sheets l'a transformée en date.
function numeroMois(x) {
  return x instanceof Date ? Number(Utilities.formatDate(x, fuseau(), 'M')) : parseInt(x, 10);
}

// Remet en texte les mois que Sheets a lus comme des dates.
function reparerMois() {
  const m = chercher(ONGLETS.mois);
  const n = m.getLastRow() - 1;
  if (n < 1) return;
  const plage = m.getRange(2, 2, n, 1);
  const v = plage.getValues();
  if (!v.some(l => l[0] instanceof Date)) return;
  plage.setNumberFormat('@');
  plage.setValues(v.map(l => [l[0] instanceof Date ? MOIS[numeroMois(l[0]) - 1] : l[0]]));
}

/* ---------- Bascule depuis l'ancien tableau (une seule fois) ---------- */
function preparer() {
  if (chercher(ONGLETS.mois) && chercher(ONGLETS.regul)) reparerMois();
  else basculer();
  supprimerImposable();
}

// Titres de « Mensuel » : les colonnes sont retrouvées par leur nom, pas par leur position.
function titres(m) {
  return m.getRange(1, 1, 1, m.getLastColumn()).getValues()[0].map(String);
}
const personnes = m => titres(m).filter(t => /^Net /.test(t)).map(t => t.slice(4));

// Le revenu imposable n'est plus suivi. Sheets ajuste les formules des autres onglets.
function supprimerImposable() {
  const m = chercher(ONGLETS.mois);
  const t = titres(m);
  for (let c = t.length - 1; c >= 0; c--) if (/^Imposable /.test(t[c])) m.deleteColumn(c + 1);
}

function basculer() {
  const ancien = classeur().getSheets()
    .filter(s => /salaires.*imp/i.test(s.getName()) && !/^archive/i.test(s.getName()))[0];
  if (!ancien) throw new Error('Ancien onglet « Salaires & impôts » introuvable');

  const plage = ancien.getDataRange();
  const v = plage.getValues();
  const formules = plage.getFormulas();
  const blocs = [];
  v[0].forEach((x, c) => { if (typeof x === 'number' && x > 1900) blocs.push({ annee: x, col: c }); });
  blocs.sort((a, b) => a.annee - b.annee);
  const lignesMois = [];
  v.forEach((l, r) => { if (r > 1 && lignesMois.length < 12 && String(l[0]).trim()) lignesMois.push(r); });
  const total = v.findIndex(l => String(l[0]).trim().toUpperCase() === 'TOTAL');
  if (!blocs.length || lignesMois.length !== 12 || total < 0) throw new Error('L’ancien tableau n’a pas la forme attendue');
  const noms = [0, 2].map(i => String(v[1][blocs[0].col + i]).replace(/\s+S$/i, '').trim());

  const mensuel = [];
  const regul = [];
  const rbt = v.findIndex(l => l.some(x => /RBT\s*\/\s*RVT/i.test(x)));
  blocs.forEach(b => {
    lignesMois.forEach((r, m) => mensuel.push([b.annee, MOIS[m]].concat([0, 1, 2, 3, 4].map(i => v[r][b.col + i]))));
    let montant = '';
    if (rbt >= 0) {
      const sous = formules[rbt + 1] || [];
      montant = v[rbt][b.col + (sous[b.col + 4] ? 4 : 5)];
    }
    regul.push([b.annee, typeof montant === 'number' ? montant : '']);
  });

  // Contrôle : la somme des douze lignes doit redonner la ligne TOTAL de l'ancien tableau.
  blocs.forEach((b, n) => [0, 1, 2, 3, 4].forEach(i => {
    const somme = mensuel.slice(n * 12, n * 12 + 12).reduce((s, l) => s + (Number(l[2 + i]) || 0), 0);
    if (Math.abs(somme - (Number(v[total][b.col + i]) || 0)) > 0.01) {
      throw new Error('Total différent pour ' + b.annee + ' : rien n’a été modifié');
    }
  }));

  [ONGLETS.mois, ONGLETS.regul].forEach(motif => { const reste = chercher(motif); if (reste) classeur().deleteSheet(reste); });
  const m = classeur().insertSheet('Mensuel', 0);
  const entetes = ['Année', 'Mois', 'Net ' + noms[0], 'Imposable ' + noms[0], 'Net ' + noms[1], 'Imposable ' + noms[1], 'Impôt'];
  m.getRange(1, 1, 1, 7).setValues([entetes]).setFontWeight('bold').setBackground('#14213d').setFontColor('#ffffff');
  agrandir(m, mensuel.length + 1);
  m.getRange(2, 2, m.getMaxRows() - 1, 1).setNumberFormat('@');   // « 01 Janvier » reste du texte
  m.getRange(2, 1, mensuel.length, 7).setValues(mensuel);
  m.getRange(2, 3, m.getMaxRows() - 1, 5).setNumberFormat('#,##0.00 €');
  m.setFrozenRows(1);
  m.setFrozenColumns(2);

  const g = classeur().insertSheet('Régularisations', 1);
  g.getRange(1, 1, 1, 4).setValues([['Année', 'Remboursé (+) / reversé (−)', 'Impôt prélevé', 'Impôt après régularisation']])
    .setFontWeight('bold').setBackground('#14213d').setFontColor('#ffffff');
  g.getRange(2, 1, regul.length, 2).setValues(regul);
  regul.forEach((l, i) => formulesRegul(g, i + 2));
  g.getRange(2, 2, g.getMaxRows() - 1, 3).setNumberFormat('#,##0.00 €');
  g.setColumnWidth(2, 200);
  g.setColumnWidth(4, 200);
  g.setFrozenRows(1);
  SpreadsheetApp.flush();

  // « Evolution salaires » : les totaux calculés viennent désormais de « Mensuel ».
  const a = onglet('annuel');
  const annuel = a.getDataRange().getValues();
  const liens = a.getDataRange().getFormulas();
  annuel.forEach((l, r) => {
    if (typeof l[0] !== 'number' || !blocs.some(b => b.annee === l[0])) return;
    [0, 1].forEach(p => {
      if ((liens[r][1 + p] || '').indexOf(ancien.getName()) >= 0) a.getRange(r + 1, 2 + p).setFormula(totalAnnuel(l[0], noms[p]));
    });
  });
  ancien.setName('Archive ' + ancien.getName());
}

// Formules sans virgule ni point-virgule : valables quel que soit le réglage régional.
function totalAnnuel(annee, nom) {
  const m = chercher(ONGLETS.mois);
  const colonne = lettre(titres(m).indexOf('Net ' + nom) + 1);
  return '=SUMPRODUCT((Mensuel!$A$2:$A=' + annee + ')*Mensuel!$' + colonne + '$2:$' + colonne + ')';
}

function lettre(n) {
  let s = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s;
  return s;
}

function formulesRegul(g, ligne) {
  const impot = lettre(titres(chercher(ONGLETS.mois)).indexOf('Impôt') + 1);
  g.getRange(ligne, 3).setFormula('=SUMPRODUCT((Mensuel!$A$2:$A=A' + ligne + ')*Mensuel!$' + impot + '$2:$' + impot + ')');
  g.getRange(ligne, 4).setFormula('=C' + ligne + '-B' + ligne);
}

function agrandir(f, lignes) {
  const manque = lignes - f.getMaxRows();
  if (manque > 0) f.insertRowsAfter(f.getMaxRows(), manque);
}

/* ---------- Lecture et saisie ---------- */
function fuseau() { return classeur().getSpreadsheetTimeZone(); }

function normaliser(v) {
  return v instanceof Date ? Utilities.formatDate(v, fuseau(), 'yyyy-MM-dd') : v;
}

function lireDonnees() {
  const d = {};
  Object.keys(ONGLETS).forEach(cle => {
    const plage = onglet(cle).getDataRange();
    const formules = [];
    plage.getFormulas().forEach((ligne, r) => ligne.forEach((x, c) => { if (x) formules.push(r + ',' + c); }));
    d[cle] = { v: plage.getValues().map(l => l.map(normaliser)), f: formules };
  });
  d.releve = {};
  Object.keys(RELEVE).forEach(cle => { d.releve[cle] = lignesReleve(cle).map(l => l.map(normaliser)); });
  return d;
}

/* ---------- Relevé de carrière ---------- */
// « texte » : colonnes gardées au format texte (dates jj/mm/aaaa, libellés).
const RELEVE = {
  periodes: { nom: 'Relevé périodes', titres: ['Personne', 'Employeur / activité', 'Début', 'Fin', 'Revenu', 'Monnaie', 'Régimes'], texte: [1, 2, 3, 4, 6, 7] },
  annees: { nom: 'Relevé trimestres', titres: ['Personne', 'Année', 'Trimestres', 'Durée par régime', 'Points par régime'], texte: [1, 4, 5] },
  synthese: { nom: 'Relevé synthèse', titres: ['Personne', 'Édité le', 'Trimestres requis', 'Trimestres enregistrés', 'Total des points'], texte: [1, 2, 5] }
};

const feuilleReleve = cle => classeur().getSheets().filter(s => s.getName() === RELEVE[cle].nom)[0];

function lignesReleve(cle) {
  const f = feuilleReleve(cle);
  return f ? f.getDataRange().getValues().slice(1).filter(l => l[0] !== '').map(l => l.slice(0, RELEVE[cle].titres.length)) : [];
}

// Un libellé ne doit jamais être pris pour une formule.
const propre = x => typeof x === 'number' ? x : String(x === null || x === undefined ? '' : x).replace(/^[\s=+\-@]+/, '').slice(0, 200);

function ecrireReleve(cle, lignes) {
  const def = RELEVE[cle], n = def.titres.length;
  let f = feuilleReleve(cle);
  if (!f) {
    f = classeur().insertSheet(def.nom, classeur().getSheets().length);
    f.getRange(1, 1, 1, n).setValues([def.titres]).setFontWeight('bold').setBackground('#14213d').setFontColor('#ffffff');
    f.setFrozenRows(1);
  }
  if (f.getLastRow() > 1) f.getRange(2, 1, f.getLastRow() - 1, n).clearContent();
  if (!lignes.length) return;
  agrandir(f, lignes.length + 1);
  def.texte.forEach(c => f.getRange(2, c, lignes.length, 1).setNumberFormat('@'));
  f.getRange(2, 1, lignes.length, n).setValues(lignes);
}

// « 31/12/2004 » → « 20041231 », pour trier.
const rang = x => typeof x === 'number' ? ('000' + x).slice(-4) : String(x).split('/').reverse().join('');
function trierReleve(cle, lignes) {
  const c = cle === 'periodes' ? 2 : 1;    // début, ou année
  return lignes.sort((a, b) => { const x = a[0] + rang(a[c]), y = b[0] + rang(b[c]); return x < y ? -1 : x > y ? 1 : 0; });
}

function personneConnue(nom) {
  if (personnes(onglet('mois')).indexOf(nom) < 0) throw new Error('Personne inconnue');
}

// Import : remplace tout le relevé d'une personne.
function enregistrerReleve(nom, r) {
  personneConnue(nom);
  if (!r || !(r.periodes.length + r.annees.length) || r.periodes.length > 1000 || r.annees.length > 80) throw new Error('Relevé non valide');
  const avec = l => [nom].concat(l.map(propre));
  const nouvelles = { periodes: r.periodes.map(avec), annees: r.annees.map(avec), synthese: [avec(r.synthese)] };
  Object.keys(RELEVE).forEach(cle => {
    const n = RELEVE[cle].titres.length;
    if (nouvelles[cle].some(l => l.length !== n)) throw new Error('Relevé non valide');
  });
  Object.keys(RELEVE).forEach(cle => ecrireReleve(cle, trierReleve(cle, lignesReleve(cle).filter(l => l[0] !== nom).concat(nouvelles[cle]))));
}

// Ajout, modification ou suppression d'une seule ligne, retrouvée par son contenu.
function modifierLigne(cle, nom, ancienne, nouvelle) {
  personneConnue(nom);
  if (cle !== 'periodes' && cle !== 'annees') throw new Error('Tableau inconnu');
  const lignes = lignesReleve(cle);
  let i = -1;
  if (ancienne) {
    const cherche = [nom].concat(ancienne);
    i = lignes.findIndex(l => l.every((x, c) => identique(normaliser(x), cherche[c])));
    if (i < 0) throw new Error('La ligne a changé dans le classeur : synchronisez puis recommencez');
  }
  if (nouvelle) {
    const ligne = [nom].concat(nouvelle.map(propre));
    if (ligne.length !== RELEVE[cle].titres.length) throw new Error('Ligne non valide');
    if (i < 0) lignes.push(ligne); else lignes[i] = ligne;
  } else if (i >= 0) lignes.splice(i, 1);
  ecrireReleve(cle, trierReleve(cle, lignes));
}

function identique(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-6;
  return String(a) === String(b);
}

function aEcrire(v) {
  if (typeof v === 'number') return v;
  const t = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return Utilities.parseDate(t, fuseau(), 'yyyy-MM-dd');
  // L'apostrophe force du texte : une saisie commençant par "=" ne devient pas une formule.
  return t === '' ? '' : "'" + t;
}

// Applique les saisies et renvoie celles qui ont été refusées.
function appliquer(saisies) {
  const refus = [];
  saisies.forEach(s => {
    if (!ONGLETS[s.s] || !(s.c >= 0 && s.c < 50)) return refus.push(s);
    const f = onglet(s.s);
    let ligne = s.r + 1;
    let colonne = s.c + 1;
    // Mois et régularisations sont retrouvés par l'année (et le mois), même après un tri.
    if (s.s === 'mois' || s.s === 'regul') {
      const v = f.getDataRange().getValues();
      const i = v.findIndex(l => l[0] === s.a && (s.s === 'regul' || numeroMois(l[1]) === s.m));
      // Mois : la colonne est désignée par son titre (« Net … » ou « Impôt »).
      if (s.s === 'mois') colonne = /^(Net .+|Impôt)$/.test(s.k) ? v[0].indexOf(s.k) + 1 : 0;
      else colonne = s.c === 1 ? 2 : 0;
      if (i < 1 || !colonne) return refus.push(s);
      ligne = i + 1;
    } else if (!(s.r >= 0 && s.r < 1000)) return refus.push(s);
    const cellule = f.getRange(ligne, colonne);
    const actuelle = normaliser(cellule.getValue());
    if (identique(actuelle, s.v)) return;                      // déjà enregistrée
    if (cellule.getFormula() || !identique(actuelle, s.old)) return refus.push(s);
    cellule.setValue(aEcrire(s.v));
  });
  return refus;
}

/* ---------- Ajouter une année, reporter un total ---------- */
// Ligne d'une année dans « Evolution salaires », créée à sa place si elle manque.
function ligneAnnuelle(a, annee) {
  const v = a.getDataRange().getValues();
  let n = v.findIndex(l => l[0] === annee) + 1;
  if (n) return n;
  const suivante = v.findIndex(l => typeof l[0] === 'number' && l[0] > annee) + 1;
  if (suivante) {
    a.insertRowBefore(suivante);
    n = suivante;
  } else {
    let derniere = 1;
    v.forEach((l, r) => { if (typeof l[0] === 'number') derniere = r + 1; });
    a.insertRowAfter(derniere);
    n = derniere + 1;
  }
  a.getRange(n, 1).setValue(annee);
  formuleTotal(a, n);
  return n;
}

// Colonne d'une personne dans « Evolution salaires » (0 si absente).
function colonneAnnuelle(a, nom) {
  return a.getRange(1, 1, 1, a.getLastColumn()).getValues()[0]
    .map(t => String(t).trim().toLowerCase()).indexOf(nom.toLowerCase()) + 1;
}

// La colonne TOTAL additionne toutes les colonnes des personnes.
function formuleTotal(a, ligne) {
  const total = colonneAnnuelle(a, 'total');
  a.getRange(ligne, total).setFormula('=SUM(B' + ligne + ':' + lettre(total - 1) + ligne + ')');
}

// Relie au « Mensuel » les cellules vides d'une année : un total saisi à la main est conservé.
function relier(a, ligne, annee, nom) {
  const colonne = colonneAnnuelle(a, nom);
  if (!colonne) return;
  const cellule = a.getRange(ligne, colonne);
  if (!cellule.getFormula() && cellule.getValue() === '') cellule.setFormula(totalAnnuel(annee, nom));
}

function ajouterAnnee(annee) {
  if (!(annee >= 1950 && annee <= 2100 && annee % 1 === 0)) throw new Error('Année non valide');
  const m = onglet('mois');
  if (m.getDataRange().getValues().some(l => l[0] === annee)) return;      // déjà là
  const t = titres(m);
  const debut = m.getLastRow() + 1;
  agrandir(m, debut + 11);
  m.getRange(debut, 2, 12, 1).setNumberFormat('@');
  m.getRange(debut, 1, 12, t.length).setValues(MOIS.map(nom => t.map((x, c) => c === 0 ? annee : c === 1 ? nom : '')));
  m.getRange(debut, 3, 12, t.length - 2).setNumberFormat('#,##0.00 €');
  m.getRange(2, 1, m.getLastRow() - 1, t.length).sort([{ column: 1, ascending: true }, { column: 2, ascending: true }]);

  const g = onglet('regul');
  if (!g.getDataRange().getValues().some(l => l[0] === annee)) {
    const n = g.getLastRow() + 1;
    agrandir(g, n);
    g.getRange(n, 1, 1, 2).setValues([[annee, '']]);
    g.getRange(n, 2, 1, 3).setNumberFormat('#,##0.00 €');
    g.getRange(2, 1, n - 1, 2).sort([{ column: 1, ascending: true }]);
    formulesRegul(g, n);
  }

  const a = onglet('annuel');
  const ligne = ligneAnnuelle(a, annee);
  formuleTotal(a, ligne);
  personnes(m).forEach(nom => relier(a, ligne, annee, nom));
}

// Nouvelle personne : une colonne « Net … » dans « Mensuel » et une colonne dans « Evolution salaires ».
function ajouterPersonne(saisi) {
  const nom = String(saisi || '').trim();
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ' -]{0,19}$/.test(nom) || nom.toLowerCase() === 'total') throw new Error('Prénom non valide');
  const m = onglet('mois');
  const liste = personnes(m);
  if (liste.some(x => x.toLowerCase() === nom.toLowerCase())) return;       // déjà là
  if (liste.length >= 5) throw new Error('Cinq personnes au maximum');
  const colonne = m.getLastColumn() + 1;
  if (colonne > m.getMaxColumns()) m.insertColumnsAfter(m.getMaxColumns(), 1);
  m.getRange(1, colonne).setValue('Net ' + nom).setFontWeight('bold').setBackground('#14213d').setFontColor('#ffffff');
  m.getRange(2, colonne, m.getMaxRows() - 1, 1).setNumberFormat('#,##0.00 €');

  const a = onglet('annuel');
  const total = colonneAnnuelle(a, 'total');
  if (!total) throw new Error('Colonne TOTAL introuvable dans « Evolution salaires »');
  if (!colonneAnnuelle(a, nom)) {
    a.insertColumnBefore(total);
    a.getRange(1, total).setValue(nom.toUpperCase());
  }
  const annees = m.getDataRange().getValues().map(l => l[0]);
  a.getDataRange().getValues().forEach((l, i) => {
    if (typeof l[0] !== 'number') return;
    formuleTotal(a, i + 1);
    if (annees.indexOf(l[0]) >= 0) relier(a, i + 1, l[0], nom);
  });
}

// Remplace le total annuel d'une personne par la somme de ses douze mois.
function reporterTotal(annee, nom) {
  const v = onglet('mois').getDataRange().getValues();
  const c = v[0].indexOf('Net ' + nom);
  if (c < 0) throw new Error('Personne inconnue');
  const mois = v.filter(l => l[0] === annee);
  if (mois.length !== 12 || mois.some(l => l[c] === '')) throw new Error('Les douze mois ne sont pas tous saisis');
  const a = onglet('annuel');
  const colonne = colonneAnnuelle(a, nom);
  if (!colonne) throw new Error('Colonne absente de « Evolution salaires »');
  a.getRange(ligneAnnuelle(a, annee), colonne).setFormula(totalAnnuel(annee, nom));
}

function doPost(e) {
  const reponse = o => ContentService.createTextOutput(JSON.stringify(o))
    .setMimeType(ContentService.MimeType.JSON);
  const verrou = LockService.getScriptLock();
  let pris = false;
  try {
    const q = JSON.parse(e.postData.contents);
    const cle = PropertiesService.getScriptProperties().getProperty('CLE');
    if (!cle || q.cle !== cle) return reponse({ ok: false, erreur: 'cle' });
    verrou.waitLock(30000);
    pris = true;
    preparer();
    const refus = appliquer(q.saisies || []);
    const action = q.action;
    if (action) {
      SpreadsheetApp.flush();
      if (action.type === 'ajouter') ajouterAnnee(action.annee);
      else if (action.type === 'personne') ajouterPersonne(action.nom);
      else if (action.type === 'reporter') reporterTotal(action.annee, action.nom);
      else if (action.type === 'releve') enregistrerReleve(action.nom, action.releve);
      else if (action.type === 'ligne') modifierLigne(action.table, action.nom, action.ancienne, action.nouvelle);
      else throw new Error('Action inconnue');
    }
    SpreadsheetApp.flush();
    return reponse({ ok: true, version: 4, donnees: lireDonnees(), refus: refus, fait: action ? action.type : null });
  } catch (erreur) {
    return reponse({ ok: false, erreur: String(erreur) });
  } finally {
    if (pris) verrou.releaseLock();
  }
}
