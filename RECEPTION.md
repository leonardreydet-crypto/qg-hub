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
