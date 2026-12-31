# Mes Revenus

- Application en ligne (GitHub Pages) : https://vinztoc.github.io/MesRevenus/
- Mise en ligne : Settings > Pages > *Deploy from a branch*, branche `main`, dossier `/ (root)`.

Application web installable (PWA) : revenus du mois, impôts, revenus sur la carrière, simulation de retraite.

## Vos données
Le dépôt ne contient aucune donnée personnelle. Elles viennent de votre classeur Google Sheets, et une copie reste dans le navigateur pour la consultation hors connexion. Les saisies faites hors connexion partent au retour du réseau.

## Relier le classeur
1. Faire une copie de sauvegarde du classeur.
2. Ouvrir le classeur, puis **Extensions > Apps Script**.
3. Remplacer le contenu de `Code.gs` par celui de [`apps-script/Code.gs`](apps-script/Code.gs), puis enregistrer.
4. Choisir la fonction **installer** et cliquer sur **Exécuter**. Autoriser le script, puis copier la clé affichée dans le journal.
5. **Déployer > Nouveau déploiement > Application Web** : exécuter en tant que *Moi*, accès *Tout le monde*. Copier l'adresse qui finit par `/exec`.
6. Dans l'application : ⚙, saisir l'adresse et la clé.

Ne publiez ni la clé ni l'adresse : ensemble, elles permettent de lire et de modifier les données.
Si le classeur est au format Excel (.xlsx) sur Drive, l'enregistrer d'abord au format Google Sheets.

## Ce que l'application suppose du classeur
- Les quatre onglets gardent leur disposition (noms contenant « Salaires … impôts », « Evolution salaires », « indices » (lu par le script, non affiché), « Retraite »).
- Une nouvelle année se prépare dans le classeur (bloc de 5 colonnes et son écart), l'application la détecte.
- La saisie ne modifie jamais une formule.
- **Ajouter l'année** (Revenus ou Impôts) insère dans le classeur le bloc de l'année précédant la première. Les totaux annuels saisis à la main restent jusqu'à **Reporter**, proposé quand les douze mois sont saisis.
- Pour les années jusqu'à 2001, la saisie peut se faire en francs : l'application convertit (1 € = 6,55957 F) et le classeur reste en euros.

Après une modification du script : le recoller, puis **Déployer > Gérer les déploiements > Modifier > Nouvelle version** (l'adresse et la clé ne changent pas).

Après une modification de l'application : mettre à jour `version.js` (numéro et notes) et le nom du cache dans `sw.js`.
