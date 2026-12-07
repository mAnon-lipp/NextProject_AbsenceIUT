import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { authConfig } from './auth.config';
import { z } from 'zod';
import { consumeMagicLink } from '@/app/lib/magic-link';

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

        return (await consumeMagicLink(parsedCredentials.data.token)) ?? null;
      },
    }),
  ],
});