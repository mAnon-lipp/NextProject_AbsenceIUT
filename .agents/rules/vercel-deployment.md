---
trigger: model_decision
description: "À appliquer lorsqu'un changement touche aux déploiements, à la configuration serveur, aux variables d'environnement ou à Supabase PostgreSQL sur Vercel."
---

# Déploiement Vercel et variables serveur

- Le dépôt utilise les déploiements Git automatiques de Vercel : un push peut créer un déploiement Preview, et un push sur la branche de production peut déployer en production. Ne jamais pousser, fusionner ou déclencher un déploiement sans demande explicite.
- Configurer les variables exigées par le client Supabase réellement utilisé, `AUTH_SECRET` et l'URL du flux ICS dans chaque environnement Vercel nécessaire (Preview et/ou Production). Ne pas supposer que `DATABASE_URL`, `SUPABASE_URL`, une clé publishable et une clé `service_role` ont la même fonction. Ne jamais committer de valeur secrète ; les changements de variables nécessitent un nouveau déploiement.
- Vérifier les variables réellement lues par l'application pendant le build et au runtime. Le pool PostgreSQL serveur de `app/lib/db.ts` exige `DATABASE_URL` ; garder cette variable exclusivement côté serveur et utiliser le mode de connexion Supabase adapté à Vercel.
- Pour une connexion PostgreSQL directe depuis des fonctions serverless, utiliser le pooler Supabase adapté (généralement transaction mode) et vérifier les contraintes du driver, notamment les prepared statements, ainsi que les limites de connexions ; ne pas créer un pool par requête.
- Si la Supabase Data API est utilisée, appliquer les politiques RLS et les privilèges minimaux sur les tables exposées. Ne pas exposer une clé secrète/service-role, qui contourne RLS.
- L'ICS reste un accès serveur sans cache persistant (`cache: 'no-store'`) pour chaque demande de page. Garder l'URL et ses identifiants hors du bundle client et des journaux.
- Avant de parler de mise en production, exécuter les vérifications locales disponibles et préciser ce qui n'a pas été vérifié. Distinguer les déploiements Preview de Production.
