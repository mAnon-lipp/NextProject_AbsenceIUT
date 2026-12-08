import { logout } from '@/app/lib/actions';
import { Button } from '@/app/ui/button';

export default function SessionRoleUpdatedPage() {
  return (
    <main className="mx-auto max-w-xl space-y-4 p-4 md:p-8">
      <h1 className="text-2xl font-semibold">Accès mis à jour</h1>
      <p className="text-sm text-gray-700">
        Les droits de cette session ne correspondent plus au compte. Déconnecte-toi
        puis reconnecte-toi pour continuer.
      </p>
      <form action={logout}>
        <Button type="submit">Se déconnecter</Button>
      </form>
    </main>
  );
}
