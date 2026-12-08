import 'server-only';

import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { db } from './db';
import type { StaffRole } from './types';

export async function requireAdmin() {
  const session = await auth();
  if (!session?.user) {
    redirect('/login');
  }

  const sessionRole = session.user.role;
  let currentRole: StaffRole | undefined;

  if (sessionRole === 'teacher' || sessionRole === 'admin') {
    const result = await db.query<{ role: StaffRole }>(
      `SELECT role
       FROM public.prof
       WHERE id::text = $1
         AND role IN ('teacher', 'admin')`,
      [session.user.id],
    );
    currentRole = result.rows[0]?.role;
  }

  if (currentRole !== 'admin') {
    if (sessionRole === 'admin') {
      redirect('/session-role-updated');
    }

    const role = currentRole ?? sessionRole;
    redirect(
      role === 'teacher'
        ? '/saisie-absences'
        : role === 'student'
          ? '/connexion-etudiant'
          : '/login',
    );
  }

  return session.user;
}
