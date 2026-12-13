import Link from 'next/link';
import { redirect } from 'next/navigation';
import { updateAbsenceReminderInterval } from '@/app/lib/actions';
import { requireAdmin } from '@/app/lib/admin-auth';
import { fetchAbsenceNotificationSettings } from '@/app/lib/absence-notification-settings';
import { Button } from '@/app/ui/button';

export default async function AdminAbsenceNotificationsPage(props: {
  searchParams?: Promise<{ error?: string; updated?: string }>;
}) {
  await requireAdmin();
  const [settings, searchParams] = await Promise.all([
    fetchAbsenceNotificationSettings(),
    props.searchParams,
  ]);

  if (
    searchParams?.error &&
    searchParams.error !== 'invalid-interval'
  ) {
    redirect('/admin/notifications');
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 md:p-8">
      <header>
        <Link href="/admin" className="text-sm text-blue-700 underline">
          Retour à l’administration des absences
        </Link>
        <h1 className="mt-3 text-2xl font-semibold">
          Rappels de justification
        </h1>
      </header>

      {searchParams?.updated === '1' ? (
        <p className="rounded-md bg-green-50 p-4 text-sm" role="status">
          Le délai entre les rappels a été enregistré.
        </p>
      ) : null}
      {searchParams?.error === 'invalid-interval' ? (
        <p className="rounded-md bg-red-50 p-4 text-sm" role="alert">
          Saisissez un nombre entier d’heures compris entre 1 et 47.
        </p>
      ) : null}

      <section className="space-y-4 rounded-md border border-gray-200 p-4">
        <p className="text-sm text-gray-700">
          Les étudiants reçoivent un rappel à chaque intervalle configuré tant
          que leur absence n’est pas justifiée. À l’échéance des 48 heures
          suivant l’enregistrement de l’absence, un dernier e-mail indique que
          l’absence n’est plus justifiable. Les changements s’appliquent aux
          absences en cours.
        </p>

        <form action={updateAbsenceReminderInterval} className="space-y-3">
          <label htmlFor="reminderIntervalHours" className="block text-sm">
            Intervalle entre les rappels (heures)
            <input
              id="reminderIntervalHours"
              name="reminderIntervalHours"
              type="number"
              min={1}
              max={47}
              step={1}
              required
              defaultValue={settings.reminderIntervalHours}
              className="mt-1 block w-full max-w-xs rounded-md border border-gray-300 p-2"
            />
          </label>
          <p className="text-xs text-gray-500">
            De 1 à 47 heures. Le délai de justification reste fixé à 48 heures.
          </p>
          <Button type="submit">Enregistrer</Button>
        </form>
      </section>
    </main>
  );
}
