/**
 * Mes Revenus : passerelle entre l'application et ce classeur.
 * 1. Exécuter une fois la fonction "installer" et noter la clé affichée dans le journal.
 * 2. Déployer > Nouveau déploiement > Application Web
 *    Exécuter en tant que : Moi    |    Qui a accès : Tout le monde
 * La clé reste dans les propriétés du script : ne pas l'écrire dans ce fichier.
 *
 * La saisie ne modifie jamais une formule. Seuls deux boutons, après confirmation, changent
 * la structure : « Ajouter l'année » (colonnes d'une année antérieure) et « Reporter le total ».
 */
const ONGLETS = {
  mois: /salaires.*imp/i,
  annuel: /[eé]volution salaires/i,
  indices: /indices/i,
  retraite: /retraite/i
};

function installer() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('CLE')) props.setProperty('CLE', Utilities.getUuid().replace(/-/g, ''));
  lireDonnees();
  console.log('Clé à saisir dans l’application : ' + props.getProperty('CLE'));
}

function onglet(cle) {
  const f = SpreadsheetApp.getActiveSpreadsheet().getSheets()
    .filter(s => ONGLETS[cle].test(s.getName()))[0];
  if (!f) throw new Error('Onglet introuvable : ' + cle);
  return f;
}

function fuseau() {
  return SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
}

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
  return d;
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
    if (!ONGLETS[s.s] || !(s.r >= 0 && s.r < 500) || !(s.c >= 0 && s.c < 200)) return refus.push(s);
    const f = onglet(s.s);
    // Dans les mois, la colonne est retrouvée par l'année : elle a pu se décaler depuis la saisie.
    let colonne = s.c + 1;
    if (s.s === 'mois' && s.a) {
      const debut = colonneAnnee(f, s.a);
      if (!debut || !(s.o >= 0 && s.o <= 5)) return refus.push(s);
      colonne = debut + s.o;
    }
    const cellule = f.getRange(s.r + 1, colonne);
    const actuelle = normaliser(cellule.getValue());
    if (identique(actuelle, s.v)) return;                      // déjà enregistrée
    if (cellule.getFormula() || !identique(actuelle, s.old)) return refus.push(s);
    cellule.setValue(aEcrire(s.v));
    // Nouvelle ligne d'échelon : prolonger la formule « Différence nette » située au-dessus.
    if (s.s === 'indices' && s.old === '' && s.r > 2) {
      const col = s.c < 7 ? 7 : 14;
      const dessus = f.getRange(s.r, col), cible = f.getRange(s.r + 1, col);
      if (dessus.getFormula() && !cible.getFormula() && cible.getValue() === '') dessus.copyTo(cible);
    }
  });
  return refus;
}

function colonneAnnee(f, annee) {
  return f.getDataRange().getValues()[0].indexOf(annee) + 1;
}

function lettre(n) {
  let s = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s;
  return s;
}

function ligneTotal(f) {
  const n = f.getDataRange().getValues().findIndex(l => String(l[0]).trim().toUpperCase() === 'TOTAL') + 1;
  if (!n) throw new Error('Ligne TOTAL introuvable');
  return n;
}

// Ligne d'une année dans « Evolution salaires », créée au-dessus des autres si elle manque.
function ligneAnnuelle(a, annee) {
  const v = a.getDataRange().getValues();
  const n = v.findIndex(l => l[0] === annee) + 1;
  if (n) return n;
  const suivante = v.findIndex(l => l[0] === annee + 1) + 1;
  if (!suivante) throw new Error('Année ' + (annee + 1) + ' absente de « Evolution salaires »');
  a.insertRowBefore(suivante);
  a.getRange(suivante, 1).setValue(annee);
  a.getRange(suivante, 4).setFormula('=SUM(B' + suivante + ':C' + suivante + ')');
  return suivante;
}

// Insère, avant la première année de « Salaires & impôts », le bloc vide de l'année précédente.
// Google Sheets ajuste lui-même les formules existantes, dans tous les onglets.
function ajouterAnnee(annee) {
  const f = onglet('mois');
  const titres = f.getDataRange().getValues()[0];
  if (titres.indexOf(annee) >= 0) return;                        // déjà ajoutée
  const annees = titres.filter(x => typeof x === 'number' && x > 1900);
  if (annee !== Math.min.apply(null, annees) - 1 || annee < 1950) throw new Error('Seule l’année précédant la première peut être ajoutée');
  if (titres.indexOf(annee + 1) !== 1) throw new Error('La première année doit commencer en colonne B');
  const total = ligneTotal(f);
  const lignes = f.getLastRow();

  f.insertColumnsAfter(1, 5);                                    // nouveau bloc : B à F
  f.insertColumnsAfter(11, 1);                                   // écart de l'ancienne première année : L
  const ancien = f.getRange(1, 7, lignes, 5);
  ancien.copyTo(f.getRange(1, 2, lignes, 5));
  for (let i = 0; i < 5; i++) f.setColumnWidth(2 + i, f.getColumnWidth(7 + i));
  for (let r = 3; r <= lignes; r++) {
    for (let c = 2; c <= 6; c++) {
      const cellule = f.getRange(r, c);
      const libelle = r > total && typeof cellule.getValue() === 'string';
      if (!cellule.getFormula() && !libelle) cellule.setValue('');
    }
  }
  f.getRange(1, 2).setValue(annee);
  f.getRange(2, 6).setValue('IMP ' + annee);
  for (let c = 2; c <= 6; c++) {
    for (let r = total + 1; r <= lignes; r++) {
      const cellule = f.getRange(r, c);
      if (/RBT\s*\/\s*RVT/i.test(cellule.getValue())) cellule.setValue('RBT / RVT ' + annee);
    }
  }

  // Écart d'impôt entre la nouvelle année et la suivante.
  f.getRange(1, 18, total, 1).copyTo(f.getRange(1, 12, total, 1), { formatOnly: true });
  f.setColumnWidth(12, f.getColumnWidth(18));
  f.getRange(1, 12).setValue('DIFF ' + String(annee).slice(2) + '/' + String(annee + 1).slice(2));
  for (let r = 3; r < total; r++) f.getRange(r, 12).setFormulaR1C1('=RC[-1]-RC[-6]');
  f.getRange(total, 12).setFormulaR1C1('=SUM(R3C:R[-1]C)');

  ligneAnnuelle(onglet('annuel'), annee);                        // le total saisi à la main reste
}

// Remplace le total annuel d'une personne par la somme de ses douze mois.
function reporterTotal(annee, p) {
  if (p !== 0 && p !== 1) throw new Error('Personne inconnue');
  const f = onglet('mois');
  const debut = colonneAnnee(f, annee);
  if (!debut) throw new Error('Année absente des mois');
  const colonne = debut + p * 2;
  const total = ligneTotal(f);
  for (let r = 3; r < total; r++) {
    if (f.getRange(r, colonne).getValue() === '') throw new Error('Les douze mois ne sont pas tous saisis');
  }
  const a = onglet('annuel');
  a.getRange(ligneAnnuelle(a, annee), 2 + p)
    .setFormula("='" + f.getName().replace(/'/g, "''") + "'!" + lettre(colonne) + total);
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
    verrou.waitLock(20000);
    pris = true;
    const refus = appliquer(q.saisies || []);
    const action = q.action;
    if (action) {
      SpreadsheetApp.flush();
      if (action.type === 'ajouter') ajouterAnnee(action.annee);
      else if (action.type === 'reporter') reporterTotal(action.annee, action.p);
      else throw new Error('Action inconnue');
    }
    SpreadsheetApp.flush();
    return reponse({ ok: true, donnees: lireDonnees(), refus: refus, fait: action ? action.type : null });
  } catch (erreur) {
    return reponse({ ok: false, erreur: String(erreur) });
  } finally {
    if (pris) verrou.releaseLock();
  }
}
