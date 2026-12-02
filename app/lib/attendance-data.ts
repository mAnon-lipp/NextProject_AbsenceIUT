import 'server-only';

import type { CurrentClass, Student } from './types';
import { fetchCurrentCoursesForTeacher } from './schedule';
import { queryRows } from './db';

export async function fetchCurrentClasses(
  teacherEmail: string,
): Promise<CurrentClass[]> {
  const courses = await fetchCurrentCoursesForTeacher(teacherEmail);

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
