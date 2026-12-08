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

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr-FR')
    .replace(/[^a-z0-9]/g, '');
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
    'SELECT groupe AS name FROM groupe WHERE groupe = $1',
    [requestedGroup],
  );
  const verifiedGroup = groups[0]?.name;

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
  const groupNameInEvent = normalize(verifiedGroup);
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
      const eventText = normalize(
        [event.summary, event.description, event.location].filter(Boolean).join(' '),
      );

      if (!groupNameInEvent || !eventText.includes(groupNameInEvent)) {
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
      const eventText = normalize(
        [event.summary, event.description, event.location].filter(Boolean).join(' '),
      );

      if (!teacherNameOptions.some((name) => eventText.includes(name))) {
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

        if (startsAt.getTime() > now) {
          break;
        }

        if (endsAt.getTime() > now) {
          const matchingGroups = groups.filter((group) =>
            eventText.includes(normalize(group.name)),
          );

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
