import { AtSymbolIcon } from '@heroicons/react/24/outline';
import { Button } from '@/app/ui/button';
import { requestMagicLink } from '@/app/lib/actions';

export default function LoginForm({
  errorMessage,
  sent,
}: {
  errorMessage?: string;
  sent: boolean;
}) {
  return (
    <form action={requestMagicLink} className="space-y-3">
      <div className="flex-1 rounded-lg bg-gray-50 px-6 pb-4 pt-8">
        <h1 className="mb-3 text-2xl font-semibold">
          Connexion à AbsenceIUT
        </h1>
        <div className="w-full">
          <div>
            <label
              className="mb-3 mt-5 block text-xs font-medium text-gray-900"
              htmlFor="email"
            >
              Adresse e-mail
            </label>
            <div className="relative">
              <input
                className="peer block w-full rounded-md border border-gray-200 py-[9px] pl-10 text-sm outline-2 placeholder:text-gray-500"
                id="email"
                type="email"
                name="email"
                placeholder="prenom.nom@iut.fr"
                required
              />
              <AtSymbolIcon className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-gray-900" />
            </div>
          </div>
        </div>
        <Button className="mt-4 w-full" type="submit">
          Recevoir un lien de connexion
        </Button>
        {sent ? (
          <p className="mt-3 text-sm text-gray-700" role="status">
            Si cette adresse correspond à un compte enseignant, un lien de
            connexion devrait arriver. Si tu ne le reçois pas, vérifie les
            courriers indésirables ou contacte l'administrateur.
          </p>
        ) : null}
        {errorMessage ? (
          <p className="mt-3 text-sm text-red-600" role="alert">
            {errorMessage}
          </p>
        ) : null}
      </div>
    </form>
  );
}