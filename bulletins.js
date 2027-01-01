'use strict';
// Bulletins de salaire : les mises en page sont trop variées pour des modèles. On cherche des
// libellés (« net payé », « prélèvement à la source »…), on montre ce qui a été trouvé et rien
// n'est enregistré sans validation. Le PDF est lu sur l'appareil et n'est envoyé nulle part.

const NOMS_MOIS = ['janvier','fevrier','mars','avril','mai','juin','juillet','aout','septembre','octobre','novembre','decembre'];
const simplifier = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, ' ').replace(/\s+/g, ' ').trim();
// Montant à deux décimales : « 2 345,67 », « 2.345,67 », « -187.50 ».
const MONTANT = /-?\s?(?:\d{1,3}(?:[ .\u00a0\u202f]\d{3})+|\d+)[.,]\d\d-?(?![\d.,]| ?%)/g;
const valeur = t => {
  const s = t.replace(/[\s\u00a0\u202f]/g, '');
  const chiffres = s.replace(/-/g, '').replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.');
  return (s.includes('-') ? -1 : 1) * Number(chiffres);
};

// Regroupe les textes d'une page en lignes, puis repère les montants et leur position.
function lignesDe(items) {
  const lignes = [];
  items.filter(i => i.s.trim()).slice().sort((a, b) => b.y - a.y || a.x - b.x).forEach(i => {
    const l = lignes[lignes.length - 1];
    if (l && l.y - i.y <= 3) l.items.push(i); else lignes.push({ y: i.y, items: [i] });
  });
  return lignes.map(l => {
    l.items.sort((a, b) => a.x - b.x);
    let texte = '';
    const bornes = l.items.map(i => {
      // Deux espaces séparent deux cases distinctes.
      const p = l.items[l.items.indexOf(i) - 1];
      if (p) { const vide = i.x - (p.x + (p.w || p.s.length * 5)); texte += vide < 1.5 ? '' : vide < 8 ? ' ' : '  '; }
      const debut = texte.length;
      texte += i.s.trim();
      return { debut, x: i.x, w: i.w || i.s.length * 5, n: i.s.trim().length || 1 };
    });
    const abscisse = p => { const b = [...bornes].reverse().find(b => b.debut <= p) || bornes[0]; return b.x + b.w * Math.min(1, (p - b.debut) / b.n); };
    const montants = [...texte.matchAll(MONTANT)].map(m => {
      // Le motif peut commencer par l'espace qui précède le montant.
      const debut = m.index + m[0].length - m[0].trimStart().length;
      return { v: valeur(m[0]), debut, x: abscisse(debut), droite: abscisse(m.index + m[0].length - 1) };
    });
    return { y: l.y, texte, montants, abscisse };
  });
}
// Le libellé qui précède un montant, sans chiffres : sert à le proposer et à le retenir.
const libelleAvant = (ligne, m) => simplifier(ligne.texte.slice(0, m.debut).replace(MONTANT, ' ').replace(/[\d%€:*()=\/+-]+/g, ' ')).slice(-60);

const REGLES = {
  net: {
    motifs: [/net (paye|a vous payer|verse)\b/, /net a payer au salarie|salaire net (paye|verse)|montant (net )?(verse|vire|paye)\b/, /net a payer/, /\bvirement\b|\bnet paye\b/],
    exclus: /avant|imposable|social|cumul|fiscal|annuel|brut/
  },
  impot: {
    motifs: [/impot (sur le revenu )?(preleve|retenu) a la source/, /prelevement a la source|\bpas\b.*(preleve|retenu)|montant (du )?(pas|prelevement)/, /impot sur le revenu|impot preleve/],
    exclus: /avant|cumul|imposable|net a payer|net paye|annuel/
  }
};

function choisir(quoi, lignes, appris) {
  const regle = REGLES[quoi];
  // Les libellés choisis auparavant par l'utilisateur passent en premier.
  for (const libelle of appris) {
    for (const l of lignes) {
      const m = l.montants.find(m => libelleAvant(l, m) === libelle);
      if (m) return { v: Math.abs(m.v), libelle, sur: true };
    }
  }
  for (const motif of regle.motifs) {
    let trouve = null;
    lignes.forEach((l, n) => {
      // Chaque case de la ligne est examinée à part : « net imposable » n'écarte pas sa voisine.
      const cases = [...l.texte.matchAll(/\S+(?: \S+)*/g)];
      const k = cases.findIndex(c => { const s = simplifier(c[0]); return motif.test(s) && !regle.exclus.test(s); });
      if (k < 0) return;
      const xLibelle = l.abscisse(cases[k].index);
      const voisine = cases.slice(k + 1).find(c => /[a-z]{3}/.test(simplifier(c[0])));
      const limite = voisine ? l.abscisse(voisine.index) : xLibelle + 150;
      let liste = l.montants.filter(m => m.droite > xLibelle);
      // Présentation en cases : le montant est sous le libellé.
      if (!liste.length) {
        for (const dessous of lignes.slice(n + 1, n + 4)) {
          if (l.y - dessous.y > 32) break;
          liste = dessous.montants.filter(m => m.droite > xLibelle - 20 && m.x < limite);
          if (quoi === 'net') liste = liste.slice(0, 1);
          if (liste.length) break;
        }
      }
      if (!liste.length) return;
      let m = quoi === 'net' ? liste[liste.length - 1] : montantImpot(l, liste);
      if (m) trouve = { v: Math.abs(m.v), libelle: libelleAvant(l, l.montants.includes(m) ? m : { debut: l.texte.length }), sur: false };
    });
    if (trouve) return trouve;
  }
  return null;
}

// Sur la ligne d'impôt figurent souvent la base, le taux et le montant retenu.
function montantImpot(ligne, liste) {
  const taux = [...ligne.texte.matchAll(/(\d{1,2}(?:[.,]\d+)?) ?%/g)].map(m => valeur(m[1]) / 100);
  for (const t of taux) {
    for (const m of liste) if (liste.some(base => base !== m && Math.abs(Math.abs(base.v) * t - Math.abs(m.v)) < 1)) return m;
  }
  // Taux écrit sans « % » : montant = base × taux.
  for (const base of liste) for (const t of liste) for (const m of liste) {
    if (base !== t && t !== m && base !== m && Math.abs(t.v) < 60 && Math.abs(Math.abs(base.v * t.v / 100) - Math.abs(m.v)) < 0.02) return m;
  }
  return liste[liste.length - 1];
}

function periodeDe(lignes) {
  const textes = lignes.map(l => simplifier(l.texte));
  const annee = a => a >= 1950 && a <= 2100;
  // « du 01/03/2025 au 31/03/2025 » : la fin de période fait foi.
  for (const t of textes) {
    const m = /(?:du|periode)\D{0,12}\d\d[\/.]\d\d[\/.]\d{4}\s*(?:au|-|a)\s*\d\d[\/.](\d\d)[\/.](\d{4})/.exec(t);
    if (m && annee(+m[2])) return { m: +m[1], a: +m[2] };
  }
  const nom = new RegExp(`\\b(${NOMS_MOIS.join('|')})\\b\\s*[-/]?\\s*((?:19|20)\\d\\d)\\b`);
  const prioritaires = textes.filter(t => /periode|bulletin|paie|paye de|mois/.test(t));
  for (const t of [...prioritaires, ...textes]) {
    const m = nom.exec(t);
    if (m) return { m: NOMS_MOIS.indexOf(m[1]) + 1, a: +m[2] };
  }
  for (const t of textes) {
    const m = /(?:periode|mois|paie)\D{0,20}?\b(0[1-9]|1[0-2])[\/.-]((?:19|20)\d\d)\b/.exec(t);
    if (m) return { m: +m[1], a: +m[2] };
  }
  return { m: null, a: null };
}

// pages : textes { s, x, y, w } de chaque page. Une page = au plus un bulletin ; les pages sans
// net (suite ou annexe) complètent le bulletin précédent.
function analyserBulletins(pages, appris = { net: [], impot: [] }) {
  const bulletins = [];
  pages.forEach(items => {
    const lignes = lignesDe(items);
    if (!lignes.length) return;
    const b = { periode: periodeDe(lignes), net: choisir('net', lignes, appris.net), impot: choisir('impot', lignes, appris.impot), montants: [] };
    lignes.forEach(l => l.montants.forEach(m => b.montants.push({ v: Math.abs(m.v), libelle: libelleAvant(l, m) })));
    const avant = bulletins[bulletins.length - 1];
    const meme = avant && (b.periode.m === null || (b.periode.m === avant.periode.m && b.periode.a === avant.periode.a));
    if (meme) {
      avant.net = b.net || avant.net; avant.impot = b.impot || avant.impot; avant.montants.push(...b.montants);
    } else bulletins.push(b);
  });
  return bulletins;
}

/* ---------- Validation et enregistrement ---------- */
let lus = [];

const appris = () => etat.libelles || (etat.libelles = { net: [], impot: [] });
const saisie = v => v === null || v === undefined ? '' : String(v).replace('.', ',');

async function importerBulletins(entree) {
  const fichiers = [...entree.files];
  entree.value = '';
  if (!fichiers.length) return;
  message = 'Lecture des bulletins…'; afficherEtat();
  lus = [];
  const illisibles = [];
  for (const f of fichiers) {
    try {
      const pages = await textesPdf(f);
      const trouves = analyserBulletins(pages, appris()).filter(b => b.montants.length);
      if (!trouves.length) illisibles.push(f.name); else trouves.forEach(b => lus.push({ ...b, fichier: f.name }));
    } catch (e) { console.error(e); illisibles.push(f.name); }
  }
  message = ''; afficherEtat();
  lus.sort((a, b) => (a.periode.a * 12 + a.periode.m) - (b.periode.a * 12 + b.periode.m));
  apercuBulletins(illisibles);
}

function apercuBulletins(illisibles) {
  const m = lireMois();
  const options = (b, i, quoi) => `<select name="${quoi}Autre${i}" data-autre="${quoi}${i}" aria-label="Autre montant du bulletin"><option value="">Choisir un autre montant du bulletin…</option>${b.montants.map((x, n) => `<option value="${n}">${h(x.libelle || 'sans libellé')} : ${euros(x.v, 2)}</option>`).join('')}</select>`;
  const rejet = illisibles.length ? `<p class="moins">Non lu (image scannée ou fichier sans montant) : ${illisibles.map(h).join(', ')}. La lecture des scans n'est pas prise en charge.</p>` : '';
  champs = [];
  $('#formulaire').innerHTML = `<h2>Bulletins lus</h2>${rejet}${!lus.length ? '' : `<label>Bulletins de<select name="personne">${m.noms.map((n, i) => `<option value="${i}" ${i === choix.pers ? 'selected' : ''}>${h(n)}</option>`).join('')}</select></label>
    <label>Impôt d'un mois déjà rempli<select name="mode"><option value="garder">Ne pas modifier</option><option value="ajouter">Ajouter celui du bulletin (autre personne du foyer)</option><option value="remplacer">Remplacer</option></select></label>
    <div class="notes">${lus.map((b, i) => `<fieldset><legend>${h(b.fichier)}</legend>
      <label>Mois<select name="mois${i}"><option value="">À choisir</option>${MOIS.map((t, n) => `<option value="${n}" ${n + 1 === b.periode.m ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Année<input name="an${i}" inputmode="numeric" value="${b.periode.a || ''}"></label>
      <label>Net perçu${b.net ? ` <span class="gris">(« ${h(b.net.libelle)} »)</span>` : ' <span class="moins">non trouvé</span>'}<input name="net${i}" inputmode="decimal" value="${saisie(b.net?.v)}"></label>${options(b, i, 'net')}
      <label>Impôt prélevé${b.impot ? ` <span class="gris">(« ${h(b.impot.libelle)} »)</span>` : ' <span class="gris">non trouvé</span>'}<input name="impot${i}" inputmode="decimal" value="${saisie(b.impot?.v)}"></label>${options(b, i, 'impot')}
      <p class="gris" data-deja="${i}"></p></fieldset>`).join('')}</div>
    <p class="gris">Montants en euros. Vérifiez-les avant d'enregistrer ; un champ vide n'est pas enregistré.</p>`}
    <p class="moins" id="erreur"></p><div class="boutons"><button type="button" data-fermer>Annuler</button>${lus.length ? '<button class="principal" value="bulletins">Enregistrer</button>' : ''}</div>`;
  $('#fiche').showModal();
  dejaSaisi();
}

// Rappelle ce que le classeur contient déjà pour le mois de chaque bulletin.
function dejaSaisi() {
  const f = $('#formulaire').elements, m = lireMois();
  lus.forEach((b, i) => {
    const zone = document.querySelector(`[data-deja="${i}"]`);
    if (!zone) return;
    const mois = f['mois' + i].value, a = +f['an' + i].value, p = +f.personne.value;
    if (mois === '' || !a) { zone.textContent = ''; return; }
    zone.textContent = !m.annees.includes(a) ? `L'année ${a} n'existe pas encore : ajoutez-la d'abord (bouton « Ajouter une année »).`
      : `Déjà enregistré : net ${euros(m.net(a, +mois, p), 2)}, impôt du foyer ${euros(m.impot(a, +mois), 2)}.`;
  });
}

function autreMontant(cible) {
  const [, quoi, i] = /^(net|impot)(\d+)$/.exec(cible.dataset.autre);
  const b = lus[+i], x = b.montants[+cible.value];
  if (!x) return;
  $('#formulaire').elements[quoi + i].value = saisie(x.v);
  b[quoi] = { v: x.v, libelle: x.libelle, choisi: true };
}

// Renvoie true si le bouton concerne les bulletins.
function validerBulletins(e) {
  if (e.submitter?.value !== 'bulletins') return false;
  const f = e.target.elements, m = lireMois(), p = +f.personne.value;
  const parMois = new Map();
  let erreur = structure ? 'Classeur en cours de modification, patientez.' : '';
  lus.forEach((b, i) => {
    const lire = nom => { const t = f[nom + i].value.replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.'); return t === '' ? null : Number(t); };
    const net = lire('net'), impot = lire('impot');
    if (erreur || (net === null && impot === null)) return;
    const mois = f['mois' + i].value, a = +f['an' + i].value;
    if (mois === '' || !a) erreur = `${b.fichier} : indiquez le mois et l’année.`;
    else if (!m.annees.includes(a)) erreur = `Ajoutez d’abord l’année ${a}.`;
    else if (Number.isNaN(net) || Number.isNaN(impot)) erreur = `${b.fichier} : montant non reconnu.`;
    else {
      // Deux bulletins pour le même mois (deux employeurs) s'additionnent.
      const cle = a + '/' + mois, c = parMois.get(cle) || { a, mois: +mois, net: null, impot: null };
      c.net = somme([c.net, net]); c.impot = somme([c.impot, impot]);
      parMois.set(cle, c);
    }
  });
  if (!erreur && !parMois.size) erreur = 'Aucun montant à enregistrer.';
  if (erreur) { e.preventDefault(); $('#erreur').textContent = erreur; return true; }
  parMois.forEach(c => {
    if (c.net !== null) modifier(reperer(m.caseNet(c.a, c.mois, p)), c.net);
    if (c.impot === null) return;
    const ancien = m.impot(c.a, c.mois);
    if (ancien === null || f.mode.value === 'remplacer') modifier(reperer(m.caseImpot(c.a, c.mois)), c.impot);
    else if (f.mode.value === 'ajouter') modifier(reperer(m.caseImpot(c.a, c.mois)), somme([ancien, c.impot]));
  });
  // On retient les libellés choisis à la main pour les prochains bulletins.
  lus.forEach(b => ['net', 'impot'].forEach(quoi => {
    const x = b[quoi];
    if (x?.choisi && x.libelle.length > 3) appris()[quoi] = [x.libelle, ...appris()[quoi].filter(l => l !== x.libelle)].slice(0, 20);
  }));
  choix.pers = p; choix.annee = [...parMois.values()].pop().a;
  sauver(); afficher(); synchroniser();
  return true;
}

if (typeof module !== 'undefined') module.exports = { analyserBulletins };
