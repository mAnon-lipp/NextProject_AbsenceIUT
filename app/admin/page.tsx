import { requireAdmin } from '@/app/lib/admin-auth';
import {
  fetchAdminAbsenceSummary,
  fetchAdminAbsences,
  type AdminAbsenceFilters,
  type AdminAbsenceState,
} from '@/app/lib/admin-absence-data';
import {
  deleteAdminAbsence,
  logout,
  updateAdminAbsenceStatus,
} from '@/app/lib/actions';
import { Button } from '@/app/ui/button';
import { z } from 'zod';
import Link from 'next/link';
import { redirect } from 'next/navigation';

const AdminQuerySchema = z.object({
  semester: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.enum(['S1', 'S2']).optional(),
  ),
  studentName: z.string().trim().max(100).optional(),
  resource: z.string().trim().max(120).optional(),
  state: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.enum(['EN_ATTENTE', 'NON_JUSTIFIEE', 'JUSTIFIEE']).optional(),
  ),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  confirmDelete: z.string().regex(/^[1-9]\d{0,9}$/).optional(),
});

const stateLabels: Record<AdminAbsenceState, string> = {
  EN_ATTENTE: 'En attente de justification',
  NON_JUSTIFIEE: 'Non justifiée',
  JUSTIFIEE: 'Justifiée',
};

function formatDateTime(date: Date | null): string {
  if (!date || !Number.isFinite(date.getTime())) {
    return 'Date inconnue';
  }

  return date.toLocaleString('fr-FR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Europe/Paris',
  });
}

function buildAdminUrl(
  filters: AdminAbsenceFilters,
  extra: Record<string, string> = {},
): string {
  const params = new URLSearchParams();
  if (filters.semester) params.set('semester', filters.semester);
  if (filters.studentName) params.set('studentName', filters.studentName);
  if (filters.resource) params.set('resource', filters.resource);
  if (filters.state) params.set('state', filters.state);
  if (filters.page > 1) params.set('page', String(filters.page));
  for (const [key, value] of Object.entries(extra)) {
    params.set(key, value);
  }

  const query = params.toString();
  return query ? `/admin?${query}` : '/admin';
}

export default async function AdminPage(props: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const rawSearchParams = (await props.searchParams) ?? {};
  const parsedQuery = AdminQuerySchema.safeParse(rawSearchParams);

  if (!parsedQuery.success) {
    redirect('/admin?error=invalid-filter');
  }

  const query = parsedQuery.data;
  const filters: AdminAbsenceFilters = {
    semester: query.semester,
    studentName: query.studentName || undefined,
    resource: query.resource || undefined,
    state: query.state,
    page: query.page,
  };
  const [result, deleteSummary] = await Promise.all([
    fetchAdminAbsences(filters),
    query.confirmDelete
      ? fetchAdminAbsenceSummary(query.confirmDelete)
      : Promise.resolve(undefined),
  ]);
  const pageSize = 30;
  const totalPages = Math.max(1, Math.ceil(result.total / pageSize));

  if (query.page > totalPages) {
    redirect(buildAdminUrl({ ...filters, page: totalPages }));
  }

  const statusNotice =
    rawSearchParams.created === '1'
      ? 'L’absence a été ajoutée.'
      : rawSearchParams.updated === '1'
        ? 'Le statut de l’absence a été modifié.'
        : rawSearchParams.deleted === '1'
          ? 'L’absence et son historique ont été supprimés.'
          : undefined;
  const errorNotice =
    rawSearchParams.error === 'invalid-filter'
      ? 'Un filtre est invalide.'
      : rawSearchParams.error === 'absence-not-found'
        ? 'Cette absence n’existe plus.'
        : rawSearchParams.error === 'status-unchanged'
          ? 'Choisis un statut différent du statut actuel.'
        : undefined;

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 md:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Administration des absences</h1>
          <p className="mt-1 text-sm text-gray-600">
            {result.total} absence{result.total === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex gap-3">
          <Link
            href="/admin/notifications"
            className="flex h-10 items-center rounded-lg bg-gray-100 px-4 text-sm font-medium text-gray-700 hover:bg-gray-200"
          >
            Rappels e-mail
          </Link>
          <Link
            href="/admin/absences/new"
            className="flex h-10 items-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700"
          >
            Ajouter une absence
          </Link>
          <form action={logout}>
            <Button type="submit">Se déconnecter</Button>
          </form>
        </div>
      </header>

      {statusNotice ? (
        <p className="rounded-md bg-green-50 p-4 text-sm" role="status">
          {statusNotice}
        </p>
      ) : null}
      {errorNotice ? (
        <p className="rounded-md bg-red-50 p-4 text-sm" role="alert">
          {errorNotice}
        </p>
      ) : null}

      {query.confirmDelete ? (
        <section className="rounded-md border border-red-300 bg-red-50 p-4">
          {deleteSummary ? (
            <>
              <h2 className="font-semibold">Confirmer la suppression définitive</h2>
              <p className="mt-2 text-sm">
                Absence de {deleteSummary.studentName}
                {deleteSummary.resource
                  ? ` — ${deleteSummary.resource}`
                  : ''}. La pré-déclaration éventuelle et l’historique seront
                également supprimés. Cette action est irréversible.
              </p>
              <div className="mt-4 flex gap-3">
                <form action={deleteAdminAbsence}>
                  <input
                    type="hidden"
                    name="absenceId"
                    value={query.confirmDelete}
                  />
                  <Button type="submit">Supprimer définitivement</Button>
                </form>
                <Link
                  href={buildAdminUrl(filters)}
                  className="flex h-10 items-center rounded-lg bg-gray-100 px-4 text-sm font-medium text-gray-700 hover:bg-gray-200"
                >
                  Annuler
                </Link>
              </div>
            </>
          ) : (
            <p className="text-sm" role="alert">
              Cette absence n’existe plus.
            </p>
          )}
        </section>
      ) : null}

      <form
        method="get"
        className="grid gap-3 rounded-md bg-gray-50 p-4 md:grid-cols-3 lg:grid-cols-6"
      >
        <label className="text-sm">
          Semestre
          <select
            name="semester"
            defaultValue={filters.semester ?? ''}
            className="mt-1 block w-full rounded-md border border-gray-300 bg-white p-2"
          >
            <option value="">Tous</option>
            <option value="S1">S1 — septembre à décembre</option>
            <option value="S2">S2 — janvier à juin</option>
          </select>
        </label>
        <label className="text-sm">
          Nom de l’étudiant
          <input
            name="studentName"
            defaultValue={filters.studentName ?? ''}
            maxLength={100}
            className="mt-1 block w-full rounded-md border border-gray-300 p-2"
          />
        </label>
        <label className="text-sm">
          Ressource
          <input
            name="resource"
            defaultValue={filters.resource ?? ''}
            maxLength={120}
            className="mt-1 block w-full rounded-md border border-gray-300 p-2"
          />
        </label>
        <label className="text-sm">
          État
          <select
            name="state"
            defaultValue={filters.state ?? ''}
            className="mt-1 block w-full rounded-md border border-gray-300 bg-white p-2"
          >
            <option value="">Tous</option>
            <option value="EN_ATTENTE">En attente de justification</option>
            <option value="NON_JUSTIFIEE">Non justifiée</option>
            <option value="JUSTIFIEE">Justifiée</option>
          </select>
        </label>
        <div className="flex items-end gap-2">
          <Button type="submit">Filtrer</Button>
          <Link
            href="/admin"
            className="flex h-10 items-center rounded-lg bg-gray-100 px-4 text-sm font-medium text-gray-700 hover:bg-gray-200"
          >
            Réinitialiser
          </Link>
        </div>
      </form>

      {result.rows.length === 0 ? (
        <section
          role="status"
          className="rounded-md border border-gray-200 bg-gray-50 p-6 text-sm text-gray-700"
        >
          <h2 className="font-semibold">Aucun résultat</h2>
          <p className="mt-1">
            Aucune absence ne correspond aux critères sélectionnés. Modifiez
            vos filtres ou réinitialisez-les pour afficher d’autres absences.
          </p>
        </section>
      ) : (
        <div className="overflow-x-auto rounded-md border border-gray-200">
          <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 font-medium">Séance</th>
                <th className="px-4 py-3 font-medium">Étudiant</th>
                <th className="px-4 py-3 font-medium">Ressource / groupe</th>
                <th className="px-4 py-3 font-medium">État</th>
                <th className="px-4 py-3 font-medium">Dernière action</th>
                <th className="px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {result.rows.map((absence) => (
                <tr key={absence.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-3">
                    {formatDateTime(absence.startsAt ?? absence.createdAt)}
                  </td>
                  <td className="px-4 py-3">{absence.studentName}</td>
                  <td className="px-4 py-3">
                    {absence.resource ?? 'Ressource non renseignée'}
                    {absence.groupName ? ` — ${absence.groupName}` : ''}
                    <span className="mt-1 block text-xs text-gray-500">
                      Type : {absence.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">{stateLabels[absence.state]}</td>
                  <td className="max-w-xs px-4 py-3">
                    {absence.actions.length > 0 ? (
                      <details>
                        <summary className="cursor-pointer text-blue-700 underline">
                          Historique ({absence.actions.length})
                        </summary>
                        <ol className="mt-2 space-y-3">
                          {absence.actions.map((action, index) => (
                            <li
                              key={`${absence.id}-${index}`}
                              className="border-l-2 border-gray-200 pl-3"
                            >
                              <p className="font-medium">
                                {action.actionType === 'CREATED'
                                  ? `Ajoutée (${action.newStatus})`
                                  : `Statut : ${action.previousStatus} → ${action.newStatus}`}
                              </p>
                              {action.note ? (
                                <p>{action.note}</p>
                              ) : (
                                <p className="text-gray-500 italic">
                                  Aucun texte justificatif fourni
                                </p>
                              )}
                              <p className="mt-1 text-xs text-gray-500">
                                {action.actorName}
                                {' · '}
                                {formatDateTime(action.createdAt)}
                              </p>
                            </li>
                          ))}
                        </ol>
                      </details>
                    ) : (
                      <span className="text-gray-500">
                        Aucune action admin enregistrée
                      </span>
                    )}
                  </td>
                  <td className="min-w-64 space-y-3 px-4 py-3">
                    <form action={updateAdminAbsenceStatus} className="space-y-2">
                      <input
                        type="hidden"
                        name="absenceId"
                        value={absence.id}
                      />
                      <select
                        name="status"
                        defaultValue={absence.status}
                        className="block w-full rounded-md border border-gray-300 bg-white p-2"
                      >
                        <option value="ABSENT">ABSENT</option>
                        <option value="RETARD">RETARD</option>
                        <option value="JUSTIFIE">JUSTIFIÉ</option>
                      </select>
                      <textarea
                        name="note"
                        maxLength={1000}
                        placeholder="Texte justificatif (facultatif)"
                        className="block w-full rounded-md border border-gray-300 p-2"
                      />
                      <Button type="submit">Enregistrer l’état</Button>
                    </form>
                    <Link
                      href={buildAdminUrl(filters, {
                        confirmDelete: absence.id,
                      })}
                      className="text-sm font-medium text-red-700 underline"
                    >
                      Supprimer définitivement
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 ? (
        <nav
          aria-label="Pagination des absences"
          className="flex items-center justify-between"
        >
          <Link
            href={buildAdminUrl({
              ...filters,
              page: Math.max(1, filters.page - 1),
            })}
            aria-disabled={filters.page <= 1}
            className={
              filters.page <= 1
                ? 'pointer-events-none text-gray-400'
                : 'text-blue-700 underline'
            }
          >
            Précédent
          </Link>
          <span className="text-sm text-gray-600">
            Page {filters.page} sur {totalPages}
          </span>
          <Link
            href={buildAdminUrl({
              ...filters,
              page: Math.min(totalPages, filters.page + 1),
            })}
            aria-disabled={filters.page >= totalPages}
            className={
              filters.page >= totalPages
                ? 'pointer-events-none text-gray-400'
                : 'text-blue-700 underline'
            }
          >
            Suivant
          </Link>
        </nav>
      ) : null}
    </main>
  );
}
