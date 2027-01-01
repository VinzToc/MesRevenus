// À chaque publication : changer VERSION, ajouter une entrée en tête de CHANGES,
// puis changer le nom du cache dans sw.js.
const VERSION = '3.2.0';
const CHANGES = [
  ['3.2.0', '01/01/2027', ['Revenus : import de bulletins de salaire en PDF (net perçu et impôt prélevé), à vérifier avant enregistrement.']],
  ['3.1.1', '01/01/2027', ['Import du relevé : le tableau des premières années est maintenant lu en entier.']],
  ['3.1.0', '01/01/2027', ['Retraite : relevé de carrière par personne (périodes, trimestres, points).', 'Import du PDF d’Info Retraite, lu sur l’appareil.', 'Le script du classeur est à mettre à jour.']],
  ['3.0.0', '01/01/2027', ['Ajout d’une personne au foyer, reprise dans les synthèses.', 'La saisie ne concerne que la personne sélectionnée.', 'Les revenus imposables ne sont plus suivis.', 'Salaire mensuel et annuel moyens dans Revenus.', 'Le script du classeur est à mettre à jour.']],
  ['2.0.1', '31/12/2026', ['Correction : les montants des onglets Revenus, Impôts et Carrière s’affichent de nouveau. Script du classeur à mettre à jour pour enregistrer les saisies.']],
  ['2.0.0', '31/12/2026', ['Classeur réorganisé : une ligne par mois (onglet « Mensuel ») et un onglet « Régularisations ». L’ancien tableau est gardé en archive.', 'Ajout de l’année de votre choix.', 'Le script du classeur est à mettre à jour.']],
  ['1.4.0', '31/12/2026', ['Numéro de version affiché en bas de l’application et notes de mise à jour.']],
  ['1.3.1', '31/12/2026', ['Un 0 saisi compte comme un montant, pour un mois comme pour une année.']],
  ['1.3.0', '31/12/2026', ['Saisie en francs jusqu’en 2001, convertie en euros.']],
  ['1.2.0', '31/12/2026', ['Ajout d’années antérieures et report du total annuel (script du classeur à mettre à jour).']],
  ['1.1.0', '31/12/2026', ['Onglets Revenus et Impôts séparés, une couleur par onglet, retrait des échelons.']],
  ['1.0.1', '30/12/2026', ['Nouvelle icône.']],
  ['1.0.0', '29/12/2026', ['Première version.']]
];
