# APK Cloud Builder — Guide utilisateur

## Avant de commencer

APK Cloud Builder téléverse votre projet sur GitHub et exécute ses scripts de build sur les serveurs GitHub. Utilisez un dépôt privé et ne téléversez que du code approuvé.

## Connecter GitHub

Choisissez **Connecter GitHub**. Collez un jeton d'accès personnel GitHub avec les permissions dépôt et workflow, ou utilisez le flux appareil avec un ID client OAuth. Vous pouvez vous déconnecter à tout moment pour supprimer le jeton stocké.

## Compiler un APK

1. Déposez un fichier ZIP ou un dossier de projet dans la zone d'import, ou utilisez **Choisir un ZIP** / **Choisir un dossier**.
2. Vérifiez le type de projet détecté et modifiez-le si nécessaire.
3. Choisissez **Créer un dépôt privé** ou sélectionnez un dépôt existant.
4. Choisissez Debug ou Release et vérifiez le nom, l'identifiant du package et la version.
5. Laissez **Exclure les fichiers pouvant contenir des secrets** activé sauf nécessité.
6. Acceptez l'avis de sécurité et sélectionnez **Lancer le build cloud**.
7. Attendez la fin de l'exécution. Vous pouvez annuler le build ou consulter les logs en direct.
8. Sélectionnez **Télécharger l’APK**, puis choisissez un dossier sur votre ordinateur.

En cas d'échec, lisez les diagnostics en langage simple. Utilisez **Corriger automatiquement et réessayer** lorsqu'une correction sûre est proposée.

## Dépannage

- Si l'authentification GitHub échoue, vérifiez les permissions et l'expiration du jeton.
- Si aucun APK n'est produit, ouvrez l'exécution Actions et consultez les logs.
- Si ADB est indisponible, installez Android Platform Tools et ajoutez `adb` à votre `PATH`.
- Les fichiers de plus de 100 Mo sont ignorés ; divisez-les ou supprimez-les avant le téléversement.

## Short English guide

See `USER_GUIDE_EN.md`.
