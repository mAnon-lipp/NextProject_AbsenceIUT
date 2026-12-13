# AbsenceIUT

Application de saisie des absences et retards des étudiants.

## Pages

- `/login` : demande d'un lien de connexion du personnel par e-mail.
- `/login/verify` : confirmation du lien à usage unique.
- `/connexion-etudiant` : connexion provisoire de l'étudiant avec son adresse `@etu.unilim.fr`.
- `/predeclaration` : affichage des cours du lendemain après 18 h pour l'étudiant connecté.
- `/saisie-absences` : cours en cours du professeur connecté et saisie des absences.
- `/admin` : liste et gestion des absences, réservée aux comptes dont le rôle est `admin`.
- `/admin/notifications` : réglage de l’intervalle des rappels automatiques de justification.
- `/admin/absences/new` : ajout admin à partir des flux ICS; la date charge les créneaux, puis le créneau limite les élèves à son groupe. Aucune saisie manuelle n'est proposée.
- `/` redirige vers l'espace correspondant au rôle de la session, ou vers `/login`.

Le lien du personnel expire après 15 minutes, ne peut être consommé qu'une fois et son envoi est limité à trois liens par compte sur 15 minutes. Le rôle `teacher` ou `admin` est lu dans `prof` lors de la consommation du lien. Auth.js crée ensuite une session JWT valable sept jours. La table `session` du dump n'est pas utilisée par cette session.

Les comptes administrateur ne peuvent pas être créés depuis l'application. Après application de la migration de rôle, leur ajout ou leur promotion doit être effectué par un opérateur autorisé directement dans la base, après vérification de l'adresse institutionnelle et du compte ciblé. Pour un nouvel administrateur, vérifier d'abord que `prof.id` est généré par la base, puis insérer une ligne avec le rôle `admin` :

```sql
INSERT INTO public.prof (nom_prenom, email, role)
VALUES ('Nom Administrateur', 'admin@example.org', 'admin')
RETURNING id, email, role;
```

Pour promouvoir un compte existant, utiliser son adresse vérifiée et contrôler la ligne retournée :

```sql
UPDATE public.prof
SET role = 'admin'
WHERE LOWER(email) = LOWER('admin@example.org')
RETURNING id, email, role;
```

Ne pas ajouter d'interface publique de création ou de modification de rôle. Les rôles `teacher` et `admin` sont mutuellement exclusifs. Une modification de rôle invalide l'accès admin de la session existante; l'utilisateur concerné doit se déconnecter puis se reconnecter.

Les Server Actions d'administration appellent `requireAdmin()` depuis `app/lib/admin-auth.ts` avant de lire ou modifier des données.

La liste admin distingue les absences en attente de justification (moins de 48 heures après l’enregistrement), non justifiées (délai dépassé) et justifiées (`statut = JUSTIFIE`). Pour les anciennes absences sans notification initiale, le délai conserve le calcul historique depuis la fin de séance ou depuis `created_at`, interprété en UTC. Le filtre semestre utilise l'année universitaire courante à Paris : S1 de septembre à décembre et S2 de janvier à juin. Les filtres de semestre, nom, ressource et état se combinent.

Lorsqu’un professeur enregistre une absence non justifiée ou confirme une pré-déclaration, un e-mail initial est envoyé immédiatement pour informer l’étudiant qu’il dispose de 48 heures pour justifier l’absence. Le délai démarre au moment de l’enregistrement (horodatage de la notification initiale). Des rappels sont ensuite envoyés à l’intervalle configuré, puis un e-mail unique indique l’expiration du délai. L’intervalle initial est de 12 heures et peut être réglé par un administrateur entre 1 et 47 heures; une modification s’applique aux absences en cours. Les rappels et notifications en attente sont annulés lorsque le statut passe à `JUSTIFIE`. Les absences antérieures sans notification initiale conservent le calcul historique depuis la fin de séance, ou `created_at` en l’absence de séance.

Le workflow GitHub Actions `Absence notifications` lance le traitement toutes les 15 minutes (l’horaire exact peut varier selon GitHub). Il faut activer GitHub Actions et configurer dans les secrets du dépôt `DATABASE_URL`, `SMTP_HOST`, `SMTP_PORT` et `EMAIL_FROM`; configurer aussi `SMTP_SECURE` (`true` ou `false`) et, si nécessaire, `SMTP_USER` et `SMTP_PASSWORD`. Le job utilise Node.js 24 et le même accès PostgreSQL direct que l’application. Pour un lancement manuel local, utiliser `pnpm notify:absences`; le contrôle de planification est couvert par `pnpm test:notifications`.

En développement uniquement, le mode test permet aux professeurs de voir et confirmer les pré-déclarations des cours qu’ils enseignent dans les 48 prochaines heures, avant le début du cours. Cette option est désactivée en production, même si `ALLOW_EARLY_PREDECLARATION_CONFIRMATION=true` y est défini. Pour la désactiver aussi en local après les tests, définir `ALLOW_EARLY_PREDECLARATION_CONFIRMATION=false` puis redémarrer le serveur. La saisie manuelle des absences reste limitée aux cours en cours.

Les ajouts et changements de statut admin créent une entrée horodatée dans `absence_admin_action`; le texte justificatif est facultatif. Une suppression est définitive et supprime aussi l'historique admin et la pré-déclaration associée, sans événement de suppression.

La connexion étudiante est provisoire et ne vérifie pas le contrôle de la boîte mail : l'adresse doit correspondre à celle construite depuis `eleve.nom_prenom`, mais une personne connaissant cette adresse peut revendiquer l'identité.

## Données et configuration

L'application accède à Supabase PostgreSQL côté serveur avec `pg`, via `DATABASE_URL` et le pool partagé de `app/lib/db.ts`. Les cours ne sont pas stockés : les flux ICS sont relus sans cache à chaque recherche.

Appliquer dans l'ordre `supabase/migrations/20261203111500_create_auth_magic_link.sql`, `supabase/migrations/20261208105500_restrict_auth_magic_link_access.sql`, `supabase/migrations/20261208135500_add_prof_role.sql`, `supabase/migrations/20261208150000_add_admin_absence_management.sql`, `supabase/migrations/20261209210000_make_admin_action_note_optional.sql`, `supabase/migrations/20261211092000_add_absence_email_notifications.sql` et `supabase/migrations/20261213122000_add_initial_absence_email.sql` sur Supabase. Vérifier le schéma réel et les données de `predeclaration_absence.absence_id` avant d'appliquer les migrations de gestion admin.

Configurer les variables suivantes dans les environnements serveur locaux et Vercel :

- `DATABASE_URL`, `AUTH_SECRET` et `ICS_MMI1_URL`, `ICS_MMI2_URL`, `ICS_MMI3_URL`.
- `APP_BASE_URL` : URL de l'application, en HTTPS en production.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` et `EMAIL_FROM`.
- `SMTP_USER` et `SMTP_PASSWORD` si le serveur SMTP exige une authentification.

Ne pas exposer ces valeurs au navigateur ni les committer.
