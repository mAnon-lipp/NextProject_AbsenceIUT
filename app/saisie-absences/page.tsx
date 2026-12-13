import { auth } from '@/auth';
import {
  fetchCurrentClasses,
  fetchPendingPredeclarationsForCourses,
} from '@/app/lib/attendance-data';
import { AbsenceForm } from '@/app/ui/absences/absence-form';
import { confirmPredeclaration, logout } from '@/app/lib/actions';
import { isEarlyPredeclarationConfirmationEnabled } from '@/app/lib/predeclaration-confirmation-mode';
import { Button } from '@/app/ui/button';
import { redirect } from 'next/navigation';

function formatCourseTime(date: Date): string {
  return date.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  });
}

export default async function SaisieAbsencesPage(props: {
  searchParams?: Promise<{ confirmed?: string; email?: string; error?: string }>;
}) {
  const [session, searchParams] = await Promise.all([
    auth(),
    props.searchParams,
  ]);
  const teacher = session?.user;

  if (teacher?.role !== 'teacher' || !teacher.email) {
    redirect('/login');
  }

  const earlyConfirmationEnabled =
    isEarlyPredeclarationConfirmationEnabled();
  const classesForPredeclarations = await fetchCurrentClasses(teacher.email, {
    includeUpcoming: earlyConfirmationEnabled,
  });
  const now = Date.now();
  const currentClasses = classesForPredeclarations.filter(
    (course) =>
      course.startsAt.getTime() <= now && course.endsAt.getTime() > now,
  );
  const pendingPredeclarations =
    await fetchPendingPredeclarationsForCourses(
      earlyConfirmationEnabled ? classesForPredeclarations : currentClasses,
    );
  const errorMessage =
    searchParams?.error === 'invalid-predeclaration'
      ? 'Pré-déclaration invalide.'
      : searchParams?.error === 'no-current-course'
        ? earlyConfirmationEnabled
          ? 'Aucun cours en cours ou dans la fenêtre de test ne peut être confirmé.'
          : 'Aucun cours en cours ne peut être confirmé.'
        : searchParams?.error === 'predeclaration-not-pending'
          ? 'Cette pré-déclaration n’est plus en attente.'
          : searchParams?.error === 'predeclaration-not-current'
            ? 'Cette pré-déclaration ne correspond pas à un cours que vous gérez actuellement.'
            : undefined;

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 md:p-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Saisie des absences</h1>
          <p className="mt-1 text-sm text-gray-600">
            {teacher.name
              ? `Cours actuel de ${teacher.name}`
              : 'Cours actuel du professeur connecté'}
          </p>
        </div>
        <form action={logout}>
          <Button type="submit">Se déconnecter</Button>
        </form>
      </header>

      {searchParams?.confirmed === '1' ? (
        <p className="rounded-md bg-green-50 p-4 text-sm" role="status">
          La pré-déclaration a été confirmée et l’absence enregistrée.
        </p>
      ) : null}
      {searchParams?.email === 'pending' ? (
        <p className="rounded-md bg-amber-50 p-4 text-sm" role="status">
          L’absence est enregistrée, mais l’e-mail initial n’a pas pu être
          envoyé immédiatement. Un nouvel essai sera effectué automatiquement.
        </p>
      ) : null}

      {errorMessage ? (
        <p className="rounded-md bg-red-50 p-4 text-sm" role="alert">
          {errorMessage}
        </p>
      ) : null}

      {earlyConfirmationEnabled ? (
        <p className="rounded-md bg-amber-50 p-4 text-sm text-amber-900">
          Mode test activé : les pré-déclarations de cours gérés par vous et
          commençant dans les 48 prochaines heures peuvent être confirmées à
          l’avance.
        </p>
      ) : null}

      {pendingPredeclarations.length > 0 ? (
        <section className="rounded-md bg-gray-50 p-4 md:p-6">
          <h2 className="text-lg font-semibold">
            Pré-déclarations à confirmer
          </h2>
          <ul className="mt-3 space-y-3">
            {pendingPredeclarations.map((predeclaration) => (
              <li
                key={predeclaration.predeclarationId}
                className="rounded-md border border-gray-200 bg-white p-4"
              >
                <h3 className="font-medium">
                  {predeclaration.studentName} — {predeclaration.groupName}
                </h3>
                <p className="mt-1 text-sm text-gray-700">
                  {predeclaration.courseTitle}
                  {' · '}
                  {formatCourseTime(predeclaration.startsAt)}
                  {' – '}
                  {formatCourseTime(predeclaration.endsAt)}
                </p>
                <p className="mt-2 text-sm text-gray-600">
                  Motif déclaré : {predeclaration.motif}
                </p>
                <form action={confirmPredeclaration} className="mt-4 flex justify-end">
                  <input
                    type="hidden"
                    name="predeclarationId"
                    value={predeclaration.predeclarationId}
                  />
                  <Button type="submit">Confirmer l’absence</Button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <AbsenceForm currentClasses={currentClasses} />
    </main>
  );
}
