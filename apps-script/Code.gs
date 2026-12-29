/**
 * Mes Revenus : passerelle entre l'application et ce classeur.
 * 1. Exécuter une fois la fonction "installer" et noter la clé affichée dans le journal.
 * 2. Déployer > Nouveau déploiement > Application Web
 *    Exécuter en tant que : Moi    |    Qui a accès : Tout le monde
 * La clé reste dans les propriétés du script : ne pas l'écrire dans ce fichier.
 *
 * Le script ne modifie que les cellules saisies dans l'application, jamais une formule.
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
    const cellule = f.getRange(s.r + 1, s.c + 1);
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
    SpreadsheetApp.flush();
    return reponse({ ok: true, donnees: lireDonnees(), refus: refus });
  } catch (erreur) {
    return reponse({ ok: false, erreur: String(erreur) });
  } finally {
    if (pris) verrou.releaseLock();
  }
}
