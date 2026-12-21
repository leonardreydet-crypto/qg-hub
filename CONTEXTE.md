# QG Hub — contexte (fin du lot 1)

Propriétaire : Léonard, étudiant, non développeur, teste sur iPhone. Réponses en français, courtes, étape par étape.

## Ce qui existe
- Worker Cloudflare (offre gratuite) en TypeScript, une seule base D1 (qg-hub-db), serveur MCP distant en HTTP.
- Adresse : https://qg-hub.leonardreydet.workers.dev/mcp/<AUTH_TOKEN>
  Le jeton est dans l'adresse (le connecteur Claude n'accepte pas d'en-tête sur mesure). « Authorization: Bearer » est aussi accepté. Sans le bon jeton : 401.
- Connecteur personnalisé « QG Hub », activé dans le projet QG de Claude.
- Outils MCP :
  - etat_serveur() : version, heure, dernière collecte réussie par source (vide pour l'instant).
  - notifier(titre, texte) : message Telegram (secrets TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID). Si l'un manque : repli sur ntfy (NTFY_TOPIC).
    Pourquoi : ntfy.sh gratuit a renvoyé 522 puis 429 depuis Cloudflare (limite par adresse IP partagée).
- Test de réception réussi sur l'iPhone ; etat_serveur vérifié en réel.

## Dépôt et déploiement
- Dépôt GitHub privé : leonardreydet-crypto/qg-hub.
- Déploiement par Cloudflare Workers Builds depuis GitHub (jamais en ligne de commande).
- Branche de production : main (réglée dans Cloudflare > Settings > Builds). La branche claude/stoic-maxwell-v2q2v6 contient le même code.
- Fichiers : src/index.ts (serveur), test/reception.test.ts (npm test), wrangler.jsonc (config), RECEPTION.md (test de réception).
- La table D1 « collectes » (source, derniere_reussite) est créée au premier appel de etat_serveur.

## Règles non négociables
- Aucun secret dans le code, le dépôt ou le chat. AUTH_TOKEN, NTFY_TOPIC, TELEGRAM_BOT_TOKEN et TELEGRAM_CHAT_ID sont créés par Léonard dans le tableau de bord Cloudflare.
- Un seul Worker, une seule base D1. Pas d'API Claude payante. Aucune donnée de cours.
- Test de réception écrit avant le code.
- Si une étape échoue deux fois de suite, s'arrêter et expliquer.
- « Terminé » seulement après un test réussi sur l'iPhone ; dire ce qui n'a pas pu être vérifié.

## Attend l'accord de Léonard
- Sources Whoop, Coinbase, IBKR (lot 2).
