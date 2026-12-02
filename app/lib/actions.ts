'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { auth, signIn, signOut } from '@/auth';
import { AuthError } from 'next-auth';
import { db } from './db';
import { fetchCurrentClasses } from './attendance-data';

const CreateAbsenceSchema = z.object({
  studentId: z.coerce.number().int().positive(),
  status: z.enum(['ABSENT', 'RETARD', 'JUSTIFIE']),
  motif: z.string().max(255).nullable(),
});

async function requireTeacherEmail(): Promise<string> {
  const session = await auth();
  const parsedEmail = z.string().email().safeParse(session?.user?.email);

  if (!parsedEmail.success) {
    throw new Error('Unauthorized');
  }

  return parsedEmail.data;
}

export async function createAbsence(formData: FormData): Promise<void> {
  const teacherEmail = await requireTeacherEmail();

  const values = CreateAbsenceSchema.parse({
    studentId: formData.get('studentId'),
    status: formData.get('status'),
    motif: formData.get('motif') || null,
  });

  const currentClasses = await fetchCurrentClasses(teacherEmail);
  if (currentClasses.length === 0) {
    throw new Error('The teacher has no current course.');
  }

  const studentIsInCurrentClass = await Promise.all(
    currentClasses.map(async (currentClass) => {
      const students = await db.query(
        `SELECT 1
         FROM eleve e
         JOIN groupe g ON g.id = e.groupe_id
         WHERE e.id = $1 AND g.groupe = $2`,
        [values.studentId, currentClass.groupName],
      );
      return students.rows.length > 0;
    }),
  );

  if (!studentIsInCurrentClass.some(Boolean)) {
    throw new Error("The selected student is not in the teacher's current class.");
  }

  try {
    await db.query(
      'INSERT INTO absence (eleve_id, statut, motif) VALUES ($1, $2, $3)',
      [values.studentId, values.status, values.motif],
    );
  } catch (error) {
    console.error('Database Error:', error);
    throw new Error('Database Error: Failed to create absence.', { cause: error });
  }

  revalidatePath('/saisie-absences');
  redirect('/saisie-absences');
}

export async function authenticate(formData: FormData): Promise<void> {
  const parsedCredentials = z
    .object({
      email: z.string().trim().email(),
    })
    .safeParse({
      email: formData.get('email'),
    });

  if (!parsedCredentials.success) {
    redirect('/login?error=credentials');
  }

  try {
    await signIn('credentials', {
      ...parsedCredentials.data,
      redirectTo: '/saisie-absences',
    });
  } catch (error) {
    if (error instanceof AuthError) {
      redirect(
        error.type === 'CredentialsSignin'
          ? '/login?error=credentials'
          : '/login?error=auth',
      );
    }
    throw error;
  }
}

export async function logout(): Promise<void> {
  const session = await auth();
  if (!session?.user) {
    throw new Error('Unauthorized');
  }

  await signOut({ redirectTo: '/login' });
}
