import type { NextAuthConfig } from 'next-auth';
 
export const authConfig = {
  session: {
    strategy: 'jwt',
    maxAge: 7 * 24 * 60 * 60,
  },
  pages: {
    signIn: '/login',
  },
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user;
      const isOnAttendancePage = nextUrl.pathname.startsWith('/saisie-absences');
      const isOnLoginPage = nextUrl.pathname.startsWith('/login');

      if (isOnAttendancePage && !isLoggedIn) {
        return false;
      }

      if (isLoggedIn && isOnLoginPage) {
        return Response.redirect(new URL('/saisie-absences', nextUrl));
      }

      return true;
    },
  },
  providers: [], // Add providers with an empty array for now
} satisfies NextAuthConfig;