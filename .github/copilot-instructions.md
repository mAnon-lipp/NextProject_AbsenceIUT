# Instructions Copilot — AbsenceIUT

Consulter `AGENTS.md` avant toute modification : il est la source de vérité pour l'architecture et les commandes du projet.

- Projet Next.js App Router (Next.js 16.4.6 dans le lockfile), TypeScript, Auth.js et Supabase PostgreSQL comme cible.
- L'application accède à Supabase PostgreSQL avec le driver serveur `pg` et `DATABASE_URL` ; les requêtes SQL utilisent les paramètres `$1`, `$2`, etc. Vérifier le schéma Supabase avant de modifier les accès. La migration `supabase/migrations/20261202173500_absence_without_course.sql` doit être exécutée pour supprimer la dépendance de la table `absence` à `cours_id`.
- Utiliser exclusivement des Server Components : pas de `"use client"` ni de logique client.
- Ne créer aucune API locale, Route Handler ou `app/api/`. Lire depuis Supabase/PostgreSQL directement côté serveur ; pour les mutations utiliser les Server Actions et les formulaires HTML existants.
- Les données lues depuis un flux ICS externe doivent être récupérées à chaque accès à la page : `fetch` serveur avec `cache: 'no-store'`, sans cache persistant ni revalidation différée. Désactiver le préchargement des liens concernés avec `prefetch={false}` si nécessaire pour garantir une nouvelle requête à la navigation.
- Garder l'URL ICS dans une variable d'environnement serveur, jamais dans `NEXT_PUBLIC_*`, dans le code ou dans les logs ; ne pas exposer l'URL ni les identifiants du flux au navigateur.
- Hébergement Vercel avec déploiements Git automatiques : ne jamais pousser sans demande explicite. Configurer dans Vercel les variables exigées par l'intégration Supabase choisie, `AUTH_SECRET` et l'URL ICS ; les changements de variables ne s'appliquent qu'aux nouveaux déploiements.
- Tenir compte des politiques RLS et ne jamais exposer de clé Supabase secrète/service-role. Pour un accès PostgreSQL direct depuis Vercel, vérifier les limites Supabase et utiliser le mode pooler approprié.
- Valider les entrées avec Zod et vérifier authentification et autorisation dans chaque action. Ne pas supposer que l'identité Auth.js alimente les politiques RLS.
- Avant tout changement Next.js, lire le guide pertinent dans `node_modules/next/dist/docs/`.
- Vérifier avec `pnpm exec tsc --noEmit` et/ou `pnpm build`. Il n'existe pas actuellement de scripts `lint` ou `test`.
