import { auth } from '@/auth';
import { fetchTomorrowCoursesForStudent } from '@/app/lib/attendance-data';
import { createCourseSelectionId } from '@/app/lib/schedule';
import { createPredeclarations, logout } from '@/app/lib/actions';
import { Button } from '@/app/ui/button';
import { redirect } from 'next/navigation';

function formatCourseTime(date: Date): string {
  return date.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  });
}

export default async function StudentPredeclarationPage(props: {
  searchParams?: Promise<{ declared?: string; error?: string }>;
}) {
  const [session, searchParams] = await Promise.all([
    auth(),
    props.searchParams,
  ]);

  if (session?.user?.role !== 'student' || !session.user.email) {
    redirect('/connexion-etudiant');
  }

  const result = await fetchTomorrowCoursesForStudent(session.user.email);
  const student = 'student' in result ? result.student : undefined;
  const errorMessage =
    searchParams?.error === 'invalid-selection'
      ? 'Sélection invalide. Rechargez la page et réessayez.'
      : searchParams?.error === 'already-declared'
        ? 'Au moins un cours sélectionné a déjà été pré-déclaré.'
        : searchParams?.error === 'before-access-time'
          ? 'Les pré-déclarations ouvrent à partir de 18 h.'
          : searchParams?.error === 'courses-unavailable'
            ? 'Les cours ne sont plus disponibles. Rechargez la page.'
            : undefined;

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 md:p-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Pré-déclaration d’absence</h1>
          {student ? (
            <p className="mt-1 text-sm text-gray-600">
              {student.name} — groupe {student.group}
            </p>
          ) : null}
        </div>
        <form action={logout}>
          <Button type="submit">Se déconnecter</Button>
        </form>
      </header>

      {searchParams?.declared === '1' ? (
        <p className="rounded-md bg-green-50 p-4 text-sm" role="status">
          Votre pré-déclaration a été enregistrée.
        </p>
      ) : null}

      {errorMessage ? (
        <p className="rounded-md bg-red-50 p-4 text-sm" role="alert">
          {errorMessage}
        </p>
      ) : null}

      {result.status === 'before-access-time' ? (
        <p className="rounded-md bg-gray-50 p-4 text-sm">
          Les cours du lendemain seront accessibles à partir de 18 h.
        </p>
      ) : null}

      {result.status === 'group-not-found' ? (
        <p className="rounded-md bg-gray-50 p-4 text-sm" role="alert">
          Le groupe associé à votre dossier étudiant est introuvable.
        </p>
      ) : null}

      {result.status === 'invalid-email' ||
      result.status === 'not-found' ||
      result.status === 'ambiguous' ? (
        <p className="rounded-md bg-gray-50 p-4 text-sm" role="alert">
          Le dossier étudiant associé à cette session est introuvable ou ambigu.
          Déconnectez-vous puis reconnectez-vous.
        </p>
      ) : null}

      {result.status === 'available' && result.courses.length === 0 ? (
        <p className="rounded-md bg-gray-50 p-4 text-sm">
          Aucun cours n’est prévu demain pour votre groupe.
        </p>
      ) : null}

      {result.status === 'available' && result.courses.length > 0 ? (
        <section className="rounded-md bg-gray-50 p-4 md:p-6">
          <form action={createPredeclarations} className="space-y-5">
            <fieldset>
              <legend className="text-lg font-semibold">
                Cours de demain
              </legend>
              <p className="mt-1 text-sm text-gray-600">
                Sélectionnez un ou plusieurs cours.
              </p>
              <ul className="mt-3 space-y-3">
                {result.courses.map((course) => {
                  const selectionId = createCourseSelectionId(course.courseKey);

                  return (
                    <li
                      key={selectionId}
                      className="rounded-md border border-gray-200 bg-white p-4"
                    >
                      <label className="flex items-start gap-3">
                        <input
                          className="mt-1"
                          name="courseSelectionIds"
                          type="checkbox"
                          value={selectionId}
                        />
                        <span>
                          <span className="block font-medium">{course.title}</span>
                          <span className="mt-1 block text-sm text-gray-600">
                            {formatCourseTime(course.startsAt)}
                            {' – '}
                            {formatCourseTime(course.endsAt)}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>

            <div>
              <label
                htmlFor="predeclaration-motif"
                className="mb-2 block text-sm font-medium"
              >
                Motif commun à la sélection (ce n’est pas une justification)
              </label>
              <textarea
                id="predeclaration-motif"
                name="motif"
                required
                maxLength={255}
                rows={3}
                className="block w-full rounded-md border border-gray-200 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end">
              <Button type="submit">Déclarer les absences</Button>
            </div>
          </form>
        </section>
      ) : null}
    </main>
  );
}
