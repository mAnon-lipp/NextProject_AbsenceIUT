import { auth } from '@/auth';
import { fetchCurrentClasses } from '@/app/lib/attendance-data';
import { AbsenceForm } from '@/app/ui/absences/absence-form';
import { logout } from '@/app/lib/actions';
import { Button } from '@/app/ui/button';
import { redirect } from 'next/navigation';

export default async function SaisieAbsencesPage() {
  const session = await auth();
  const teacher = session?.user;

  if (!teacher?.email) {
    redirect('/login');
  }

  const currentClasses = await fetchCurrentClasses(teacher.email);
  console.log('Current classes:', currentClasses);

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
      <AbsenceForm currentClasses={currentClasses} />
    </main>
  );
}
