import type {
  CourseNode,
  FacultyDTO,
  TimeSlotSpec,
  TimetableEntry,
  TimetableGenerationResult,
  UnplacedSession,
  Weekday,
} from './types.js';

export const DEFAULT_WEEKDAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI'];

export const DEFAULT_TIME_SLOTS: TimeSlotSpec[] = [
  { id: 'S1', label: '09:00 – 10:00', startTime: '09:00', endTime: '10:00' },
  { id: 'S2', label: '10:00 – 11:00', startTime: '10:00', endTime: '11:00' },
  { id: 'S3', label: '11:15 – 12:15', startTime: '11:15', endTime: '12:15' },
  { id: 'S4', label: '13:15 – 14:15', startTime: '13:15', endTime: '14:15' },
  { id: 'S5', label: '14:15 – 15:15', startTime: '14:15', endTime: '15:15' },
  { id: 'S6', label: '15:30 – 16:30', startTime: '15:30', endTime: '16:30' },
];

export const DEFAULT_ROOMS: string[] = [
  'LH-101',
  'LH-102',
  'LH-201',
  'LH-202',
  'CS-Lab-1',
  'CS-Lab-2',
];

export interface TimetableFacultyInput {
  id: string;
  name: string;
  subjects: string[];
  maxHoursPerWeek: number;
  availability: Weekday[];
}

export interface GenerateTimetableInput {
  courses: CourseNode[];
  semester: number;
  faculty: TimetableFacultyInput[] | FacultyDTO[];
  days?: Weekday[];
  slots?: TimeSlotSpec[];
  rooms?: string[];
  /** Optional busy slots from previously scheduled semesters so faculty/rooms never collide across cohorts. */
  existingEntries?: TimetableEntry[];
}

function defaultSessionsForCourse(course: CourseNode): number {
  if (course.category === 'CAPSTONE') return 2;
  const credits = Math.max(1, Math.round(course.credits));
  return Math.min(4, Math.max(2, credits));
}

function isLabCourse(course: CourseNode): boolean {
  return /lab|programming|workshop|project/i.test(course.title);
}

/**
 * Deterministic constraint-based weekly timetable generator.
 * Guarantees:
 * - Zero student cohort clashes (max 1 class per day/slot in the semester)
 * - Zero faculty double-booking (including existingEntries across other semesters)
 * - Zero room double-booking (including existingEntries across other semesters)
 * - Respects faculty availability days and maxHoursPerWeek
 * - Spreads sessions across distinct days before stacking on the same day
 */
export function generateTimetable(
  input: GenerateTimetableInput
): TimetableGenerationResult {
  const days =
    input.days && input.days.length > 0 ? input.days : DEFAULT_WEEKDAYS;
  const slots =
    input.slots && input.slots.length > 0 ? input.slots : DEFAULT_TIME_SLOTS;
  const rooms =
    input.rooms && input.rooms.length > 0 ? input.rooms : DEFAULT_ROOMS;

  const semesterCourses = [...input.courses]
    .filter((c) => c.semester === input.semester)
    .sort((a, b) => b.credits - a.credits || a.code.localeCompare(b.code));

  const facultyBusy = new Set<string>();
  const roomBusy = new Set<string>();
  const cohortBusy = new Set<string>();
  const facultyHours = new Map<string, number>();

  for (const f of input.faculty) {
    facultyHours.set(f.id, 0);
  }

  // Respect already scheduled faculty/room bookings from other semesters.
  for (const existing of input.existingEntries ?? []) {
    if (existing.facultyId) {
      facultyBusy.add(`${existing.facultyId}|${existing.day}|${existing.slotId}`);
      facultyHours.set(
        existing.facultyId,
        (facultyHours.get(existing.facultyId) ?? 0) + 1
      );
    }
    if (existing.room) {
      roomBusy.add(`${existing.room}|${existing.day}|${existing.slotId}`);
    }
  }

  // Map each course code to candidate faculty sorted by lowest current load.
  const facultyByCourse = new Map<string, TimetableFacultyInput[]>();
  for (const course of semesterCourses) {
    const code = course.code.toUpperCase();
    const candidates = input.faculty.filter((f) =>
      f.subjects.map((s) => s.toUpperCase()).includes(code)
    );
    facultyByCourse.set(code, candidates);
  }

  // Expand sessions to schedule, prioritizing courses with fewer candidate faculty first (MRV heuristic).
  interface SessionTask {
    course: CourseNode;
    sessionIndex: number;
    sessionType: TimetableEntry['sessionType'];
    candidatesCount: number;
  }

  const tasks: SessionTask[] = [];
  for (const course of semesterCourses) {
    const count = defaultSessionsForCourse(course);
    const candidatesCount =
      (facultyByCourse.get(course.code.toUpperCase()) ?? []).length;
    const lab = isLabCourse(course);
    for (let i = 0; i < count; i += 1) {
      tasks.push({
        course,
        sessionIndex: i,
        sessionType:
          course.category === 'CAPSTONE'
            ? 'SEMINAR'
            : lab && i === count - 1
              ? 'LAB'
              : 'LECTURE',
        candidatesCount,
      });
    }
  }

  tasks.sort((a, b) => {
    if (a.candidatesCount !== b.candidatesCount) {
      return a.candidatesCount - b.candidatesCount;
    }
    if (a.sessionIndex !== b.sessionIndex) {
      return a.sessionIndex - b.sessionIndex;
    }
    return a.course.code.localeCompare(b.course.code);
  });

  const entries: TimetableEntry[] = [];
  const unplaced: UnplacedSession[] = [];
  const courseDayCount = new Map<string, number>();

  for (const task of tasks) {
    const code = task.course.code.toUpperCase();
    const candidates = (facultyByCourse.get(code) ?? []).sort((a, b) => {
      const ha = facultyHours.get(a.id) ?? 0;
      const hb = facultyHours.get(b.id) ?? 0;
      if (ha !== hb) return ha - hb;
      return a.name.localeCompare(b.name);
    });

    // Prefer days where this course does not yet have a session (even distribution).
    const orderedDays = [...days].sort((d1, d2) => {
      const c1 = courseDayCount.get(`${code}|${d1}`) ?? 0;
      const c2 = courseDayCount.get(`${code}|${d2}`) ?? 0;
      if (c1 !== c2) return c1 - c2;
      return days.indexOf(d1) - days.indexOf(d2);
    });

    // Order rooms preferring lab rooms for LAB sessions and lecture halls for lectures.
    const orderedRooms = [...rooms].sort((r1, r2) => {
      const r1Lab = /lab/i.test(r1);
      const r2Lab = /lab/i.test(r2);
      if (task.sessionType === 'LAB') {
        if (r1Lab !== r2Lab) return r1Lab ? -1 : 1;
      } else if (r1Lab !== r2Lab) {
        return r1Lab ? 1 : -1;
      }
      return rooms.indexOf(r1) - rooms.indexOf(r2);
    });

    let placed = false;

    for (const day of orderedDays) {
      for (const slot of slots) {
        const cohortKey = `${day}|${slot.id}`;
        if (cohortBusy.has(cohortKey)) continue;

        const room = orderedRooms.find(
          (r) => !roomBusy.has(`${r}|${day}|${slot.id}`)
        );
        if (!room) continue;

        if (candidates.length === 0) {
          // Allow placing as "Unassigned" faculty ONLY with explicit label? Better:
          // place slot with null facultyId so schedule still works for early draft programs.
          cohortBusy.add(cohortKey);
          roomBusy.add(`${room}|${day}|${slot.id}`);
          courseDayCount.set(
            `${code}|${day}`,
            (courseDayCount.get(`${code}|${day}`) ?? 0) + 1
          );
          entries.push({
            day,
            slotId: slot.id,
            courseCode: code,
            courseTitle: task.course.title,
            facultyId: null,
            facultyName: 'Unassigned',
            room,
            sessionType: task.sessionType,
          });
          placed = true;
          break;
        }

        const chosenFaculty = candidates.find((f) => {
          const available =
            f.availability.length === 0 || f.availability.includes(day);
          if (!available) return false;
          const usedHours = facultyHours.get(f.id) ?? 0;
          if (usedHours >= f.maxHoursPerWeek) return false;
          return !facultyBusy.has(`${f.id}|${day}|${slot.id}`);
        });

        if (chosenFaculty) {
          cohortBusy.add(cohortKey);
          roomBusy.add(`${room}|${day}|${slot.id}`);
          facultyBusy.add(`${chosenFaculty.id}|${day}|${slot.id}`);
          facultyHours.set(
            chosenFaculty.id,
            (facultyHours.get(chosenFaculty.id) ?? 0) + 1
          );
          courseDayCount.set(
            `${code}|${day}`,
            (courseDayCount.get(`${code}|${day}`) ?? 0) + 1
          );
          entries.push({
            day,
            slotId: slot.id,
            courseCode: code,
            courseTitle: task.course.title,
            facultyId: chosenFaculty.id,
            facultyName: chosenFaculty.name,
            room,
            sessionType: task.sessionType,
          });
          placed = true;
          break;
        }
      }
      if (placed) break;
    }

    if (!placed) {
      unplaced.push({
        courseCode: code,
        courseTitle: task.course.title,
        reason:
          candidates.length > 0
            ? 'No conflict-free slot found matching assigned faculty availability, weekly hour cap, and room capacity.'
            : 'Insufficient open time slots or rooms available in this semester.',
      });
    }
  }

  // Deterministic ordering by day then slot order.
  const dayRank = new Map(days.map((d, i) => [d, i]));
  const slotRank = new Map(slots.map((s, i) => [s.id, i]));
  entries.sort((a, b) => {
    const dr = (dayRank.get(a.day) ?? 0) - (dayRank.get(b.day) ?? 0);
    if (dr !== 0) return dr;
    return (slotRank.get(a.slotId) ?? 0) - (slotRank.get(b.slotId) ?? 0);
  });

  const facultyHoursObj: Record<string, number> = {};
  for (const [id, hours] of facultyHours.entries()) {
    facultyHoursObj[id] = hours;
  }

  return {
    entries,
    unplaced,
    facultyHours: facultyHoursObj,
    totalSessionsRequested: tasks.length,
    totalSessionsPlaced: entries.length,
    hasConflicts: unplaced.length > 0,
  };
}
