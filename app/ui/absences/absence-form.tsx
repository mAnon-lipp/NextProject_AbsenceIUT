import type { CurrentClass } from '@/app/lib/types';
import Link from 'next/link';
import { CheckIcon, ClockIcon } from '@heroicons/react/24/outline';
import { Button } from '@/app/ui/button';
import { createAbsence } from '@/app/lib/actions';

export function AbsenceForm({
  currentClasses,
}: {
  currentClasses: CurrentClass[];
}) {
  return (
    <div className="space-y-6">
      {currentClasses.length === 0 ? (
        <p className="rounded-md bg-gray-50 p-4 text-sm">
          Aucun cours en cours trouvé pour ce professeur.
        </p>
      ) : null}

      {currentClasses.map((currentClass, index) => (
        <section
          key={`${currentClass.groupName}-${currentClass.startsAt.toISOString()}`}
          className="rounded-md bg-gray-50 p-4 md:p-6"
        >
          <h2 className="text-lg font-semibold">
            {currentClass.title} · {currentClass.groupName}
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            {currentClass.startsAt.toLocaleTimeString('fr-FR', {
              hour: '2-digit',
              minute: '2-digit',
              timeZone: 'Europe/Paris',
            })}
            {' – '}
            {currentClass.endsAt.toLocaleTimeString('fr-FR', {
              hour: '2-digit',
              minute: '2-digit',
              timeZone: 'Europe/Paris',
            })}
          </p>
          <h3 className="mb-3 mt-4 text-sm font-medium">
            Élèves de la classe ({currentClass.students.length})
          </h3>
          {currentClass.students.length === 0 ? (
            <p className="text-sm text-gray-600">Aucun élève trouvé pour ce groupe.</p>
          ) : (
            <ul className="mb-4 list-inside list-disc text-sm">
              {currentClass.students.map((student) => (
                <li key={student.id}>{student.name}</li>
              ))}
            </ul>
          )}

          {currentClass.students.length > 0 ? (
            <form action={createAbsence}>
              <label
                htmlFor={`student-${index}`}
                className="mb-2 block text-sm font-medium"
              >
                Élève absent ou en retard
              </label>
              <select
                id={`student-${index}`}
                name="studentId"
                required
                defaultValue=""
                className="mb-4 block w-full rounded-md border border-gray-200 py-2 text-sm"
              >
                <option value="" disabled>
                  Sélectionner un élève
                </option>
                {currentClass.students.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.name}
                  </option>
                ))}
              </select>

              <fieldset>
                <legend className="mb-2 block text-sm font-medium">Statut</legend>
                <div className="rounded-md border border-gray-200 bg-white px-[14px] py-3">
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2 text-sm">
                      <input name="status" type="radio" value="ABSENT" defaultChecked />
                      Absent <ClockIcon className="h-4 w-4" />
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input name="status" type="radio" value="JUSTIFIE" />
                      Justifié
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input name="status" type="radio" value="RETARD" />
                      Retard <CheckIcon className="h-4 w-4" />
                    </label>
                  </div>
                </div>
              </fieldset>
              <label
                htmlFor={`motif-${index}`}
                className="mb-2 mt-4 block text-sm font-medium"
              >
                Motif (facultatif)
              </label>
              <input
                id={`motif-${index}`}
                name="motif"
                maxLength={255}
                className="block w-full rounded-md border border-gray-200 py-2 text-sm"
              />
              <div className="mt-6 flex justify-end gap-4">
                <Link
                  href="/saisie-absences"
                  className="flex h-10 items-center rounded-lg bg-gray-100 px-4 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-200"
                >
                  Annuler
                </Link>
                <Button type="submit">Enregistrer l’absence</Button>
              </div>
            </form>
          ) : null}
        </section>
      ))}
    </div>
  );
}
