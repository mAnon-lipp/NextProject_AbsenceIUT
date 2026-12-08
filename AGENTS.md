<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->


UTILISER UNIQUEMENT DES COMPOSANTS SERVER PAS DAPI LOCALE

# AbsenceIUT — consignes du projet

Application de gestion des absences construite avec Next.js App Router, React, TypeScript, Tailwind CSS, Auth.js et Supabase PostgreSQL. La version Next.js résolue dans `pnpm-lock.yaml` est 16.5.0.

La base de données est Supabase PostgreSQL, accédée côté serveur avec `pg` et le pool partagé défini dans `app/lib/db.ts`, configuré par `DATABASE_URL`. Les requêtes métier utilisent les paramètres PostgreSQL positionnels (`$1`, `$2`, etc.). Vérifier le code et le schéma Supabase réellement disponibles avant toute modification ; ne pas inventer de tables ou de colonnes.

## Architecture

- `app/login/page.tsx` contient la connexion temporaire par e-mail ; `app/saisie-absences/page.tsx` prend l'identité depuis la session et affiche le cours actuel et ses élèves. `/` redirige vers `/login`.
- `app/lib/attendance-data.ts` lit les classes et élèves ; `app/lib/schedule.ts` lit les flux ICS ; `app/lib/db.ts` expose le pool PostgreSQL serveur partagé.
- `app/lib/actions.ts` contient les mutations sous forme de Server Actions.
- `auth.ts` configure Auth.js et l'authentification des enseignants ; `proxy.ts` protège les routes.
- Certaines données de calendrier proviennent d'un flux ICS externe ; elles doivent être récupérées à nouveau à chaque accès à la page qui les affiche.
- Le domaine métier est celui des absences, étudiants, groupes, cours et enseignants. Ne pas réintroduire les écrans de démonstration du starter (dashboard, invoices, customers) sans besoin métier explicite.

## Contraintes non négociables

- Utiliser exclusivement des Server Components. Ne pas ajouter `"use client"`, de composant client, de hook React côté client, ni de dépendance à `window`, `document` ou au stockage du navigateur.
- Ne créer aucune API locale : pas de `app/api/`, de Route Handler `route.ts`, d'endpoint REST interne ni d'appel HTTP vers l'application elle-même. Lire les données directement depuis leur source dans les Server Components.
- Pour les données ICS, appeler la source externe depuis le serveur à chaque requête de page avec `fetch(..., { cache: 'no-store' })`. Ne pas utiliser de cache persistant, de durée de revalidation ou de génération statique pour ces données. Si une navigation par lien risque de réutiliser un résultat préchargé, désactiver son préchargement avec `prefetch={false}` après vérification de la documentation Next.js installée.
- Pour les écritures, utiliser une Server Action existante ou en ajouter une dans `app/lib/actions.ts`, appelée par un formulaire HTML via `action`. Ne pas remplacer cette architecture par une API locale.
- Toute Server Action vérifie l'authentification et l'autorisation, valide les entrées avec Zod et utilise l'accès Supabase/PostgreSQL établi dans le projet sans concaténer de valeurs utilisateur dans une requête. Ne jamais faire confiance aux valeurs du formulaire ou à un identifiant fourni par le client.
- Garder l'accès à la base, les secrets et la logique d'authentification côté serveur. Ne jamais ajouter de secret dans le dépôt ou dans un fichier de configuration d'agent versionné.
- Traiter l'URL ICS comme une donnée potentiellement secrète : la lire depuis une variable d'environnement serveur, jamais depuis `NEXT_PUBLIC_*`, ne pas la transmettre aux composants client et ne pas la journaliser. En cas d'échec du flux, ne pas masquer l'erreur en servant silencieusement une ancienne copie.
- Respecter le schéma Supabase PostgreSQL réellement déployé ; ne pas inventer de table, colonne, relation ou politique RLS. Vérifier le schéma et les conventions d'accès existants avant de modifier les données.
- Ne pas remplacer Auth.js par Supabase Auth ni supposer que l'identité Auth.js est automatiquement disponible dans les politiques RLS. Vérifier explicitement l'intégration d'authentification et d'autorisation retenue.
- Activer et vérifier les politiques RLS et les privilèges minimaux pour toute table exposée par la Supabase Data API. Les clés `service_role`/`secret` contournant RLS restent exclusivement côté serveur et ne sont utilisées que si l'architecture existante l'exige.
- Préserver les erreurs utiles, les types stricts et le périmètre demandé. Ne pas masquer les erreurs par des valeurs de repli silencieuses.

## Documentation Next.js

Avant d'utiliser ou modifier une API Next.js, consulter la documentation installée correspondant au projet sous `node_modules/next/dist/docs/`. La documentation en ligne ou les connaissances du modèle ne remplacent pas cette version locale. Context7 peut compléter cette vérification pour les bibliothèques et leur version exacte.

## Documentation Supabase

- Utiliser la documentation officielle Supabase correspondant au mode d'accès réellement choisi : [Next.js](https://supabase.com/docs/guides/getting-started/quickstarts/nextjs), [sécurisation des données et RLS](https://supabase.com/docs/guides/database/secure-data), [connexions PostgreSQL et poolers](https://supabase.com/docs/guides/database/connecting-to-postgres).
- L'accès actuel utilise une connexion PostgreSQL directe avec `pg`, pas la Supabase Data API ni `@supabase/ssr`. Le schéma n'est pas versionné intégralement ; vérifier le schéma Supabase réel avant de modifier les requêtes ou les contraintes.

## Hébergement et déploiement Vercel

- Le projet est hébergé sur Vercel avec les déploiements Git automatiques : chaque push peut lancer un déploiement Preview ; un push sur la branche de production peut mettre le site en production. Ne jamais pousser ni déclencher un déploiement sans demande explicite.
- Configurer les variables Supabase réellement requises par le client serveur choisi, `AUTH_SECRET` et l'URL privée du flux ICS dans Vercel pour les environnements concernés. Ne pas supposer que `DATABASE_URL`, `SUPABASE_URL`, la clé publishable/anon ou la clé `service_role` sont interchangeables ; vérifier le code d'intégration et garder toute clé secrète côté serveur.
- Garder les secrets dans Vercel et dans un `.env.local` non versionné pour le développement local ; ne pas les écrire dans le code, `vercel.json`, les logs ou la configuration des agents.
- Pour un accès PostgreSQL direct depuis les fonctions serverless Vercel, choisir le mode de connexion Supabase adapté, généralement le pooler en mode transaction ; ne pas créer un pool par requête. Vérifier les limites de connexions et les contraintes du driver (notamment les connexions préparées) dans la documentation Supabase avant de choisir le pooler.
- Avant tout changement destiné au déploiement, exécuter les vérifications disponibles et distinguer clairement un déploiement Preview d'une mise en production. Ne jamais affirmer qu'un push est sans effet opérationnel.

## Commandes

- Installer : `pnpm install`
- Développement : `pnpm dev`
- Vérifier TypeScript : `pnpm exec tsc --noEmit`
- Build de production : `pnpm build`
- Démarrer le build : `pnpm start`

Le projet ne définit actuellement pas de scripts dédiés `lint` ou `test`. Ne pas annoncer leur exécution ; lancer au minimum le contrôle TypeScript et, si l'environnement le permet, le build pertinent pour le changement.

Ne pas créer de commit ni pousser de branche sans demande explicite : un push peut créer un déploiement Vercel, et celui de la branche configurée comme production peut rendre les changements publics.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
