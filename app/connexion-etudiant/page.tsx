import { auth } from '@/auth';
import { logout } from '@/app/lib/actions';
import { Button } from '@/app/ui/button';
import AbsenceIutLogo from '@/app/ui/absence-iut-logo';
import { StudentLoginForm } from '@/app/ui/student-login-form';
import { redirect } from 'next/navigation';

export default async function StudentLoginPage(props: {
  searchParams?: Promise<{ error?: string }>;
}) {
  const [session, searchParams] = await Promise.all([
    auth(),
    props.searchParams,
  ]);

  if (session?.user?.role === 'teacher') {
    redirect('/saisie-absences');
  }

  if (session?.user?.role === 'student') {
    return (
      <main className="mx-auto max-w-xl space-y-6 p-4 md:p-8">
        <header className="flex items-center gap-3">
          <div className="w-24 text-blue-600">
            <AbsenceIutLogo />
          </div>
          <h1 className="text-2xl font-semibold">Connexion étudiant</h1>
        </header>
        <p role="status">
          Session active pour {session.user.email}.
        </p>
        <form action={logout}>
          <Button type="submit">Se déconnecter</Button>
        </form>
      </main>
    );
  }

  const errorMessage =
    searchParams?.error === 'credentials'
      ? 'Aucun étudiant ne correspond à cette adresse e-mail.'
      : searchParams?.error === 'auth'
        ? 'La connexion a échoué. Réessaie.'
        : undefined;

  return (
    <main className="flex items-center justify-center md:h-screen">
      <div className="relative mx-auto flex w-full max-w-[400px] flex-col space-y-2.5 p-4 md:-mt-32">
        <div className="flex h-20 w-full items-end rounded-lg bg-blue-500 p-3 md:h-36">
          <div className="w-32 text-white md:w-36">
            <AbsenceIutLogo />
          </div>
        </div>
        <StudentLoginForm errorMessage={errorMessage} />
      </div>
    </main>
  );
}
