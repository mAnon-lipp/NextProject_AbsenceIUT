import { createAdminAbsence, logout } from '@/app/lib/actions';
import { requireAdmin } from '@/app/lib/admin-auth';
import { fetchAdminAbsenceStudents } from '@/app/lib/admin-absence-data';
import {
  createCourseOccurrenceSelectionId,
  fetchAvailableCourseDatesForMonth,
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

const CalendarMonthSchema = z
  .string()
  .regex(/^\d{4}-\d{2}$/)
  .refine((value) => {
    const [year, month] = value.split('-').map(Number);
    const parsedMonth = new Date(Date.UTC(year, month - 1, 1));
    return month >= 1 && month <= 12 && parsedMonth.toISOString().slice(0, 7) === value;
  });

const AdminAbsenceQuerySchema = z.object({
  step: z.enum(['date', 'courses', 'students']).optional(),
  calendarMonth: z.preprocess(
    (value) => (value === '' ? undefined : value),
    CalendarMonthSchema.optional(),
  ),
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

function getCurrentParisMonthKey(): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const year = parts.find(({ type }) => type === 'year')?.value;
  const month = parts.find(({ type }) => type === 'month')?.value;

  if (!year || !month) {
    throw new Error('Unable to determine the current Paris month.');
  }

  return `${year.padStart(4, '0')}-${month}`;
}

function getAdjacentMonth(monthKey: string, offset: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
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
  const calendarMonth =
    query.calendarMonth ??
    query.courseDate?.slice(0, 7) ??
    getCurrentParisMonthKey();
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
  const availableCourseDates =
    step === 'date'
      ? await fetchAvailableCourseDatesForMonth(calendarMonth)
      : [];
  const availableCourseDateSet = new Set(availableCourseDates);
  const [calendarYear, calendarMonthNumber] = calendarMonth
    .split('-')
    .map(Number);
  const firstDayOffset =
    (new Date(Date.UTC(calendarYear, calendarMonthNumber - 1, 1)).getUTCDay() +
      6) %
    7;
  const daysInCalendarMonth = new Date(
    Date.UTC(calendarYear, calendarMonthNumber, 0),
  ).getUTCDate();
  const calendarMonthLabel = new Intl.DateTimeFormat('fr-FR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(calendarYear, calendarMonthNumber - 1, 15, 12)));
  const previousMonth = getAdjacentMonth(calendarMonth, -1);
  const nextMonth = getAdjacentMonth(calendarMonth, 1);
  const changeDateHref = query.courseDate
    ? `/admin/absences/new?step=date&calendarMonth=${query.courseDate.slice(0, 7)}&courseDate=${encodeURIComponent(query.courseDate)}`
    : `/admin/absences/new?step=date&calendarMonth=${calendarMonth}`;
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
        <section className="space-y-4 rounded-md bg-gray-50 p-4">
          <div className="flex items-center justify-between gap-4">
            <Link
              href={`/admin/absences/new?step=date&calendarMonth=${previousMonth}`}
              prefetch={false}
              aria-label="Mois précédent"
              className="rounded-md px-3 py-2 text-sm font-medium text-blue-700 hover:bg-white"
            >
              Mois précédent
            </Link>
            <h2 className="text-lg font-semibold capitalize">
              {calendarMonthLabel}
            </h2>
            <Link
              href={`/admin/absences/new?step=date&calendarMonth=${nextMonth}`}
              prefetch={false}
              aria-label="Mois suivant"
              className="rounded-md px-3 py-2 text-sm font-medium text-blue-700 hover:bg-white"
            >
              Mois suivant
            </Link>
          </div>

          <form method="get" className="space-y-4">
            <input type="hidden" name="step" value="courses" />
            <fieldset>
              <legend className="mb-3 text-sm font-medium">
                Choisis une date avec au moins un créneau.
              </legend>
              <div className="grid grid-cols-7 gap-1 text-center">
                {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(
                  (weekday) => (
                    <span
                      key={weekday}
                      className="py-2 text-xs font-medium text-gray-500"
                    >
                      {weekday}
                    </span>
                  ),
                )}
                {Array.from({ length: firstDayOffset }, (_, index) => (
                  <span key={`empty-${index}`} aria-hidden="true" />
                ))}
                {Array.from({ length: daysInCalendarMonth }, (_, index) => {
                  const day = index + 1;
                  const dateKey = `${calendarMonth}-${String(day).padStart(2, '0')}`;
                  const isAvailable = availableCourseDateSet.has(dateKey);
                  const weekday = new Date(
                    Date.UTC(calendarYear, calendarMonthNumber - 1, day),
                  ).getUTCDay();
                  const isWeekend = weekday === 0 || weekday === 6;

                  if (!isAvailable || isWeekend) {
                    return (
                      <span
                        key={dateKey}
                        aria-disabled="true"
                        className="flex aspect-square items-center justify-center rounded-md bg-gray-100 text-sm text-gray-400"
                      >
                        {day}
                      </span>
                    );
                  }

                  const accessibleDate = new Intl.DateTimeFormat('fr-FR', {
                    dateStyle: 'full',
                    timeZone: 'UTC',
                  }).format(new Date(Date.UTC(calendarYear, calendarMonthNumber - 1, day, 12)));

                  return (
                    <label
                      key={dateKey}
                      className="cursor-pointer"
                      title={accessibleDate}
                    >
                      <input
                        type="radio"
                        name="courseDate"
                        value={dateKey}
                        required
                        defaultChecked={query.courseDate === dateKey}
                        aria-label={accessibleDate}
                        className="peer sr-only"
                      />
                      <span className="flex aspect-square items-center justify-center rounded-md border border-gray-200 bg-white text-sm hover:bg-blue-50 peer-checked:border-blue-600 peer-checked:bg-blue-600 peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-600">
                        {day}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            {availableCourseDates.length === 0 ? (
              <p className="text-sm text-gray-600" role="status">
                Aucun créneau n’est disponible ce mois-ci.
              </p>
            ) : null}
            <Button
              type="submit"
              disabled={availableCourseDates.length === 0}
              aria-disabled={availableCourseDates.length === 0}
            >
              Rechercher les créneaux
            </Button>
          </form>
        </section>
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
