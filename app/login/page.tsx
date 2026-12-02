import AbsenceIutLogo from '@/app/ui/absence-iut-logo';
import LoginForm from '@/app/ui/login-form';

export default async function LoginPage(props: {
  searchParams?: Promise<{ error?: string }>;
}) {
  const searchParams = await props.searchParams;
  const errorMessage =
    searchParams?.error === 'credentials'
      ? 'Impossible de se connecter avec cette adresse e-mail.'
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
        <LoginForm errorMessage={errorMessage} />
      </div>
    </main>
  );
}