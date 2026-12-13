import 'server-only';

import { createHash } from 'node:crypto';
import ICAL from 'ical.js';
import { z } from 'zod';
import { queryRows } from './db';
import type { CurrentCourse } from './types';

const feedVariables = [
  ['ICS_MMI1_URL', process.env.ICS_MMI1_URL],
  ['ICS_MMI2_URL', process.env.ICS_MMI2_URL],
  ['ICS_MMI3_URL', process.env.ICS_MMI3_URL],
] as const;

export type TomorrowCoursesResult =
  | { status: 'before-access-time'; courses: CurrentCourse[] }
  | { status: 'group-not-found'; courses: CurrentCourse[] }
  | { status: 'available'; courses: CurrentCourse[] };

export function createCourseSelectionId(courseKey: string): string {
  return createHash('sha256').update(courseKey).digest('hex');
}

export function createCourseOccurrenceSelectionId(
  course: Pick<CurrentCourse, 'courseKey' | 'groupName'>,
): string {
  return createCourseSelectionId(`${course.courseKey}:${course.groupName}`);
}

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr-FR')
    .replace(/[^a-z0-9]/g, '');
}

function normalizeTokens(value: string): string[] {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr-FR')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function findTokenSequencePositions(
  tokens: string[],
  sequence: string[],
): number[] {
  const positions: number[] = [];

  for (let start = 0; start <= tokens.length - sequence.length; start += 1) {
    if (sequence.every((token, index) => tokens[start + index] === token)) {
      positions.push(start);
    }
  }

  return positions;
}

function findMatchingGroups<T extends { name: string }>(
  eventText: string,
  groups: T[],
): T[] {
  const eventTokens = normalizeTokens(eventText);
  const matches = groups
    .map((group) => {
      const tokens = normalizeTokens(group.name);
      return {
        group,
        tokens,
        positions: findTokenSequencePositions(eventTokens, tokens),
      };
    })
    .filter(({ tokens, positions }) => tokens.length > 0 && positions.length > 0);

  return matches
    .filter((match) =>
      match.positions.some(
        (position) =>
          !matches.some(
            (other) =>
              other.tokens.length > match.tokens.length &&
              other.positions.some((otherPosition) => {
                const offset = position - otherPosition;
                return (
                  offset >= 0 &&
                  offset + match.tokens.length <= other.tokens.length &&
                  match.tokens.every(
                    (token, index) => other.tokens[offset + index] === token,
                  )
                );
              }),
          ),
      ),
    )
    .map(({ group }) => group);
}

function getParisDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );

  return `${values.year}-${values.month}-${values.day}`;
}

function getTomorrowAccessWindow(now: Date): {
  isOpen: boolean;
  dateKey: string;
} {
  if (!Number.isFinite(now.getTime())) {
    throw new Error('The current date is invalid.');
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  const tomorrow = new Date(
    Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) + 1),
  );

  return {
    isOpen: Number(values.hour) >= 18,
    dateKey: getParisDateKey(tomorrow),
  };
}

async function fetchCalendar(url: string): Promise<string> {
  let response: Response;

  try {
    response = await fetch(url, { cache: 'no-store' });
  } catch {
    throw new Error('Unable to fetch the current schedule.');
  }

  if (!response.ok) {
    throw new Error(`Unable to fetch the current schedule (${response.status}).`);
  }

  try {
    return await response.text();
  } catch {
    throw new Error('Unable to read the current schedule.');
  }
}

export async function fetchTomorrowCoursesForGroup(
  groupName: string,
  now: Date = new Date(),
): Promise<TomorrowCoursesResult> {
  const requestedGroup = z.string().trim().min(1).parse(groupName);
  const accessWindow = getTomorrowAccessWindow(now);

  if (!accessWindow.isOpen) {
    return { status: 'before-access-time', courses: [] };
  }

  const groups = await queryRows<{ name: string }>(
    'SELECT groupe AS name FROM groupe ORDER BY groupe',
  );
  const verifiedGroup = groups.find(({ name }) => name === requestedGroup)?.name;

  if (!verifiedGroup) {
    return { status: 'group-not-found', courses: [] };
  }

  const feeds = feedVariables.map(([name, url]) => {
    if (!url) {
      throw new Error(`${name} must be set to load the schedule.`);
    }

    return url;
  });
  const calendars = await Promise.all(feeds.map(fetchCalendar));
  const courses = new Map<string, CurrentCourse>();

  for (const calendarText of calendars) {
    let events: ICAL.Event[];

    try {
      const parsedCalendar = ICAL.parse(calendarText);
      const calendar = new ICAL.Component(parsedCalendar);
      events = calendar
        .getAllSubcomponents('vevent')
        .map((component) => new ICAL.Event(component));
    } catch {
      throw new Error('The schedule feed is not valid iCalendar data.');
    }

    for (const event of events) {
      const eventText = [
        event.summary,
        event.description,
        event.location,
      ]
        .filter(Boolean)
        .join(' ');
      const matchingGroups = findMatchingGroups(eventText, groups);

      if (!matchingGroups.some(({ name }) => name === verifiedGroup)) {
        continue;
      }

      const iterator = event.iterator();
      let occurrence = iterator.next();

      while (occurrence) {
        const details = event.getOccurrenceDetails(occurrence);
        const startsAt = details.startDate.toJSDate();
        const endsAt = details.endDate.toJSDate();

        if (
          !Number.isFinite(startsAt.getTime()) ||
          !Number.isFinite(endsAt.getTime())
        ) {
          throw new Error('The schedule contains an invalid course time.');
        }

        const occurrenceDateKey = getParisDateKey(startsAt);

        if (occurrenceDateKey > accessWindow.dateKey) {
          break;
        }

        if (occurrenceDateKey === accessWindow.dateKey) {
          const courseKey = `${event.uid}:${startsAt.getTime()}:${endsAt.getTime()}`;
          courses.set(`${courseKey}:${verifiedGroup}`, {
            courseKey,
            title: event.summary || 'Cours du lendemain',
            groupName: verifiedGroup,
            startsAt,
            endsAt,
          });
        }

        occurrence = iterator.next();
      }
    }
  }

  return {
    status: 'available',
    courses: [...courses.values()].sort(
      (first, second) => first.startsAt.getTime() - second.startsAt.getTime(),
    ),
  };
}

export async function fetchCurrentCoursesForTeacher(
  teacherEmail: string,
  options: { includeUpcoming?: boolean } = {},
): Promise<CurrentCourse[]> {
  const email = z.string().trim().email().parse(teacherEmail);
  const teachers = await queryRows<{ name: string }>(
    `SELECT nom_prenom AS name
     FROM prof
     WHERE LOWER(email) = LOWER($1)
       AND role = 'teacher'`,
    [email],
  );
  const teacherName = teachers[0]?.name;

  if (!teacherName) {
    return [];
  }

  const groups = await queryRows<{ name: string }>(
    'SELECT groupe AS name FROM groupe ORDER BY groupe',
  );
  const feeds = feedVariables.map(([name, url]) => {
    if (!url) {
      throw new Error(`${name} must be set to load the current schedule.`);
    }

    return url;
  });
  const calendars = await Promise.all(feeds.map(fetchCalendar));
  const teacherNameOptions = [
    normalize(teacherName),
    normalize(teacherName.split(/\s+/).reverse().join(' ')),
  ].filter(Boolean);
  const now = Date.now();
  const latestStartTime = options.includeUpcoming
    ? now + 48 * 60 * 60 * 1000
    : now;
  const courses = new Map<string, CurrentCourse>();
  let teacherCourseWithoutGroup = false;

  for (const calendarText of calendars) {
    let events: ICAL.Event[];

    try {
      const parsedCalendar = ICAL.parse(calendarText);
      const calendar = new ICAL.Component(parsedCalendar);
      events = calendar
        .getAllSubcomponents('vevent')
        .map((component) => new ICAL.Event(component));
    } catch {
      throw new Error('The schedule feed is not valid iCalendar data.');
    }

    for (const event of events) {
      const eventText = [
        event.summary,
        event.description,
        event.location,
      ]
        .filter(Boolean)
        .join(' ');
      const normalizedEventText = normalize(eventText);

      if (!teacherNameOptions.some((name) => normalizedEventText.includes(name))) {
        continue;
      }

      const iterator = event.iterator();
      let occurrence = iterator.next();

      while (occurrence) {
        const details = event.getOccurrenceDetails(occurrence);
        const startsAt = details.startDate.toJSDate();
        const endsAt = details.endDate.toJSDate();

        if (
          !Number.isFinite(startsAt.getTime()) ||
          !Number.isFinite(endsAt.getTime())
        ) {
          throw new Error('The schedule contains an invalid course time.');
        }

        if (startsAt.getTime() > latestStartTime) {
          break;
        }

        if (endsAt.getTime() > now) {
          const matchingGroups = findMatchingGroups(eventText, groups);

          if (matchingGroups.length === 0) {
            teacherCourseWithoutGroup = true;
          }

          for (const group of matchingGroups) {
            const courseKey = `${event.uid}:${startsAt.getTime()}:${endsAt.getTime()}`;
            const key = `${courseKey}:${group.name}`;
            courses.set(key, {
              courseKey,
              title: event.summary || 'Cours en cours',
              groupName: group.name,
              startsAt,
              endsAt,
            });
          }
        }

        occurrence = iterator.next();
      }
    }
  }

  if (courses.size === 0 && teacherCourseWithoutGroup) {
    throw new Error('Unable to determine the class for the current course.');
  }

  return [...courses.values()].sort(
    (first, second) => first.startsAt.getTime() - second.startsAt.getTime(),
  );
}

function validateCourseDateKey(dateKey: string): Date {
  const parsedDate = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .safeParse(dateKey);

  if (!parsedDate.success) {
    throw new Error('The requested course date is invalid.');
  }

  const [year, month, day] = dateKey.split('-').map(Number);
  const validatedDate = new Date(Date.UTC(year, month - 1, day));
  if (validatedDate.toISOString().slice(0, 10) !== dateKey) {
    throw new Error('The requested course date is invalid.');
  }

  return validatedDate;
}

async function fetchCourseOccurrencesForRange(
  startDateKey: string,
  endDateKey: string,
): Promise<CurrentCourse[]> {
  validateCourseDateKey(startDateKey);
  validateCourseDateKey(endDateKey);
  if (startDateKey > endDateKey) {
    throw new Error('The requested course date range is invalid.');
  }

  const groups = await queryRows<{ name: string }>(
    'SELECT groupe AS name FROM groupe ORDER BY groupe',
  );
  const feeds = feedVariables.map(([name, url]) => {
    if (!url) {
      throw new Error(`${name} must be set to load course occurrences.`);
    }

    return url;
  });
  const calendars = await Promise.all(feeds.map(fetchCalendar));
  const courses = new Map<string, CurrentCourse>();

  for (const calendarText of calendars) {
    let events: ICAL.Event[];

    try {
      const calendar = new ICAL.Component(ICAL.parse(calendarText));
      events = calendar
        .getAllSubcomponents('vevent')
        .map((component) => new ICAL.Event(component));
    } catch {
      throw new Error('The schedule feed is not valid iCalendar data.');
    }

    for (const event of events) {
      const eventText = [
        event.summary,
        event.description,
        event.location,
      ]
        .filter(Boolean)
        .join(' ');
      const matchingGroups = findMatchingGroups(eventText, groups);

      if (matchingGroups.length === 0) {
        continue;
      }

      const iterator = event.iterator();
      let occurrence = iterator.next();

      while (occurrence) {
        const details = event.getOccurrenceDetails(occurrence);
        const startsAt = details.startDate.toJSDate();
        const endsAt = details.endDate.toJSDate();

        if (
          !Number.isFinite(startsAt.getTime()) ||
          !Number.isFinite(endsAt.getTime())
        ) {
          throw new Error('The schedule contains an invalid course time.');
        }

        const occurrenceDateKey = getParisDateKey(startsAt);
        if (occurrenceDateKey > endDateKey) {
          break;
        }

        if (
          occurrenceDateKey >= startDateKey &&
          occurrenceDateKey <= endDateKey
        ) {
          const courseKey = `${event.uid}:${startsAt.getTime()}:${endsAt.getTime()}`;
          for (const group of matchingGroups) {
            courses.set(`${courseKey}:${group.name}`, {
              courseKey,
              title: event.summary || 'Cours',
              groupName: group.name,
              startsAt,
              endsAt,
            });
          }
        }

        occurrence = iterator.next();
      }
    }
  }

  return [...courses.values()].sort(
    (first, second) => first.startsAt.getTime() - second.startsAt.getTime(),
  );
}

export async function fetchCourseOccurrencesForDate(
  dateKey: string,
): Promise<CurrentCourse[]> {
  const parsedDate = validateCourseDateKey(dateKey);
  if ([0, 6].includes(parsedDate.getUTCDay())) {
    return [];
  }

  return fetchCourseOccurrencesForRange(dateKey, dateKey);
}

export async function fetchAvailableCourseDatesForMonth(
  monthKey: string,
): Promise<string[]> {
  const parsedMonth = z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .safeParse(monthKey);

  if (!parsedMonth.success) {
    throw new Error('The requested course month is invalid.');
  }

  const [year, month] = monthKey.split('-').map(Number);
  const firstDay = new Date(Date.UTC(year, month - 1, 1));
  if (
    month < 1 ||
    month > 12 ||
    firstDay.toISOString().slice(0, 7) !== monthKey
  ) {
    throw new Error('The requested course month is invalid.');
  }

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const startDateKey = `${monthKey}-01`;
  const endDateKey = `${monthKey}-${String(daysInMonth).padStart(2, '0')}`;
  const courses = await fetchCourseOccurrencesForRange(
    startDateKey,
    endDateKey,
  );
  const availableDates = new Set<string>();

  for (const course of courses) {
    const dateKey = getParisDateKey(course.startsAt);
    const [courseYear, courseMonth, courseDay] = dateKey
      .split('-')
      .map(Number);
    const weekDay = new Date(
      Date.UTC(courseYear, courseMonth - 1, courseDay),
    ).getUTCDay();

    if (![0, 6].includes(weekDay)) {
      availableDates.add(dateKey);
    }
  }

  return [...availableDates].sort();
}
