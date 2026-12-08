import { auth } from '@/auth';
import { redirect } from 'next/navigation';

export default async function HomePage() {
  const session = await auth();
  const role = session?.user?.role;

  if (role === 'admin') {
    redirect('/admin');
  }
  if (role === 'teacher') {
    redirect('/saisie-absences');
  }
  if (role === 'student') {
    redirect('/connexion-etudiant');
  }

  redirect('/login');
}
