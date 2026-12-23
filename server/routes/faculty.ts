import { Router } from 'express';
import { Types } from 'mongoose';
import { FacultyModel, ProgramModel } from '../models.js';
import { type AuthedRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { recordAudit } from '../services/audit.js';
import { AppError } from '../utils/errors.js';
import {
  CreateFacultySchema,
  UpdateFacultySchema,
} from '../utils/validation.js';
import type { FacultyDTO } from '../../shared/types.js';

export const facultyRouter = Router();

facultyRouter.use(requireAuth);

const PASTEL_PALETTE = ['#d8ccf8', '#fde68a', '#f9c6cf', '#cde7d8', '#bfdbfe'];

function serializeFaculty(doc: {
  _id: Types.ObjectId;
  programId: Types.ObjectId;
  employeeId: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  subjects: string[];
  maxHoursPerWeek: number;
  availability: FacultyDTO['availability'];
  avatarColor: string;
  createdAt: Date;
  updatedAt: Date;
}): FacultyDTO {
  return {
    id: doc._id.toString(),
    programId: doc.programId.toString(),
    employeeId: doc.employeeId,
    name: doc.name,
    email: doc.email,
    department: doc.department,
    designation: doc.designation,
    subjects: doc.subjects,
    maxHoursPerWeek: doc.maxHoursPerWeek,
    availability: doc.availability,
    avatarColor: doc.avatarColor || '#d8ccf8',
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

facultyRouter.get('/', async (req, res, next) => {
  try {
    const filter: Record<string, unknown> = {};
    if (typeof req.query.programId === 'string' && req.query.programId.trim()) {
      if (!Types.ObjectId.isValid(req.query.programId)) {
        throw new AppError(400, 'INVALID_ID', 'Invalid programId.');
      }
      filter.programId = new Types.ObjectId(req.query.programId);
    }

    const docs = await FacultyModel.find(filter).sort({ name: 1 }).lean();
    res.json({ faculty: docs.map(serializeFaculty) });
  } catch (err) {
    next(err);
  }
});

facultyRouter.post(
  '/',
  requireRole('AUTHOR', 'REVIEWER', 'ADMIN'),
  async (req: AuthedRequest, res, next) => {
    try {
      const parsed = CreateFacultySchema.parse(req.body);
      if (!Types.ObjectId.isValid(parsed.programId)) {
        throw new AppError(400, 'INVALID_ID', 'Invalid programId.');
      }
      const program = await ProgramModel.findById(parsed.programId).lean();
      if (!program) {
        throw new AppError(404, 'PROGRAM_NOT_FOUND', 'Program not found.');
      }

      const employeeId = parsed.employeeId.toUpperCase();
      const subjects = [
        ...new Set(parsed.subjects.map((s) => s.trim().toUpperCase())),
      ].sort();
      const count = await FacultyModel.countDocuments({ programId: program._id });
      const avatarColor =
        parsed.avatarColor || PASTEL_PALETTE[count % PASTEL_PALETTE.length];

      const created = await FacultyModel.create({
        programId: program._id,
        employeeId,
        name: parsed.name,
        email: parsed.email.toLowerCase(),
        department: parsed.department,
        designation: parsed.designation,
        subjects,
        maxHoursPerWeek: parsed.maxHoursPerWeek,
        availability: parsed.availability,
        avatarColor,
        createdBy: new Types.ObjectId(req.user!.id),
      });

      await recordAudit({
        actor: req.user!,
        action: 'FACULTY_ADDED',
        entityType: 'Faculty',
        entityId: created._id.toString(),
        programId: program._id,
        details: { employeeId, name: created.name, subjects },
      });

      res.status(201).json({ faculty: serializeFaculty(created) });
    } catch (err) {
      next(err);
    }
  }
);

facultyRouter.patch(
  '/:id',
  requireRole('AUTHOR', 'REVIEWER', 'ADMIN'),
  async (req: AuthedRequest, res, next) => {
    try {
      const parsed = UpdateFacultySchema.parse(req.body);
      const update: Record<string, unknown> = { ...parsed };
      if (parsed.subjects) {
        update.subjects = [
          ...new Set(parsed.subjects.map((s) => s.trim().toUpperCase())),
        ].sort();
      }
      if (parsed.email) {
        update.email = parsed.email.toLowerCase();
      }

      const updated = await FacultyModel.findByIdAndUpdate(
        req.params.id,
        { $set: update },
        { new: true, runValidators: true }
      ).lean();

      if (!updated) {
        throw new AppError(404, 'FACULTY_NOT_FOUND', 'Faculty member not found.');
      }

      await recordAudit({
        actor: req.user!,
        action: 'FACULTY_UPDATED',
        entityType: 'Faculty',
        entityId: updated._id.toString(),
        programId: updated.programId,
        details: { name: updated.name, subjects: updated.subjects },
      });

      res.json({ faculty: serializeFaculty(updated) });
    } catch (err) {
      next(err);
    }
  }
);

facultyRouter.delete(
  '/:id',
  requireRole('AUTHOR', 'REVIEWER', 'ADMIN'),
  async (req: AuthedRequest, res, next) => {
    try {
      const deleted = await FacultyModel.findByIdAndDelete(req.params.id).lean();
      if (!deleted) {
        throw new AppError(404, 'FACULTY_NOT_FOUND', 'Faculty member not found.');
      }

      await recordAudit({
        actor: req.user!,
        action: 'FACULTY_REMOVED',
        entityType: 'Faculty',
        entityId: deleted._id.toString(),
        programId: deleted.programId,
        details: { employeeId: deleted.employeeId, name: deleted.name },
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);
