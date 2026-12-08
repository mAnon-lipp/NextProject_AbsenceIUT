# AbsenceIUT

Application de saisie des absences et retards des étudiants.

## Pages

- `/login` : demande d'un lien de connexion enseignant par e-mail.
- `/login/verify` : confirmation du lien à usage unique.
- `/connexion-etudiant` : connexion provisoire de l'étudiant avec son adresse `@etu.unilim.fr`.
- `/predeclaration` : affichage des cours du lendemain après 18 h pour l'étudiant connecté.
- `/saisie-absences` : cours en cours du professeur connecté et saisie des absences.
- `/` redirige vers `/login`.

Le lien enseignant expire après 15 minutes, ne peut être consommé qu'une fois et son envoi est limité à trois liens par professeur sur 15 minutes. Auth.js crée ensuite une session JWT valable sept jours. La table `session` du dump n'est pas utilisée par cette session.

La connexion étudiante est provisoire et ne vérifie pas le contrôle de la boîte mail : l'adresse doit correspondre à celle construite depuis `eleve.nom_prenom`, mais une personne connaissant cette adresse peut revendiquer l'identité.

## Données et configuration

L'application accède à Supabase PostgreSQL côté serveur avec `pg`, via `DATABASE_URL` et le pool partagé de `app/lib/db.ts`. Les cours ne sont pas stockés : les flux ICS sont relus sans cache à chaque recherche.

Appliquer `supabase/migrations/20261203111500_create_auth_magic_link.sql` sur Supabase avant d'activer la connexion par lien. Vérifier que le type de `prof.id` correspond à `prof_id` dans la migration.

Configurer les variables suivantes dans les environnements serveur locaux et Vercel :

- `DATABASE_URL`, `AUTH_SECRET` et `ICS_MMI1_URL`, `ICS_MMI2_URL`, `ICS_MMI3_URL`.
- `APP_BASE_URL` : URL de l'application, en HTTPS en production.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` et `EMAIL_FROM`.
- `SMTP_USER` et `SMTP_PASSWORD` si le serveur SMTP exige une authentification.

Ne pas exposer ces valeurs au navigateur ni les committer.
