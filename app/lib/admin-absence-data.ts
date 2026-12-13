import 'server-only';

import { queryRows } from './db';
import { ABSENCE_NOTIFICATION_BASE_AT } from './absence-notification-sql';
import type { AbsenceStatus, Student } from './types';

export type AdminAbsenceState =
  | 'EN_ATTENTE'
  | 'NON_JUSTIFIEE'
  | 'JUSTIFIEE';

export type AdminAbsenceFilters = {
  semester?: 'S1' | 'S2';
  studentName?: string;
  resource?: string;
  state?: AdminAbsenceState;
  page: number;
};

export type AdminAbsenceRow = {
  id: string;
  studentName: string;
  status: AbsenceStatus;
  state: AdminAbsenceState;
  resource: string | null;
  groupName: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  createdAt: Date;
  actions: AdminAbsenceAction[];
};

export type AdminAbsenceAction = {
  actionType: 'CREATED' | 'STATUS_CHANGED';
  previousStatus: AbsenceStatus | null;
  newStatus: AbsenceStatus;
  note: string | null;
  createdAt: Date;
  actorName: string;
};

const PAGE_SIZE = 30;
const OCCURRENCE_AT =
  "COALESCE(a.starts_at, a.created_at AT TIME ZONE 'UTC')";
const DEADLINE_AT = ABSENCE_NOTIFICATION_BASE_AT;
const STATE_EXPRESSION = `CASE
  WHEN a.statut = 'JUSTIFIE' THEN 'JUSTIFIEE'
  WHEN ${DEADLINE_AT} <= now() - INTERVAL '48 hours' THEN 'NON_JUSTIFIEE'
  ELSE 'EN_ATTENTE'
END`;

function getCurrentAcademicYearStart(): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(new Date());
  const year = Number(parts.find(({ type }) => type === 'year')?.value);
  const month = Number(parts.find(({ type }) => type === 'month')?.value);

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    throw new Error('Unable to determine the current academic year.');
  }

  return month >= 9 ? year : year - 1;
}

export async function fetchAdminAbsences(
  filters: AdminAbsenceFilters,
): Promise<{ rows: AdminAbsenceRow[]; total: number }> {
  const conditions: string[] = [];
  const values: (string | number)[] = [];

  function addCondition(
    condition: (parameter: string) => string,
    value: string | number,
  ) {
    values.push(value);
    conditions.push(condition(`$${values.length}`));
  }

  if (filters.semester) {
    const academicYearStart = getCurrentAcademicYearStart();
    const startDate =
      filters.semester === 'S1'
        ? `${academicYearStart}-09-01`
        : `${academicYearStart + 1}-01-01`;
    const endDate =
      filters.semester === 'S1'
        ? `${academicYearStart + 1}-01-01`
        : `${academicYearStart + 1}-07-01`;

    addCondition(
      (parameter) =>
        `${OCCURRENCE_AT} >= ${parameter}::date::timestamp AT TIME ZONE 'Europe/Paris'`,
      startDate,
    );
    addCondition(
      (parameter) =>
        `${OCCURRENCE_AT} < ${parameter}::date::timestamp AT TIME ZONE 'Europe/Paris'`,
      endDate,
    );
  }

  if (filters.studentName) {
    addCondition(
      (parameter) => `e.nom_prenom ILIKE ${parameter}`,
      `%${filters.studentName}%`,
    );
  }

  if (filters.resource) {
    addCondition(
      (parameter) => `a.course_title ILIKE ${parameter}`,
      `%${filters.resource}%`,
    );
  }

  if (filters.state) {
    addCondition(
      (parameter) => `${STATE_EXPRESSION} = ${parameter}`,
      filters.state,
    );
  }

  const whereSql =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const fromSql = `FROM public.absence a
    JOIN public.eleve e ON e.id = a.eleve_id`;
  const countRows = await queryRows<{ total: number }>(
    `SELECT COUNT(*)::int AS total ${fromSql} ${whereSql}`,
    values,
  );

  const page = Math.max(1, filters.page);
  values.push(PAGE_SIZE, (page - 1) * PAGE_SIZE);
  const rows = await queryRows<Omit<AdminAbsenceRow, 'actions'>>(
    `SELECT a.id::text AS id,
            e.nom_prenom AS "studentName",
            a.statut AS status,
            ${STATE_EXPRESSION} AS state,
            a.course_title AS resource,
            a.groupe AS "groupName",
            a.starts_at AS "startsAt",
            a.ends_at AS "endsAt",
            a.created_at AT TIME ZONE 'UTC' AS "createdAt"
     ${fromSql}
     ${whereSql}
     ORDER BY ${OCCURRENCE_AT} DESC NULLS LAST, a.id DESC
     LIMIT $${values.length - 1}
     OFFSET $${values.length}`,
    values,
  );

  if (rows.length === 0) {
    return { rows: [], total: countRows[0]?.total ?? 0 };
  }

  const actionPlaceholders = rows.map((_, index) => `$${index + 1}`).join(', ');
  const actions = await queryRows<{
    absenceId: string;
    actionType: 'CREATED' | 'STATUS_CHANGED';
    previousStatus: AbsenceStatus | null;
    newStatus: AbsenceStatus;
    note: string | null;
    createdAt: Date;
    actorName: string;
  }>(
    `SELECT aa.absence_id::text AS "absenceId",
            aa.action_type AS "actionType",
            aa.previous_status AS "previousStatus",
            aa.new_status AS "newStatus",
            aa.note,
            aa.created_at AS "createdAt",
            p.nom_prenom AS "actorName"
     FROM public.absence_admin_action aa
     JOIN public.prof p ON p.id = aa.actor_prof_id
     WHERE aa.absence_id IN (${actionPlaceholders})
     ORDER BY aa.created_at, aa.id`,
    rows.map(({ id }) => id),
  );
  const actionsByAbsenceId = new Map<string, AdminAbsenceAction[]>();

  for (const action of actions) {
    const absenceActions = actionsByAbsenceId.get(action.absenceId) ?? [];
    absenceActions.push({
      actionType: action.actionType,
      previousStatus: action.previousStatus,
      newStatus: action.newStatus,
      note: action.note,
      createdAt: action.createdAt,
      actorName: action.actorName,
    });
    actionsByAbsenceId.set(action.absenceId, absenceActions);
  }

  return {
    rows: rows.map((row) => ({
      ...row,
      actions: actionsByAbsenceId.get(row.id) ?? [],
    })),
    total: countRows[0]?.total ?? 0,
  };
}

export async function fetchAdminAbsenceStudents(): Promise<Student[]> {
  return queryRows<Student>(
    `SELECT e.id::text AS id, e.nom_prenom AS name,
            g.groupe AS "group"
     FROM public.eleve e
     JOIN public.groupe g ON g.id = e.groupe_id
     ORDER BY e.nom_prenom`,
  );
}

export async function fetchAdminAbsenceSummary(
  absenceId: string,
): Promise<{ studentName: string; resource: string | null } | undefined> {
  const rows = await queryRows<{
    studentName: string;
    resource: string | null;
  }>(
    `SELECT e.nom_prenom AS "studentName",
            a.course_title AS resource
     FROM public.absence a
     JOIN public.eleve e ON e.id = a.eleve_id
     WHERE a.id::text = $1`,
    [absenceId],
  );

  return rows[0];
}
