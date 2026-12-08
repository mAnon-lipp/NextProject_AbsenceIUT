import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { authConfig } from './auth.config';
import { z } from 'zod';
import { consumeMagicLink } from '@/app/lib/magic-link';
import { findStudentByEmail } from '@/app/lib/attendance-data';
import { parseStudentEmail } from '@/app/lib/student-identity';

export const { auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      async authorize(credentials) {
        const parsedCredentials = z
          .object({
            token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
          })
          .safeParse(credentials);

        if (!parsedCredentials.success) {
          return null;
        }

        const teacher = await consumeMagicLink(parsedCredentials.data.token);

        return teacher ? { ...teacher, role: 'teacher' as const } : null;
      },
    }),
    Credentials({
      id: 'student-credentials',
      name: 'Student email',
      async authorize(credentials) {
        const email = parseStudentEmail(credentials?.email);

        if (!email) {
          return null;
        }

        const resolution = await findStudentByEmail(email);

        if (resolution.status !== 'found') {
          return null;
        }

        return {
          id: resolution.student.id,
          name: resolution.student.name,
          email,
          role: 'student' as const,
        };
      },
    }),
  ],
});
