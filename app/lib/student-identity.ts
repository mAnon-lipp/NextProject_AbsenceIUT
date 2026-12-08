import 'server-only';

import { z } from 'zod';
import type { Student } from './types';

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

function normalizeEmailPart(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr-FR')
    .replace(/[^a-z0-9]/g, '');
}

function getStudentEmail(name: string): string | null {
  const fullName = name.trim();
  const caMarker = /(?:^|\s)-\s*CA(?=\s|$)/i.exec(fullName);
  let surname: string;
  let firstNames: string;

  if (caMarker) {
    surname = fullName.slice(0, caMarker.index).trim();
    firstNames = fullName.slice(caMarker.index + caMarker[0].length).trim();
  } else {
    const firstSpace = fullName.search(/\s/);
    if (firstSpace < 1) {
      return null;
    }

    surname = fullName.slice(0, firstSpace);
    firstNames = fullName.slice(firstSpace).trim();
  }

  const normalizedSurname = normalizeEmailPart(surname);
  const normalizedFirstNames = normalizeEmailPart(firstNames);

  if (!normalizedSurname || !normalizedFirstNames) {
    return null;
  }

  return `${normalizedFirstNames}.${normalizedSurname}${STUDENT_EMAIL_DOMAIN}`;
}

export function resolveStudentByEmail(
  submittedEmail: unknown,
  students: readonly Student[],
): StudentEmailResolution {
  const parsedEmail = parseStudentEmail(submittedEmail);

  if (!parsedEmail) {
    return { status: 'invalid-email' };
  }

  const matches = students.filter(
    (student) => getStudentEmail(student.name) === parsedEmail,
  );

  if (matches.length === 0) {
    return { status: 'not-found' };
  }

  if (matches.length > 1) {
    return { status: 'ambiguous' };
  }

  return { status: 'found', student: matches[0] };
}
