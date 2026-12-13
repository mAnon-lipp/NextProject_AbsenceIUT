import type { CurrentClass } from '@/app/lib/types';
import Link from 'next/link';
import { CheckIcon, ClockIcon } from '@heroicons/react/24/outline';
import { Button } from '@/app/ui/button';
import { createAbsence } from '@/app/lib/actions';
import { createCourseOccurrenceSelectionId } from '@/app/lib/schedule';

export function AbsenceForm({
  currentClasses,
}: {
  currentClasses: CurrentClass[];
}) {
  const studentsById = new Map<
    string,
    { id: string; name: string; groups: Set<string> }
  >();

  for (const currentClass of currentClasses) {
    for (const student of currentClass.students) {
      const existingStudent = studentsById.get(student.id);
      if (existingStudent) {
        existingStudent.groups.add(currentClass.groupName);
      } else {
        studentsById.set(student.id, {
          id: student.id,
          name: student.name,
          groups: new Set([currentClass.groupName]),
        });
      }
    }
  }

  const students = [...studentsById.values()].sort((first, second) =>
    first.name.localeCompare(second.name, 'fr'),
  );
  const coursesByKey = new Map<
    string,
    {
      courseKey: string;
      title: string;
      startsAt: Date;
      endsAt: Date;
    }
  >();

  for (const currentClass of currentClasses) {
    if (!coursesByKey.has(currentClass.courseKey)) {
      coursesByKey.set(currentClass.courseKey, {
        courseKey: currentClass.courseKey,
        title: currentClass.title,
        startsAt: currentClass.startsAt,
        endsAt: currentClass.endsAt,
      });
    }
  }

  const courses = [...coursesByKey.values()];

  return (
    <div className="space-y-6">
      {currentClasses.length === 0 ? (
        <p className="rounded-md bg-gray-50 p-4 text-sm">
          Aucun cours en cours trouvé pour ce professeur.
        </p>
      ) : null}

      {currentClasses.length > 0 ? (
        <section className="rounded-md bg-gray-50 p-4 md:p-6">
          <h2 className="text-lg font-semibold">Cours en cours</h2>
          <ul className="mt-2 space-y-1 text-sm text-gray-600">
            {courses.map((course) => (
              <li key={course.courseKey}>
                {course.title}
                {' — '}
                {course.startsAt.toLocaleTimeString('fr-FR', {
                  hour: '2-digit',
                  minute: '2-digit',
                  timeZone: 'Europe/Paris',
                })}
                {' – '}
                {course.endsAt.toLocaleTimeString('fr-FR', {
                  hour: '2-digit',
                  minute: '2-digit',
                  timeZone: 'Europe/Paris',
                })}
              </li>
            ))}
          </ul>

          <h3 className="mb-3 mt-5 text-sm font-medium">
            Élèves des groupes ({students.length})
          </h3>
          {students.length === 0 ? (
            <p className="text-sm text-gray-600">
              Aucun élève trouvé dans ces groupes.
            </p>
          ) : (
            <>
              <ul className="mb-5 list-inside list-disc text-sm">
                {students.map((student) => (
                  <li key={student.id}>
                    {student.name}
                    <span className="ml-2 text-gray-500">
                      ({[...student.groups].join(', ')})
                    </span>
                  </li>
                ))}
              </ul>

              <form action={createAbsence}>
                <label
                  htmlFor="course-occurrence-id"
                  className="mb-2 block text-sm font-medium"
                >
                  Ressource
                </label>
                <select
                  id="course-occurrence-id"
                  name="courseOccurrenceId"
                  required
                  defaultValue=""
                  className="mb-4 block w-full rounded-md border border-gray-200 py-2 text-sm"
                >
                  <option value="" disabled>
                    Sélectionner une ressource
                  </option>
                  {currentClasses.map((currentClass) => (
                    <option
                      key={createCourseOccurrenceSelectionId(currentClass)}
                      value={createCourseOccurrenceSelectionId(currentClass)}
                    >
                      {currentClass.title} — {currentClass.groupName}
                    </option>
                  ))}
                </select>

                <label
                  htmlFor="student-id"
                  className="mb-2 block text-sm font-medium"
                >
                  Élève absent ou en retard
                </label>
                <select
                  id="student-id"
                  name="studentId"
                  required
                  defaultValue=""
                  className="mb-4 block w-full rounded-md border border-gray-200 py-2 text-sm"
                >
                  <option value="" disabled>
                    Sélectionner un élève
                  </option>
                  {students.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.name} — {[...student.groups].join(', ')}
                    </option>
                  ))}
                </select>

                <fieldset>
                  <legend className="mb-2 block text-sm font-medium">Statut</legend>
                  <div className="rounded-md border border-gray-200 bg-white px-[14px] py-3">
                    <div className="flex gap-4">
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          name="status"
                          type="radio"
                          value="ABSENT"
                          defaultChecked
                        />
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
                  htmlFor="motif"
                  className="mb-2 mt-4 block text-sm font-medium"
                >
                  Motif (facultatif)
                </label>
                <input
                  id="motif"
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
            </>
          )}
        </section>
      ) : null}
    </div>
  );
}
