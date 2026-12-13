## Table `groupe`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `int4` | Primary Identity |
| `groupe` | `varchar` |  Unique |

## Table `eleve`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `int4` | Primary Identity |
| `nom_prenom` | `varchar` |  |
| `groupe_id` | `int4` |  |

## Table `prof`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `int4` | Primary Identity |
| `nom_prenom` | `varchar` |  |
| `email` | `varchar` |  Unique |
| `password_hash` | `varchar` |  Nullable |
| `role` | `text` | Not null; default `teacher`; `teacher` or `admin` |

## Table `session`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `int4` | Primary Identity |
| `prof_id` | `int4` |  |
| `token_hash` | `varchar` |  Unique |
| `expires_at` | `timestamp` |  |
| `created_at` | `timestamp` |  |

## Table `absence`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `int4` | Primary Identity |
| `eleve_id` | `int4` |  |
| `statut` | `text` | Not null; default `ABSENT`; `ABSENT`, `RETARD` or `JUSTIFIE` |
| `motif` | `varchar` |  Nullable |
| `created_at` | `timestamp` | Default UTC current time |
| `course_key` | `text` | Nullable |
| `course_title` | `text` | Nullable |
| `groupe` | `text` | Nullable |
| `starts_at` | `timestamptz` | Nullable |
| `ends_at` | `timestamptz` | Nullable; later than `starts_at` when a course snapshot exists |

Course snapshot fields are either all null (legacy row without a known session) or have a title, group, start and end time.

Check constraint: `statut IN ('ABSENT', 'RETARD', 'JUSTIFIE')`.
Index: `(starts_at DESC)`.

## Table `predeclaration_absence`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `int4` | Primary Identity |
| `eleve_id` | `int4` |  |
| `course_key` | `text` |  |
| `course_title` | `text` |  |
| `groupe` | `text` |  |
| `starts_at` | `timestamptz` |  |
| `ends_at` | `timestamptz` |  |
| `motif` | `varchar` |  |
| `statut` | `text` |  |
| `absence_id` | `int4` | Nullable Unique; references `absence.id`, deleted with the absence |
| `created_at` | `timestamptz` |  |

## Table `absence_admin_action`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `int8` | Primary Identity |
| `absence_id` | `int4` | References `absence.id`, `ON DELETE CASCADE` |
| `actor_prof_id` | `int4` | References `prof.id`, `ON DELETE RESTRICT` |
| `action_type` | `text` | `CREATED` or `STATUS_CHANGED` |
| `previous_status` | `text` | Nullable; `ABSENT`, `RETARD` or `JUSTIFIE` |
| `new_status` | `text` | `ABSENT`, `RETARD` or `JUSTIFIE` |
| `note` | `text` | Nullable; non-empty when provided |
| `created_at` | `timestamptz` | Default `now()` |

Index: `(absence_id, created_at DESC, id DESC)`.

## Table `auth_magic_link`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `int8` | Primary Identity |
| `prof_id` | `int4` |  |
| `token_hash` | `text` |  Unique |
| `expires_at` | `timestamptz` |  |
| `created_at` | `timestamptz` |  |
| `consumed_at` | `timestamptz` |  Nullable |

## Table `absence_notification_setting`

Singleton setting row (`id = 1`) containing the administrator-configured reminder
interval. `reminder_interval_hours` is constrained to 1–47 hours and defaults to
12. Row-level security is enabled without Data API policies; the application and
scheduled worker access it through the server-side PostgreSQL connection.

## Table `absence_email_notification`

Durable outbox and delivery history for automatic absence emails. Each reminder
has a positive `reminder_number`; the initial and deadline notifications use
number `0`.
Unique constraint on `(absence_id, notification_type, reminder_number)` prevents
duplicate queue entries. Status is `PENDING`, `SENDING`, `SENT` or `CANCELLED`;
failed deliveries return to `PENDING` with a retry time and error code. Rows are
cascaded when the related absence is deleted. Row-level security is enabled
without Data API policies.

