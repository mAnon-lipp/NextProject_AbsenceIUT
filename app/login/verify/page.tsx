import { completeMagicLink } from '@/app/lib/actions';
import { Button } from '@/app/ui/button';

export default async function VerifyLoginPage(props: {
  searchParams?: Promise<{ token?: string }>;
}) {
  const searchParams = await props.searchParams;
  const token = searchParams?.token;
  const isValidToken =
    typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);

  return (
    <main className="flex items-center justify-center md:h-screen">
      <div className="mx-auto w-full max-w-[400px] p-4">
        <div className="rounded-lg bg-gray-50 px-6 py-8">
          <h1 className="mb-3 text-2xl font-semibold">
            Confirmer la connexion
          </h1>
          {isValidToken ? (
            <form action={completeMagicLink}>
              <input type="hidden" name="token" value={token} />
              <p className="mb-4 text-sm text-gray-700">
                Confirme pour ouvrir ta session AbsenceIUT.
              </p>
              <Button type="submit">Se connecter</Button>
            </form>
          ) : (
            <>
              <p className="mb-4 text-sm text-gray-700">
                Ce lien est invalide. Demande un nouveau lien de connexion.
              </p>
              <a className="text-sm text-blue-700 underline" href="/login">
                Retour à la connexion
              </a>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
