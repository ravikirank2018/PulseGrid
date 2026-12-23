import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROOMS,
  DEFAULT_TIME_SLOTS,
  DEFAULT_WEEKDAYS,
  generateTimetable,
} from '../shared/timetable.js';
import type { CourseNode } from '../shared/types.js';

const course = (code: string, title: string, credits: number, semester: number): CourseNode => ({
  code,
  title,
  credits,
  semester,
  category: 'CORE',
  department: 'CSE',
});

describe('Conflict-Free Timetable Generator', () => {
  it('places all sessions with zero faculty, room, or cohort double-booking', () => {
    const courses = [
      course('CS111', 'C Programming & Lab', 4, 1),
      course('MA101', 'Engineering Mathematics I', 4, 1),
      course('EC101', 'Digital Logic', 3, 1),
    ];
    const faculty = [
      { id: 'f1', name: 'Dr. A', subjects: ['CS111'], maxHoursPerWeek: 12, availability: DEFAULT_WEEKDAYS },
      { id: 'f2', name: 'Dr. B', subjects: ['MA101'], maxHoursPerWeek: 12, availability: DEFAULT_WEEKDAYS },
      { id: 'f3', name: 'Dr. C', subjects: ['EC101'], maxHoursPerWeek: 12, availability: DEFAULT_WEEKDAYS },
    ];

    const res = generateTimetable({
      courses,
      semester: 1,
      faculty,
      days: DEFAULT_WEEKDAYS,
      slots: DEFAULT_TIME_SLOTS,
      rooms: DEFAULT_ROOMS,
    });

    expect(res.hasConflicts).toBe(false);
    expect(res.totalSessionsPlaced).toBe(4 + 4 + 3);

    // No cohort double booking
    const cohortSlots = new Set<string>();
    const facultySlots = new Set<string>();
    const roomSlots = new Set<string>();

    for (const e of res.entries) {
      const ck = `${e.day}|${e.slotId}`;
      expect(cohortSlots.has(ck)).toBe(false);
      cohortSlots.add(ck);

      const fk = `${e.facultyId}|${e.day}|${e.slotId}`;
      expect(facultySlots.has(fk)).toBe(false);
      facultySlots.add(fk);

      const rk = `${e.room}|${e.day}|${e.slotId}`;
      expect(roomSlots.has(rk)).toBe(false);
      roomSlots.add(rk);
    }
  });

  it('honestly reports unplaced sessions when faculty weekly hour cap is exceeded', () => {
    const courses = [course('CS101', 'Algorithms', 4, 1)];
    const faculty = [
      { id: 'f1', name: 'Dr. Limited', subjects: ['CS101'], maxHoursPerWeek: 2, availability: DEFAULT_WEEKDAYS },
    ];

    const res = generateTimetable({
      courses,
      semester: 1,
      faculty,
      days: DEFAULT_WEEKDAYS,
      slots: DEFAULT_TIME_SLOTS,
      rooms: DEFAULT_ROOMS,
    });

    expect(res.totalSessionsPlaced).toBe(2);
    expect(res.unplaced).toHaveLength(2);
    expect(res.hasConflicts).toBe(true);
  });

  it('avoids clashing with faculty already booked in another semester', () => {
    const existingEntries = [
      {
        day: 'MON' as const,
        slotId: 'S1',
        courseCode: 'CS111',
        courseTitle: 'Intro',
        facultyId: 'f1',
        facultyName: 'Dr. Shared',
        room: 'LH-101',
        sessionType: 'LECTURE' as const,
      },
    ];
    const courses = [course('CS211', 'Algorithms', 3, 2)];
    const faculty = [
      { id: 'f1', name: 'Dr. Shared', subjects: ['CS211'], maxHoursPerWeek: 10, availability: DEFAULT_WEEKDAYS },
    ];

    const res = generateTimetable({
      courses,
      semester: 2,
      faculty,
      days: DEFAULT_WEEKDAYS,
      slots: DEFAULT_TIME_SLOTS,
      rooms: DEFAULT_ROOMS,
      existingEntries,
    });

    expect(res.hasConflicts).toBe(false);
    expect(
      res.entries.some((e) => e.day === 'MON' && e.slotId === 'S1' && e.facultyId === 'f1')
    ).toBe(false);
  });
});
