import { Router } from 'express';
import { Types } from 'mongoose';
import {
  DEFAULT_ROOMS,
  DEFAULT_TIME_SLOTS,
  DEFAULT_WEEKDAYS,
  generateTimetable,
} from '../../shared/timetable.js';
import {
  CurriculumSnapshotModel,
  FacultyModel,
  ProgramModel,
  TimetableModel,
  type IUser,
} from '../models.js';
import { type AuthedRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { recordAudit } from '../services/audit.js';
import { AppError } from '../utils/errors.js';
import { GenerateTimetableSchema } from '../utils/validation.js';
import type { TimetableDTO } from '../../shared/types.js';

export const timetablesRouter = Router();

timetablesRouter.use(requireAuth);

function serializeTimetable(doc: {
  _id: Types.ObjectId;
  programId: Types.ObjectId;
  semester: number;
  title: string;
  days: TimetableDTO['days'];
  slots: TimetableDTO['slots'];
  rooms: string[];
  entries: TimetableDTO['entries'];
  unplaced: TimetableDTO['unplaced'];
  facultyHours: Record<string, number>;
  totalSessionsRequested: number;
  totalSessionsPlaced: number;
  hasConflicts: boolean;
  generatedAt: Date;
  generatedBy?: IUser | Types.ObjectId | null;
}): TimetableDTO {
  const creator =
    doc.generatedBy &&
    typeof doc.generatedBy === 'object' &&
    'email' in doc.generatedBy
      ? {
          id: doc.generatedBy._id.toString(),
          name: doc.generatedBy.name,
          email: doc.generatedBy.email,
        }
      : null;

  return {
    id: doc._id.toString(),
    programId: doc.programId.toString(),
    semester: doc.semester,
    title: doc.title,
    days: doc.days,
    slots: doc.slots,
    rooms: doc.rooms,
    entries: doc.entries ?? [],
    unplaced: doc.unplaced ?? [],
    facultyHours: doc.facultyHours ?? {},
    totalSessionsRequested: doc.totalSessionsRequested ?? 0,
    totalSessionsPlaced: doc.totalSessionsPlaced ?? 0,
    hasConflicts: Boolean(doc.hasConflicts),
    generatedAt: doc.generatedAt.toISOString(),
    generatedBy: creator,
  };
}

timetablesRouter.get('/', async (req, res, next) => {
  try {
    const filter: Record<string, unknown> = {};
    if (typeof req.query.programId === 'string' && req.query.programId.trim()) {
      if (!Types.ObjectId.isValid(req.query.programId)) {
        throw new AppError(400, 'INVALID_ID', 'Invalid programId.');
      }
      filter.programId = new Types.ObjectId(req.query.programId);
    }
    if (typeof req.query.semester === 'string' && req.query.semester.trim()) {
      const sem = Number(req.query.semester);
      if (Number.isInteger(sem) && sem >= 1 && sem <= 12) {
        filter.semester = sem;
      }
    }

    const docs = await TimetableModel.find(filter)
      .populate('generatedBy', 'name email')
      .sort({ semester: 1, generatedAt: -1 })
      .lean();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    res.json({ timetables: docs.map((d) => serializeTimetable(d as any)) });
  } catch (err) {
    next(err);
  }
});

timetablesRouter.post(
  '/generate',
  requireRole('AUTHOR', 'REVIEWER', 'ADMIN'),
  async (req: AuthedRequest, res, next) => {
    try {
      const parsed = GenerateTimetableSchema.parse(req.body);
      if (!Types.ObjectId.isValid(parsed.programId)) {
        throw new AppError(400, 'INVALID_ID', 'Invalid programId.');
      }

      const program = await ProgramModel.findById(parsed.programId).lean();
      if (!program) {
        throw new AppError(404, 'PROGRAM_NOT_FOUND', 'Program not found.');
      }

      const snapshot = parsed.snapshotId
        ? await CurriculumSnapshotModel.findOne({
            _id: parsed.snapshotId,
            programId: program._id,
          }).lean()
        : await CurriculumSnapshotModel.findOne({ programId: program._id })
            .sort({ versionNumber: -1 })
            .lean();

      if (!snapshot) {
        throw new AppError(
          404,
          'SNAPSHOT_NOT_FOUND',
          'No curriculum snapshot found for this program.'
        );
      }

      const semCourses = snapshot.courses.filter(
        (c) => c.semester === parsed.semester
      );
      if (semCourses.length === 0) {
        throw new AppError(
          422,
          'NO_SEMESTER_COURSES',
          `No courses are scheduled in Semester ${parsed.semester} for ${program.code}.`
        );
      }

      const facultyDocs = await FacultyModel.find({
        programId: program._id,
      }).lean();

      // Collect latest timetable per other semester so faculty & rooms never double-book across cohorts.
      const existingEntries: TimetableDTO['entries'] = [];
      if (parsed.respectOtherSemesters) {
        const otherDocs = await TimetableModel.find({
          programId: program._id,
          semester: { $ne: parsed.semester },
        })
          .sort({ generatedAt: -1 })
          .lean();
        const seenSem = new Set<number>();
        for (const t of otherDocs) {
          if (seenSem.has(t.semester)) continue;
          seenSem.add(t.semester);
          for (const e of t.entries ?? []) existingEntries.push(e);
        }
      }

      const days = parsed.days ?? DEFAULT_WEEKDAYS;
      const rooms = parsed.rooms ?? DEFAULT_ROOMS;
      const slots = DEFAULT_TIME_SLOTS;

      const result = generateTimetable({
        courses: snapshot.courses,
        semester: parsed.semester,
        faculty: facultyDocs.map((f) => ({
          id: f._id.toString(),
          name: f.name,
          subjects: f.subjects,
          maxHoursPerWeek: f.maxHoursPerWeek,
          availability: f.availability,
        })),
        days,
        slots,
        rooms,
        existingEntries,
      });

      const title =
        parsed.title?.trim() ||
        `${program.code} Semester ${parsed.semester} Timetable`;

      const created = await TimetableModel.create({
        programId: program._id,
        semester: parsed.semester,
        title,
        days,
        slots,
        rooms,
        entries: result.entries,
        unplaced: result.unplaced,
        facultyHours: result.facultyHours,
        totalSessionsRequested: result.totalSessionsRequested,
        totalSessionsPlaced: result.totalSessionsPlaced,
        hasConflicts: result.hasConflicts,
        generatedBy: new Types.ObjectId(req.user!.id),
        generatedAt: new Date(),
      });

      await recordAudit({
        actor: req.user!,
        action: 'TIMETABLE_GENERATED',
        entityType: 'Timetable',
        entityId: created._id.toString(),
        programId: program._id,
        details: {
          semester: parsed.semester,
          placed: result.totalSessionsPlaced,
          requested: result.totalSessionsRequested,
          conflicts: result.unplaced.length,
        },
      });

      res.status(201).json({
        timetable: serializeTimetable({
          ...created.toObject(),
          generatedBy: req.user
            ? ({
                _id: new Types.ObjectId(req.user.id),
                name: req.user.name,
                email: req.user.email,
              } as IUser)
            : null,
        }),
      });
    } catch (err) {
      next(err);
    }
  }
);

timetablesRouter.patch(
  '/:id/swap',
  requireRole('AUTHOR', 'REVIEWER', 'ADMIN'),
  async (req: AuthedRequest, res, next) => {
    try {
      const { fromDay, fromSlotId, toDay, toSlotId } = req.body as {
        fromDay?: string;
        fromSlotId?: string;
        toDay?: string;
        toSlotId?: string;
      };
      if (!fromDay || !fromSlotId || !toDay || !toSlotId) {
        throw new AppError(400, 'INVALID_SWAP', 'fromDay, fromSlotId, toDay, and toSlotId are required.');
      }

      const tt = await TimetableModel.findById(req.params.id);
      if (!tt) throw new AppError(404, 'TIMETABLE_NOT_FOUND', 'Timetable not found.');

      const entries = [...(tt.entries ?? [])];
      const fromIdx = entries.findIndex(
        (e) => e.day === fromDay && e.slotId === fromSlotId
      );
      if (fromIdx === -1) {
        throw new AppError(404, 'SLOT_EMPTY', 'No class found at source slot.');
      }
      const toIdx = entries.findIndex(
        (e) => e.day === toDay && e.slotId === toSlotId
      );

      // Check cross-semester clash against latest other timetables.
      const otherTts = await TimetableModel.find({
        programId: tt.programId,
        semester: { $ne: tt.semester },
      })
        .sort({ generatedAt: -1 })
        .lean();
      const seenSem = new Set<number>();
      const otherEntries: TimetableDTO['entries'] = [];
      for (const o of otherTts) {
        if (seenSem.has(o.semester)) continue;
        seenSem.add(o.semester);
        otherEntries.push(...(o.entries ?? []));
      }

      const moving = entries[fromIdx];
      const clash = otherEntries.find(
        (e) =>
          e.day === toDay &&
          e.slotId === toSlotId &&
          ((moving.facultyId && e.facultyId === moving.facultyId) ||
            e.room === moving.room)
      );
      if (clash) {
        throw new AppError(
          409,
          'SWAP_CLASH',
          `Cannot move to ${toDay} ${toSlotId}: ${
            clash.facultyId === moving.facultyId
              ? `${moving.facultyName} is already teaching ${clash.courseCode}`
              : `Room ${moving.room} is occupied by ${clash.courseCode}`
          }.`
        );
      }

      if (toIdx !== -1) {
        const target = entries[toIdx];
        entries[fromIdx] = { ...target, day: fromDay as TimetableDTO['days'][number], slotId: fromSlotId };
        entries[toIdx] = { ...moving, day: toDay as TimetableDTO['days'][number], slotId: toSlotId };
      } else {
        entries[fromIdx] = { ...moving, day: toDay as TimetableDTO['days'][number], slotId: toSlotId };
      }

      tt.entries = entries;
      tt.markModified('entries');
      await tt.save();

      await recordAudit({
        actor: req.user!,
        action: 'TIMETABLE_SWAPPED',
        entityType: 'Timetable',
        entityId: tt._id.toString(),
        programId: tt.programId,
        details: { course: moving.courseCode, from: `${fromDay}:${fromSlotId}`, to: `${toDay}:${toSlotId}` },
      });

      res.json({ timetable: serializeTimetable(tt.toObject()) });
    } catch (err) {
      next(err);
    }
  }
);

timetablesRouter.delete(
  '/:id',
  requireRole('AUTHOR', 'REVIEWER', 'ADMIN'),
  async (req: AuthedRequest, res, next) => {
    try {
      const deleted = await TimetableModel.findByIdAndDelete(
        req.params.id
      ).lean();
      if (!deleted) {
        throw new AppError(404, 'TIMETABLE_NOT_FOUND', 'Timetable not found.');
      }

      await recordAudit({
        actor: req.user!,
        action: 'TIMETABLE_DELETED',
        entityType: 'Timetable',
        entityId: deleted._id.toString(),
        programId: deleted.programId,
        details: { semester: deleted.semester, title: deleted.title },
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);
