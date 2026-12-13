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
  step: z.enum(['date', 'courses', 'students']).optional(),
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
    .enum(['invalid', 'course-unavailable', 'student-group', 'duplicate'])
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
  error:
    | 'invalid'
    | 'course-unavailable'
    | 'student-group'
    | 'duplicate'
    | undefined,
): string | undefined {
  switch (error) {
    case 'course-unavailable':
      return 'Cette séance n’est plus disponible dans les flux de cours. Recharge les créneaux de cette date.';
    case 'student-group':
      return 'L’étudiant sélectionné ne fait pas partie du groupe de cette séance.';
    case 'duplicate':
      return 'Une absence existe déjà pour cet élève et ce créneau. Vérifie l’absence existante avant de réessayer.';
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
  const step =
    query.step ??
    (query.courseOccurrenceId
      ? 'students'
      : query.courseDate
        ? 'courses'
        : 'date');

  if (
    (step === 'courses' && !query.courseDate) ||
    (step === 'students' &&
      (!query.courseDate || !query.courseOccurrenceId))
  ) {
    redirect('/admin/absences/new?error=invalid');
  }

  let courses: CurrentCourse[] = [];
  let students: Student[] = [];

  if (query.courseDate && step !== 'date') {
    courses = await fetchCourseOccurrencesForDate(query.courseDate);
  }

  const requestedCourse =
    step === 'students'
      ? courses.find(
          (course) => getCourseId(course) === query.courseOccurrenceId,
        )
      : undefined;
  if (step === 'students' && !requestedCourse) {
    const courseDate = query.courseDate;
    if (!courseDate) {
      redirect('/admin/absences/new?error=invalid');
    }
    redirect(
      `/admin/absences/new?step=courses&courseDate=${encodeURIComponent(courseDate)}&error=course-unavailable`,
    );
  }

  if (requestedCourse) {
    students = await fetchAdminAbsenceStudents();
  }

  const selectableStudents = requestedCourse
    ? students.filter((student) => student.group === requestedCourse.groupName)
    : [];
  const selectedStudentId = selectableStudents.some(
    (student) => student.id === query.studentId,
  )
    ? query.studentId
    : '';

  const errorMessage = getErrorMessage(query.error);
  const changeDateHref = query.courseDate
    ? `/admin/absences/new?step=date&courseDate=${encodeURIComponent(query.courseDate)}`
    : '/admin/absences/new?step=date';
  const changeCourseHref = query.courseDate
    ? `/admin/absences/new?step=courses&courseDate=${encodeURIComponent(query.courseDate)}`
    : '/admin/absences/new?step=date';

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

      {step === 'date' ? (
        <form method="get" className="space-y-4 rounded-md bg-gray-50 p-4">
          <input type="hidden" name="step" value="courses" />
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
          <Button type="submit">Rechercher les créneaux</Button>
        </form>
      ) : null}

      {step === 'courses' && query.courseDate ? (
        <section className="space-y-4 rounded-md border border-gray-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              Créneaux du{' '}
              <span className="font-medium">{query.courseDate}</span>
            </p>
            <Link
              href={changeDateHref}
              prefetch={false}
              className="text-sm text-blue-700 underline"
            >
              Modifier la date
            </Link>
          </div>

          {courses.length === 0 ? (
            <p
              className="rounded-md bg-gray-50 p-4 text-sm text-gray-700"
              role="status"
            >
              Aucune séance disponible à cette date. Les week-ends et les dates
              sans cours ne permettent pas d’ajouter une absence.
            </p>
          ) : (
            <form method="get" className="space-y-4">
              <input type="hidden" name="step" value="students" />
              <input
                type="hidden"
                name="courseDate"
                value={query.courseDate}
              />
              <label className="block text-sm font-medium">
                Créneau
                <select
                  name="courseOccurrenceId"
                  required
                  defaultValue=""
                  className="mt-1 block w-full rounded-md border border-gray-300 bg-white p-2"
                >
                  <option value="">Sélectionner un créneau</option>
                  {courses.map((course) => (
                    <option
                      key={getCourseId(course)}
                      value={getCourseId(course)}
                    >
                      {formatCourseTime(course)} — {course.title} —{' '}
                      {course.groupName}
                    </option>
                  ))}
                </select>
              </label>
              <Button type="submit">Rechercher les élèves</Button>
            </form>
          )}
        </section>
      ) : null}

      {step === 'students' && requestedCourse ? (
        <section className="space-y-4 rounded-md border border-gray-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              <span className="font-medium">Créneau :</span>{' '}
              {formatCourseTime(requestedCourse)} — {requestedCourse.title} —{' '}
              {requestedCourse.groupName}
            </p>
            <div className="flex gap-4">
              <Link
                href={changeCourseHref}
                prefetch={false}
                className="text-sm text-blue-700 underline"
              >
                Modifier le créneau
              </Link>
              <Link
                href={changeDateHref}
                prefetch={false}
                className="text-sm text-blue-700 underline"
              >
                Modifier la date
              </Link>
            </div>
          </div>

          {selectableStudents.length === 0 ? (
            <p
              className="rounded-md bg-gray-50 p-4 text-sm text-gray-700"
              role="status"
            >
              Aucun élève n’est rattaché au groupe {requestedCourse.groupName}.
            </p>
          ) : (
            <form
              action={createAdminAbsence}
              className="space-y-4 border-t border-gray-200 pt-4"
            >
              <input type="hidden" name="courseDate" value={query.courseDate} />
              <input
                type="hidden"
                name="courseOccurrenceId"
                value={getCourseId(requestedCourse)}
              />
              <label className="block text-sm font-medium">
                Étudiant
                <select
                  name="studentId"
                  required
                  defaultValue={selectedStudentId}
                  className="mt-1 block w-full rounded-md border border-gray-300 bg-white p-2"
                >
                  <option value="">Sélectionner un étudiant</option>
                  {selectableStudents.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.name} — {student.group}
                    </option>
                  ))}
                </select>
              </label>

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
                  prefetch={false}
                  className="flex h-10 items-center rounded-lg bg-gray-100 px-4 text-sm font-medium text-gray-700 hover:bg-gray-200"
                >
                  Annuler
                </Link>
                <Button type="submit">
                  Valider le choix et ajouter l’absence
                </Button>
              </div>
            </form>
          )}
        </section>
      ) : null}
    </main>
  );
}
