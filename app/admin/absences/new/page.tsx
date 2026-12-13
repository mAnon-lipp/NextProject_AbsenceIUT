import { createAdminAbsence, logout } from '@/app/lib/actions';
import { requireAdmin } from '@/app/lib/admin-auth';
import { fetchAdminAbsenceStudents } from '@/app/lib/admin-absence-data';
import {
  createCourseOccurrenceSelectionId,
  fetchCourseOccurrencesForDate,
} from '@/app/lib/schedule';
import type { CurrentCourse, Student } from '@/app/lib/types';
import { Button } from '@/app/ui/button';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { z } from 'zod';

const CourseDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number);
    const parsedDate = new Date(Date.UTC(year, month - 1, day));
    return parsedDate.toISOString().slice(0, 10) === value;
  });

const AdminAbsenceQuerySchema = z.object({
  courseDate: z.preprocess(
    (value) => (value === '' ? undefined : value),
    CourseDateSchema.optional(),
  ),
  courseOccurrenceId: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().regex(/^[a-f0-9]{64}$/).optional(),
  ),
  studentId: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().regex(/^[1-9]\d{0,9}$/).optional(),
  ),
  error: z
    .enum(['invalid', 'course-unavailable', 'student-group'])
    .optional(),
});

function getCourseId(course: CurrentCourse): string {
  return createCourseOccurrenceSelectionId(course);
}

function formatCourseTime(course: CurrentCourse): string {
  return course.startsAt.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  });
}

function getErrorMessage(
  error: 'invalid' | 'course-unavailable' | 'student-group' | undefined,
): string | undefined {
  switch (error) {
    case 'course-unavailable':
      return 'Cette séance n’est plus disponible dans les flux de cours. Recharge les créneaux de cette date.';
    case 'student-group':
      return 'L’étudiant sélectionné ne fait pas partie du groupe de cette séance.';
    case 'invalid':
      return 'Vérifie les champs du formulaire et sélectionne une séance et un étudiant compatibles.';
    default:
      return undefined;
  }
}

export default async function NewAdminAbsencePage(props: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const rawSearchParams = (await props.searchParams) ?? {};
  const parsedQuery = AdminAbsenceQuerySchema.safeParse(rawSearchParams);

  if (!parsedQuery.success) {
    redirect('/admin/absences/new?error=invalid');
  }

  const query = parsedQuery.data;
  let courses: CurrentCourse[] = [];
  let students: Student[] = [];

  if (query.courseDate) {
    [students, courses] = await Promise.all([
      fetchAdminAbsenceStudents(),
      fetchCourseOccurrencesForDate(query.courseDate),
    ]);
  }

  const courseGroups = new Set(courses.map((course) => course.groupName));
  const studentsWithCourses = students.filter((student) =>
    courseGroups.has(student.group),
  );
  const requestedCourse = courses.find(
    (course) => getCourseId(course) === query.courseOccurrenceId,
  );
  const selectedCourse =
    requestedCourse ?? (courses.length === 1 ? courses[0] : undefined);
  const selectableStudents = selectedCourse
    ? studentsWithCourses.filter(
        (student) => student.group === selectedCourse.groupName,
      )
    : [];
  const selectedStudent =
    selectableStudents.find((student) => student.id === query.studentId) ??
    (selectableStudents.length === 1 ? selectableStudents[0] : undefined);

  const errorMessage = getErrorMessage(query.error);
  const hasAvailableCourses = Boolean(query.courseDate && courses.length > 0);
  const resetSelectionHref = query.courseDate
    ? `/admin/absences/new?courseDate=${encodeURIComponent(query.courseDate)}`
    : '/admin/absences/new';

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-4 md:p-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Ajouter une absence</h1>
          <p className="mt-1 text-sm text-gray-600">
            Choisis une séance des flux de cours et un étudiant du groupe.
          </p>
        </div>
        <form action={logout}>
          <Button type="submit">Se déconnecter</Button>
        </form>
      </header>

      {errorMessage ? (
        <p className="rounded-md bg-red-50 p-4 text-sm" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <form method="get" className="space-y-4 rounded-md bg-gray-50 p-4">
        <label className="block text-sm font-medium">
          Date de la séance
          <input
            type="date"
            name="courseDate"
            required
            defaultValue={query.courseDate ?? ''}
            className="mt-1 block w-full rounded-md border border-gray-300 bg-white p-2"
          />
        </label>
        <Button type="submit">Afficher les créneaux</Button>
      </form>

      <form
        method="get"
        className="space-y-4 rounded-md border border-gray-200 p-4"
      >
        <input
          type="hidden"
          name="courseDate"
          value={query.courseDate ?? ''}
        />
        <p className="text-sm text-gray-600">
          Choisis un créneau pour afficher uniquement les élèves de son groupe.
          Si le créneau n’a qu’un seul élève, il sera présélectionné.
        </p>
        <label className="block text-sm font-medium">
          Créneau
          <select
            name="courseOccurrenceId"
            defaultValue={selectedCourse ? getCourseId(selectedCourse) : ''}
            disabled={!hasAvailableCourses || courses.length === 0}
            className="mt-1 block w-full rounded-md border border-gray-300 bg-white p-2 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500"
          >
            <option value="">Sélectionner un créneau</option>
            {courses.map((course) => (
              <option key={getCourseId(course)} value={getCourseId(course)}>
                {formatCourseTime(course)} — {course.title} — {course.groupName}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm font-medium">
          Étudiant
          <select
            name="studentId"
            defaultValue={selectedStudent?.id ?? ''}
            disabled={!selectedCourse || selectableStudents.length === 0}
            className="mt-1 block w-full rounded-md border border-gray-300 bg-white p-2 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500"
          >
            <option value="">Sélectionner un étudiant</option>
            {selectableStudents.map((student) => (
              <option key={student.id} value={student.id}>
                {student.name} — {student.group}
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {query.courseDate ? (
            <Link
              href={resetSelectionHref}
              className="text-sm text-blue-700 underline"
            >
              Réinitialiser les choix
            </Link>
          ) : (
            <span />
          )}
          <Button
            type="submit"
            disabled={!hasAvailableCourses}
            aria-disabled={!hasAvailableCourses}
          >
            Actualiser les choix
          </Button>
        </div>
      </form>

      {selectedCourse && selectableStudents.length === 0 ? (
        <p
          className="rounded-md bg-gray-50 p-4 text-sm text-gray-700"
          role="status"
        >
          Aucun élève n’est rattaché au groupe {selectedCourse.groupName}.
        </p>
      ) : null}

      {query.courseDate && courses.length === 0 ? (
        <p
          className="rounded-md bg-gray-50 p-4 text-sm text-gray-700"
          role="status"
        >
          Aucune séance disponible à cette date. Les week-ends et les dates sans
          cours ne permettent pas d’ajouter une absence.
        </p>
      ) : null}

      {selectedCourse && selectedStudent ? (
        <form
          action={createAdminAbsence}
          className="space-y-4 rounded-md border border-gray-200 p-4"
        >
          <input type="hidden" name="courseDate" value={query.courseDate} />
          <input
            type="hidden"
            name="courseOccurrenceId"
            value={getCourseId(selectedCourse)}
          />
          <input type="hidden" name="studentId" value={selectedStudent.id} />
          <p className="text-sm">
            <span className="font-medium">Séance :</span>{' '}
            {formatCourseTime(selectedCourse)} — {selectedCourse.title} —{' '}
            {selectedCourse.groupName}
            <br />
            <span className="font-medium">Étudiant :</span>{' '}
            {selectedStudent.name}
          </p>

          <label className="block text-sm font-medium">
            Statut initial
            <select
              name="status"
              defaultValue="ABSENT"
              className="mt-1 block w-full rounded-md border border-gray-300 bg-white p-2"
            >
              <option value="ABSENT">ABSENT</option>
              <option value="RETARD">RETARD</option>
              <option value="JUSTIFIE">JUSTIFIÉ</option>
            </select>
          </label>

          <label className="block text-sm font-medium">
            Texte justificatif (facultatif)
            <textarea
              name="note"
              maxLength={1000}
              className="mt-1 block min-h-24 w-full rounded-md border border-gray-300 p-2"
            />
          </label>

          <div className="flex justify-end gap-3">
            <Link
              href="/admin"
              className="flex h-10 items-center rounded-lg bg-gray-100 px-4 text-sm font-medium text-gray-700 hover:bg-gray-200"
            >
              Annuler
            </Link>
            <Button type="submit">Ajouter l’absence</Button>
          </div>
        </form>
      ) : null}
    </main>
  );
}
