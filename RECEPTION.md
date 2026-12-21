# Test de réception — Lot 1

**Énoncé :** depuis le projet QG, Claude appelle `notifier` et l'iPhone reçoit la notification.

## Partie automatique (`npm test`)
`test/reception.test.ts` vérifie, sans réseau réel, que :
1. sans jeton secret, le connecteur est refusé (401) ;
2. avec le jeton, `tools/list` expose exactement `etat_serveur` et `notifier` ;
3. `notifier` envoie bien un message à ntfy sur le sujet lu dans `NTFY_TOPIC` ;
4. `etat_serveur` renvoie version, heure et la liste (vide) des sources.

## Partie manuelle (sur l'iPhone) — seule elle valide « terminé »
1. L'app **ntfy** est installée sur l'iPhone, abonnée au sujet secret (= valeur de `NTFY_TOPIC`).
2. Le connecteur personnalisé est ajouté dans Claude, et activé dans le projet « QG ».
3. Dans le projet QG, écrire : « Appelle l'outil notifier avec le titre "Test QG" et le texte "Réception OK". »
4. **Réussite** = la notification « Test QG / Réception OK » apparaît sur l'iPhone.
5. Contre-test : l'URL du connecteur avec un mauvais jeton doit être refusée.

## Lot 1 bis — passage à Telegram (v0.2.0)
**Énoncé :** depuis le projet QG, Claude appelle `notifier` et le message arrive dans Telegram sur l'iPhone.
- Automatique : `npm test` vérifie l'envoi au bon chat, l'échappement HTML, l'absence de fuite du jeton, le repli sur ntfy.
- Manuel : `etat_serveur` renvoie `0.2.0` (preuve que la nouvelle version tourne), puis `notifier("Test Telegram", "OK")` arrive dans Telegram.

# Test de réception — Lot 2 (Whoop)

**Énoncé :** depuis le projet QG, Claude appelle `whoop_resume` et obtient la récupération du jour (score, HRV, fréquence cardiaque au repos, sommeil, effort) ; `etat_serveur` montre `whoop` avec une dernière collecte réussie datée d'aujourd'hui.

## Partie automatique (`npm test`, sans réseau réel)
1. `/whoop/connexion` est refusé sans le jeton AUTH_TOKEN.
2. Le retour OAuth (`/whoop/retour`) refuse un `state` inconnu, et accepte le bon en enregistrant les jetons Whoop dans D1.
3. La collecte renouvelle le jeton d'accès (rotation : le nouveau refresh token remplace l'ancien), lit recovery / sleep / cycle en v2, enregistre en D1 et met à jour `collectes.whoop`.
4. En cas d'échec Whoop, `collectes.whoop` n'est pas avancé, et aucun jeton n'apparaît dans les réponses.
5. `whoop_resume(jours)` renvoie les jours enregistrés.

## Partie manuelle (iPhone) — seule elle valide « terminé »
1. Léonard ouvre le lien de connexion Whoop et autorise l'appli.
2. Dans le projet QG : « Appelle whoop_resume » → les chiffres correspondent à ceux de l'app Whoop ce matin.
3. « Appelle etat_serveur » → `whoop` a une dernière collecte réussie aujourd'hui.
4. Le lendemain, sans rien faire : la collecte automatique a tourné (date du jour dans `etat_serveur`).
