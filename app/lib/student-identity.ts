import 'server-only';

import { z } from 'zod';
import type { Student } from './types';
import { getStudentEmailAddress } from './student-email-address';

const STUDENT_EMAIL_DOMAIN = '@etu.unilim.fr';

const StudentEmailSchema = z
  .string()
  .trim()
  .email()
  .transform((email) => email.toLocaleLowerCase('fr-FR'))
  .refine((email) => email.endsWith(STUDENT_EMAIL_DOMAIN));

export function parseStudentEmail(value: unknown): string | null {
  const parsedEmail = StudentEmailSchema.safeParse(value);
  return parsedEmail.success ? parsedEmail.data : null;
}

export type StudentEmailResolution =
  | { status: 'found'; student: Student }
  | { status: 'not-found' }
  | { status: 'ambiguous' }
  | { status: 'invalid-email' };

export function resolveStudentByEmail(
  submittedEmail: unknown,
  students: readonly Student[],
): StudentEmailResolution {
  const parsedEmail = parseStudentEmail(submittedEmail);

  if (!parsedEmail) {
    return { status: 'invalid-email' };
  }

  const matches = students.filter(
    (student) => getStudentEmailAddress(student.name) === parsedEmail,
  );

  if (matches.length === 0) {
    return { status: 'not-found' };
  }

  if (matches.length > 1) {
    return { status: 'ambiguous' };
  }

  return { status: 'found', student: matches[0] };
}
