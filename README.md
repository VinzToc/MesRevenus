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

## Organisation du classeur
- **Mensuel** : une ligne par mois (année, mois, « Net <prénom> » par personne, impôt).
- **Régularisations** : une ligne par année.
- **Evolution salaires** et **Retraite** : inchangés. Les totaux calculés viennent de « Mensuel » ; un total saisi à la main reste jusqu'à **Reporter**.
- À la bascule, l'ancien tableau est renommé « Archive … » et n'est plus modifié.
- La saisie ne modifie jamais une formule. Retraite propose aussi un **relevé de carrière** : import du PDF d’Info Retraite (lu sur l’appareil, avec pdf.js dans `vendor/`) ou saisie à la main, enregistré dans les onglets « Relevé … ».

**Importer des bulletins** (onglet Revenus) : lecture sur l’appareil de bulletins PDF par leurs libellés, sans modèle préétabli ; les valeurs sont validées avant enregistrement, les scans ne sont pas lus.

**Ajouter une année** crée les douze lignes de l'année choisie, **Ajouter une personne** une colonne par onglet concerné (cinq personnes au plus ; la simulation de retraite reste limitée aux deux premières).
- Pour les années jusqu'à 2001, la saisie peut se faire en francs (1 € = 6,55957 F).

Après une modification du script : le recoller, puis **Déployer > Gérer les déploiements > Modifier > Nouvelle version** (l'adresse et la clé ne changent pas).

Après une modification de l'application : mettre à jour `version.js` (numéro et notes) et le nom du cache dans `sw.js`.
