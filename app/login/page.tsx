import AbsenceIutLogo from '@/app/ui/absence-iut-logo';
import LoginForm from '@/app/ui/login-form';

export default async function LoginPage(props: {
  searchParams?: Promise<{ error?: string; sent?: string }>;
}) {
  const searchParams = await props.searchParams;
  const errorMessage =
    searchParams?.error === 'email'
      ? 'Saisis une adresse e-mail valide.'
      : searchParams?.error === 'link'
        ? 'Ce lien est invalide ou a expiré. Demande-en un nouveau.'
        : undefined;

  return (
    <main className="flex items-center justify-center md:h-screen">
      <div className="relative mx-auto flex w-full max-w-[400px] flex-col space-y-2.5 p-4 md:-mt-32">
        <div className="flex h-20 w-full items-end rounded-lg bg-blue-500 p-3 md:h-36">
          <div className="w-32 text-white md:w-36">
            <AbsenceIutLogo />
          </div>
        </div>
        <LoginForm
          errorMessage={errorMessage}
          sent={searchParams?.sent === '1'}
        />
      </div>
    </main>
  );
}