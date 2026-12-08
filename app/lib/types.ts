export type StaffIdentity = {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
};

export type StaffRole = 'teacher' | 'admin';
export type UserRole = StaffRole | 'student';

export type Student = {
  id: string;
  name: string;
  group: string;
};

export type CurrentCourse = {
  courseKey: string;
  title: string;
  groupName: string;
  startsAt: Date;
  endsAt: Date;
};

export type CurrentClass = CurrentCourse & {
  students: Student[];
};

export type AbsenceStatus = 'ABSENT' | 'RETARD' | 'JUSTIFIE';
