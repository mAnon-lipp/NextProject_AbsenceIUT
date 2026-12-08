import { requireAdmin } from '@/app/lib/admin-auth';
import { logout } from '@/app/lib/actions';
import { Button } from '@/app/ui/button';

export default async function AdminPage() {
  const admin = await requireAdmin();

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 md:p-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Administration</h1>
          <p className="text-sm text-gray-700">
            Session administrateur : {admin.email}
          </p>
        </div>
        <form action={logout}>
          <Button type="submit">Se déconnecter</Button>
        </form>
      </header>
    </main>
  );
}
