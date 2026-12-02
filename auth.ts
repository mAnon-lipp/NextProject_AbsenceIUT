import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { authConfig } from './auth.config';
import { z } from 'zod';
import type { TeacherIdentity } from '@/app/lib/types';
import { queryRows } from '@/app/lib/db';
 
async function getTeacher(email: string): Promise<TeacherIdentity | undefined> {
  try {
    const teachers = await queryRows<TeacherIdentity>(
      `SELECT id::text AS id, nom_prenom AS name, email
       FROM prof
       WHERE LOWER(email) = LOWER($1)`,
      [email],
    );
    return teachers[0];
  } catch (error) {
    console.error('Failed to fetch teacher:', error);
    throw new Error('Failed to fetch teacher.');
  }
}
 
export const { auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      async authorize(credentials) {
        const parsedCredentials = z
          .object({ email: z.string().trim().email() })
          .safeParse(credentials);

        if (!parsedCredentials.success) {
          return null;
        }

        return (await getTeacher(parsedCredentials.data.email)) ?? null;
      },
    }),
  ],
});