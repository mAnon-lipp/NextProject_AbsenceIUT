import 'server-only';

import type { CurrentClass, CurrentCourse, Student } from './types';
import {
  fetchCurrentCoursesForTeacher,
  fetchTomorrowCoursesForGroup,
  type TomorrowCoursesResult,
} from './schedule';
import { queryRows } from './db';
import {
  parseStudentEmail,
  resolveStudentByEmail,
  type StudentEmailResolution,
} from './student-identity';

export type StudentTomorrowCoursesResult =
  | {
      status: 'invalid-email' | 'not-found' | 'ambiguous';
      courses: CurrentCourse[];
    }
  | {
      status: TomorrowCoursesResult['status'];
      student: Student;
      courses: CurrentCourse[];
    };

export type PendingPredeclaration = {
  predeclarationId: string;
  studentName: string;
  courseTitle: string;
  groupName: string;
  startsAt: Date;
  endsAt: Date;
  motif: string;
};

export async function findStudentByEmail(
  submittedEmail: unknown,
): Promise<StudentEmailResolution> {
  const email = parseStudentEmail(submittedEmail);

  if (!email) {
    return { status: 'invalid-email' };
  }

  const students = await queryRows<Student>(
    `SELECT e.id::text AS id, e.nom_prenom AS name,
            g.groupe AS "group"
     FROM eleve e
     JOIN groupe g ON g.id = e.groupe_id
     ORDER BY e.id`,
  );

  return resolveStudentByEmail(email, students);
}

export async function fetchTomorrowCoursesForStudent(
  submittedEmail: unknown,
  now: Date = new Date(),
): Promise<StudentTomorrowCoursesResult> {
  const identity = await findStudentByEmail(submittedEmail);

  if (identity.status !== 'found') {
    return { status: identity.status, courses: [] };
  }

  const schedule = await fetchTomorrowCoursesForGroup(
    identity.student.group,
    now,
  );

  return { ...schedule, student: identity.student };
}

export async function fetchPendingPredeclarationsForCourses(
  courses: Pick<CurrentCourse, 'courseKey' | 'groupName'>[],
): Promise<PendingPredeclaration[]> {
  const uniqueCourses = [
    ...new Map(
      courses.map((course) => [
        JSON.stringify([course.courseKey, course.groupName]),
        course,
      ]),
    ).values(),
  ];

  if (uniqueCourses.length === 0) {
    return [];
  }

  const courseConditions = uniqueCourses
    .map(
      (_, index) =>
        `(p.course_key = $${index * 2 + 2} AND p.groupe = $${index * 2 + 3})`,
    )
    .join(' OR ');
  const values = [
    'A_CONFIRMER',
    ...uniqueCourses.flatMap((course) => [course.courseKey, course.groupName]),
  ];

  return queryRows<PendingPredeclaration>(
    `SELECT p.id::text AS "predeclarationId",
            e.nom_prenom AS "studentName",
            p.course_title AS "courseTitle",
            p.groupe AS "groupName",
            p.starts_at AS "startsAt",
            p.ends_at AS "endsAt",
            p.motif
     FROM public.predeclaration_absence p
     JOIN public.eleve e ON e.id = p.eleve_id
     JOIN public.groupe g
       ON g.id = e.groupe_id AND g.groupe = p.groupe
     WHERE p.statut = $1 AND (${courseConditions})
     ORDER BY p.starts_at, e.nom_prenom`,
    values,
  );
}

export async function fetchCurrentClasses(
  teacherEmail: string,
  options: { includeUpcoming?: boolean } = {},
): Promise<CurrentClass[]> {
  const courses = await fetchCurrentCoursesForTeacher(teacherEmail, options);

  return Promise.all(
    courses.map(async (course) => {
      const students = await queryRows<Student>(
        `SELECT e.id::text AS id, e.nom_prenom AS name,
                g.groupe AS "group"
         FROM eleve e
         JOIN groupe g ON g.id = e.groupe_id
         WHERE g.groupe = $1
         ORDER BY e.nom_prenom`,
        [course.groupName],
      );

      return { ...course, students };
    }),
  );
}
