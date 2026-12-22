import { Router } from 'express';
import { Types } from 'mongoose';
import { AuditLogModel } from '../models.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../utils/errors.js';

export const auditRouter = Router();

auditRouter.use(requireAuth);

auditRouter.get('/', async (req, res, next) => {
  try {
    const filter: Record<string, unknown> = {};
    if (typeof req.query.programId === 'string' && req.query.programId.trim()) {
      if (!Types.ObjectId.isValid(req.query.programId)) {
        throw new AppError(400, 'INVALID_ID', 'Invalid programId.');
      }
      filter.programId = new Types.ObjectId(req.query.programId);
    }
    if (typeof req.query.action === 'string' && req.query.action.trim()) {
      filter.action = req.query.action.trim();
    }
    if (typeof req.query.entityType === 'string' && req.query.entityType.trim()) {
      filter.entityType = req.query.entityType.trim();
    }

    const limitParam = Number(req.query.limit ?? 100);
    const limit = Number.isFinite(limitParam)
      ? Math.min(Math.max(1, Math.floor(limitParam)), 300)
      : 100;

    const logs = await AuditLogModel.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    res.json({
      logs: logs.map((l) => ({
        id: l._id.toString(),
        actorId: l.actorId ? l.actorId.toString() : null,
        actorEmail: l.actorEmail,
        actorName: l.actorName,
        actorRole: l.actorRole,
        action: l.action,
        entityType: l.entityType,
        entityId: l.entityId,
        programId: l.programId ? l.programId.toString() : null,
        details: l.details ?? {},
        createdAt: l.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});
