import 'server-only';

import ICAL from 'ical.js';
import { z } from 'zod';
import { queryRows } from './db';
import type { CurrentCourse } from './types';

const feedVariables = [
  ['ICS_MMI1_URL', process.env.ICS_MMI1_URL],
  ['ICS_MMI2_URL', process.env.ICS_MMI2_URL],
  ['ICS_MMI3_URL', process.env.ICS_MMI3_URL],
] as const;

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr-FR')
    .replace(/[^a-z0-9]/g, '');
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

export async function fetchCurrentCoursesForTeacher(
  teacherEmail: string,
): Promise<CurrentCourse[]> {
  const email = z.string().trim().email().parse(teacherEmail);
  const teachers = await queryRows<{ name: string }>(
    'SELECT nom_prenom AS name FROM prof WHERE LOWER(email) = LOWER($1)',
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
      const startsAt = event.startDate.toJSDate();
      const endsAt = event.endDate.toJSDate();

      if (
        !Number.isFinite(startsAt.getTime()) ||
        !Number.isFinite(endsAt.getTime()) ||
        startsAt.getTime() > now ||
        endsAt.getTime() <= now
      ) {
        continue;
      }

      const eventText = normalize(
        [event.summary, event.description, event.location].filter(Boolean).join(' '),
      );

      if (!teacherNameOptions.some((name) => eventText.includes(name))) {
        continue;
      }

      const matchingGroups = groups.filter((group) =>
        eventText.includes(normalize(group.name)),
      );

      if (matchingGroups.length === 0) {
        teacherCourseWithoutGroup = true;
        continue;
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
  }

  if (courses.size === 0 && teacherCourseWithoutGroup) {
    throw new Error('Unable to determine the class for the current course.');
  }

  return [...courses.values()].sort(
    (first, second) => first.startsAt.getTime() - second.startsAt.getTime(),
  );
}
