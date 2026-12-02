---
trigger: glob
globs: "app/lib/**/*.ts, auth.ts, auth.config.ts, proxy.ts"
description: "Sécurité de Supabase PostgreSQL, RLS, Auth.js, Server Actions, validations et données sensibles."
---

# Données et sécurité serveur

- La base est Supabase PostgreSQL, accédée directement côté serveur avec `pg` et le pool partagé de `app/lib/db.ts`. Vérifier l'intégration et le schéma réellement installés avant de modifier les accès.
- Garder les clients serveur privilégiés, les clés secrètes et les contrôles d'accès exclusivement côté serveur. Ne jamais importer un client privilégié dans un composant client.
- Réutiliser le client serveur et les conventions de données établis dans le projet. Si l'accès choisi est la Supabase Data API, utiliser le client serveur officiel déjà configuré ; si l'accès direct PostgreSQL est retenu, utiliser le driver et le pooler documentés pour Vercel. Ne pas ajouter un second client ou pool sans nécessité démontrée.
- Valider les entrées non fiables avec Zod avant toute lecture ou écriture. Pour du SQL PostgreSQL brut, employer des paramètres positionnels du driver (`$1`, `$2`, etc.) ; ne jamais concaténer de valeurs utilisateur.
- Vérifier l'authentification et l'autorisation dans chaque Server Action ; la protection par `proxy.ts` ne remplace pas ces vérifications.
- Vérifier le schéma, les relations, les types, les contraintes et les politiques RLS du projet Supabase réel avant de changer une requête. Ne pas inventer de colonnes, tables, statuts ou politiques.
- Ne pas remplacer Auth.js par Supabase Auth ni supposer que l'identité Auth.js est automatiquement transmise à PostgreSQL/RLS ; vérifier explicitement les frontières d'autorisation.
- Toute table accessible via la Supabase Data API doit avoir les privilèges minimaux et des politiques RLS adaptées. Les clés `service_role`/`secret` contournent RLS et restent strictement côté serveur.
- Si une URL de flux ICS contient un jeton ou un identifiant privé, la stocker uniquement dans une variable d'environnement serveur ; ne pas la préfixer par `NEXT_PUBLIC_`, l'inclure dans les props ou la journaliser.
- Ne jamais journaliser de mot de passe, jeton, secret ou donnée personnelle inutile. Propager les erreurs de manière explicite sans exposer de détails internes à l'utilisateur.
