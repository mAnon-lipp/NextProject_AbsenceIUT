export type TeacherIdentity = {
  id: string;
  name: string;
  email: string;
};

export type UserRole = 'teacher' | 'student';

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
