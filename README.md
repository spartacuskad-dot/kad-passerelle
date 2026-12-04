# Kad Passerelle — version Vercel

Passerelle entre **Telegram, le PC et le smartphone** : messages,
fichiers, photos, notes, liens et presse-papiers, avec le bot
**@kad777bot** et le canal privé **MesconfigsKad**.

C'est la version **indépendante** de Kad Passerelle (Projet B) :
elle s'ouvre dans n'importe quel navigateur, sans Muse, à une
adresse comme `https://kad-passerelle-xxxx.vercel.app/`.

> ⚠️ **Le token du bot ne doit jamais être écrit dans le code, ni
> dans un message, ni dans un fichier partagé.** Il va uniquement
> dans les variables d'environnement Vercel (étape 4 ci-dessous).

## Ce qui est dans l'appli

- **Transit PC ↔ téléphone via Telegram** : messages, fichiers,
  photos, notes, liens, presse-papiers. Chaque élément montre sa
  date et son appareil d'origine (PC / Téléphone / Telegram).
  « Actualiser Telegram » lit les nouveaux messages du bot et du
  canal (décodage UTF-8 explicite : emojis et arabe conservés ;
  photos, stickers, GIF, vidéos, vocaux et audios importés).
- **Tableau de bord** : résumé, compteurs par espace, raccourcis,
  derniers éléments, épinglés, rappels.
- **Espaces** : Tout, Messages, Fichiers, Photos, Notes, Liens,
  Presse-papiers, Favoris, Sites favoris, Archives, Corbeille
  (30 jours, restaurer), espaces personnalisés. Barre latérale
  gauche vraie : titre à gauche, compteur à droite, chiffres
  alignés de haut en bas. Bouton « Tout » en haut, entre
  « Actualiser Telegram » et « Actualiser la page ».
- **Envoi rapide** dans chaque espace, grande zone d'écriture,
  barre d'actions en bas : Vérifier, Tester, Copier, Effacer,
  Envoyer. Sous-onglets horizontaux par espace avec « ＋ » pour
  ajouter un nouvel onglet — plusieurs onglets « Nouveau »
  possibles, chacun avec son propre brouillon.
- **Code QR** sur chaque élément (message, lien, note, fichier,
  photo) et sur chaque site favori, avec téléchargement du QR.
- **Recherche** globale et par espace, tri (récents, anciens, nom),
  favoris, épinglés, dupliquer, export .txt / .json, copier un
  espace entier.
- **Statistiques** (par type, par appareil, par jour sur 7 jours),
  **Historique** des supprimés, **rappels** (le bot prévient dans
  MesconfigsKad à l'heure choisie), envoi à un contact via le bot
  (le contact doit avoir démarré @kad777bot), envoi par e-mail
  (mailto — le fichier lui-même ne peut pas être joint
  automatiquement, il faut le joindre dans l'e-mail).
- **Sites favoris** : ajout manuel et import des favoris Firefox
  (fichier .html exporté du navigateur, sans doublons).
- **Bloc-notes privé** avec onglets, grandes zones d'écriture et
  sous-notes, protégé par le code d'accès.
- **Espaces protégés par code** : Notes privées, Documents,
  Configurations, Applications APK, Fichier favoris.
- **Code d'accès 4–8 chiffres** (hash côté serveur, jamais en
  clair), case « Ne plus demander » sur l'écran du code et dans
  les Réglages, écrans protégés avec boutons Annuler / Quitter.
- **Confirmation avant chaque suppression**, partout, avec le nom
  de ce qui va être supprimé.
- **Sauvegarde et restauration des réglages** (jamais le token),
  bouton **« Purger le cache »** tout en bas des Réglages, avec
  confirmation, version sûre (cache temporaire seulement).
- **Titre de chaque page centré entre deux traits**, boutons
  discrets, petits, couleurs douces, ordre Espaces → Sauvegarde →
  Pages.
- **Thème** clair / sombre / automatique, **4 langues** : français,
  anglais, allemand, arabe (RTL).
- **Brouillons hors-ligne** : si l'envoi échoue vraiment, l'élément
  est gardé en brouillon et renvoyé automatiquement (toutes les
  30 secondes, au retour du réseau, à l'ouverture).

## Déploiement pas à pas sur Vercel

### Étape 1 — Préparer le code

1. Mets ce dossier dans un dépôt Git (GitHub, GitLab ou Bitbucket),
   par exemple sous le nom `kad-passerelle`.
2. Ne mets **jamais** de fichier `.env` ou `.env.local` dans le dépôt.
   Seul `.env.example` (sans valeur réelle) est fourni.

### Étape 2 — Créer un compte Vercel

1. Va sur <https://vercel.com/> et crée un compte (tu peux te
   connecter avec ton compte GitHub).
2. Clique sur **Add New… → Project**.
3. Choisis le dépôt `kad-passerelle` et clique sur **Import**.
4. Vercel détecte **Next.js** tout seul. Laisse les réglages par
   défaut et clique sur **Deploy** pour un premier test.
5. Tu obtiens une adresse comme
   `https://kad-passerelle-xxxx.vercel.app/`. Tu pourras la renommer
   ensuite dans **Settings → Domains**.

### Étape 3 — Ajouter la base de données (recommandé)

Sans base, l'appli marche quand même, mais les éléments, les
rappels et l'historique ne sont gardés que dans le navigateur,
sur un seul appareil.

1. Dans ton projet Vercel : **Storage → Create Database → Postgres → Create**.
2. Vercel ajoute tout seul les variables `POSTGRES_URL`, etc.
3. Redéploie le projet (**Deployments → … → Redeploy**).
4. Les tables sont créées automatiquement au premier usage
   (le fichier `schema.sql` contient le même schéma, au cas où).

### Étape 4 — Mettre le token du bot (très important)

1. Récupère le token de **@kad777bot** dans Telegram : **@BotFather →
   /mybots → @kad777bot → API Token**. Ne le colle **jamais** dans
   une discussion, ni dans le code.
2. Dans ton projet Vercel : **Settings → Environment Variables**.
3. Ajoute :
   - `TELEGRAM_BOT_TOKEN` = le token copié depuis BotFather
   - `TELEGRAM_CHAT_ID` = `-1005771383158` (MesconfigsKad)
   - `TELEGRAM_CHANNEL_NAME` = `MesconfigsKad`
   - `CRON_SECRET` = une longue phrase au hasard (pour protéger
     les rappels automatiques et la lecture du canal)
4. Redéploie le projet pour que les variables soient prises en compte.

### Étape 5 — Tester

1. Ouvre ton adresse `https://kad-passerelle-xxxx.vercel.app/`.
2. Dans **Réglages → Telegram → Tester la connexion** : tu dois
   voir « Connexion OK ».
3. Écris « test passerelle Vercel » dans **Tout → Envoi rapide**,
   touche **Envoyer**, et vérifie que le message arrive dans
   **MesconfigsKad** sur ton téléphone.
4. Envoie un message depuis ton téléphone à **@kad777bot**, puis
   touche **« Actualiser Telegram »** : le message doit apparaître
   dans **Messages**.
5. Teste un emoji 😀 et un message en arabe : ils doivent passer
   dans les deux sens.
6. Teste le code QR sur une carte, et l'import des favoris Firefox
   dans **Sites favoris**.

### Étape 6 — Tester en local (facultatif)

```bash
npm install
cp .env.example .env.local
# Mets tes vraies valeurs dans .env.local (jamais dans Git)
npm run dev
# Ouvre http://localhost:3000
```

## Limites honnêtes

- Telegram ne donne au bot que les **nouveaux** messages
  (environ 24 h), jamais l'ancien historique.
- Les rappels automatiques et la lecture du canal toutes les
  6 heures ont besoin de la base de données (étape 3) et du
  token (étape 4).
- **Les données actuelles de l'appli dans Muse ne sont pas
  transférées automatiquement.** Pour les retrouver ici, exporte
  tes éléments depuis l'appli Muse (Statistiques → Exporter,
  .json), puis recrée-les ici ; ou garde les deux applis en
  parallèle le temps de la transition.
- Un envoi à un **contact** par le bot exige que ce contact ait
  d'abord démarré @kad777bot (contrainte Telegram).
- Les envois Telegram réels et la lecture du canal ne sont pas
  testés sans déploiement : ils demandent le vrai token et le
  vrai canal (étape 4, étape 5).
- Les fichiers de plus de 2 Mo ne sont pas stockés en base : seul
  leur nom est gardé (ils restent envoyables par Telegram depuis
  l'appareil d'origine).

## Fichiers importants

| Fichier | Rôle |
|---|---|
| `app/page.tsx` | Toute l'interface (tableau de bord, espaces, onglets, QR, bloc-notes, sites favoris, stats, historique, réglages) |
| `lib/i18n.ts` | Traductions FR / EN / DE / AR |
| `lib/telegram.ts` | Appels API Telegram, côté serveur uniquement (UTF-8 explicite) |
| `lib/db.ts` | Base Vercel Postgres (optionnelle) |
| `app/api/telegram/...` | Relais Telegram : test de connexion, envoi |
| `app/api/canal` | Lecture des nouveaux messages Telegram (getUpdates) |
| `app/api/sources/test` | Test d'une source du Canal |
| `app/api/items` | Éléments, espaces, sites, notes (CRUD, base Postgres) |
| `app/api/pin` | Code d'accès (hash serveur) et « Ne plus demander » |
| `app/api/cron/reminders` | Rappels Telegram (tous les jours à 09:24) |
| `app/api/cron/sync` | Lecture du canal (toutes les 6 heures) |
| `vercel.json` | Réglage Vercel + crons |
| `schema.sql` | Schéma de la base |
| `.env.example` | Modèle des variables, **sans valeur réelle** |
