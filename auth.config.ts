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
    jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.role = user.role;
      }

      return token;
    },
    session({ session, token }) {
      if (token.sub) {
        session.user.id = token.sub;
      }
      if (token.role === 'teacher' || token.role === 'student') {
        session.user.role = token.role;
      }

      return session;
    },
    authorized({ auth, request: { nextUrl } }) {
      const role = auth?.user?.role;
      const isTeacherPage = nextUrl.pathname.startsWith('/saisie-absences');
      const isOnLoginPage = nextUrl.pathname.startsWith('/login');
      const isStudentPage = nextUrl.pathname.startsWith('/predeclaration');

      if (isTeacherPage) {
        if (role === 'teacher') {
          return true;
        }
        if (role === 'student') {
          return Response.redirect(new URL('/connexion-etudiant', nextUrl));
        }
        return false;
      }

      if (isStudentPage) {
        if (role === 'student') {
          return true;
        }
        if (role === 'teacher') {
          return Response.redirect(new URL('/saisie-absences', nextUrl));
        }
        return Response.redirect(new URL('/connexion-etudiant', nextUrl));
      }

      if (nextUrl.pathname === '/login' && role === 'teacher') {
        return Response.redirect(new URL('/saisie-absences', nextUrl));
      }

      if (nextUrl.pathname === '/login' && role === 'student') {
        return Response.redirect(new URL('/connexion-etudiant', nextUrl));
      }

      if (nextUrl.pathname === '/connexion-etudiant' && role === 'teacher') {
        return Response.redirect(new URL('/saisie-absences', nextUrl));
      }

      return true;
    },
  },
  providers: [], // Add providers with an empty array for now
} satisfies NextAuthConfig;