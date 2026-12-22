import { Router } from 'express';
import { Types } from 'mongoose';
import {
  analyzeCurriculum,
  analyzeRemovalImpact,
  diffCurricula,
  normalizeGraph,
} from '../../shared/graph.js';
import { CurriculumSnapshotModel, ProgramModel } from '../models.js';
import { type AuthedRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { recordAudit } from '../services/audit.js';
import {
  loadPopulatedSnapshot,
  serializeSnapshotDetail,
  serializeSnapshotSummary,
  verifySnapshotIntegrity,
} from '../services/snapshotService.js';
import { computeSnapshotHash } from '../utils/hash.js';
import { AppError } from '../utils/errors.js';
import {
  ApproveSnapshotSchema,
  CreateDraftSnapshotSchema,
  RemovalSimulationSchema,
  UpdateDraftSnapshotSchema,
} from '../utils/validation.js';

export const snapshotsRouter = Router();

snapshotsRouter.use(requireAuth);

snapshotsRouter.get('/', async (req, res, next) => {
  try {
    const filter: Record<string, unknown> = {};
    if (typeof req.query.programId === 'string' && req.query.programId.trim()) {
      if (!Types.ObjectId.isValid(req.query.programId)) {
        throw new AppError(400, 'INVALID_ID', 'Invalid programId.');
      }
      filter.programId = new Types.ObjectId(req.query.programId);
    }
    if (typeof req.query.status === 'string' && req.query.status.trim()) {
      filter.status = req.query.status.toUpperCase();
    }

    const docs = await CurriculumSnapshotModel.find(filter)
      .populate('programId')
      .populate('createdBy', 'name email role')
      .populate('approvedBy', 'name email role')
      .sort({ programId: 1, versionNumber: -1 })
      .lean();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const snapshots = docs.map((d) => serializeSnapshotSummary(d as any));
    res.json({ snapshots });
  } catch (err) {
    next(err);
  }
});

snapshotsRouter.get('/:id', async (req, res, next) => {
  try {
    const snap = await loadPopulatedSnapshot(String(req.params.id));
    res.json({ snapshot: serializeSnapshotDetail(snap) });
  } catch (err) {
    next(err);
  }
});

snapshotsRouter.post(
  '/programs/:programId/drafts',
  requireRole('AUTHOR', 'REVIEWER', 'ADMIN'),
  async (req: AuthedRequest, res, next) => {
    try {
      const parsed = CreateDraftSnapshotSchema.parse(req.body);
      const program = await ProgramModel.findById(req.params.programId).lean();
      if (!program) {
        throw new AppError(404, 'PROGRAM_NOT_FOUND', 'Program not found.');
      }

      const latest = await CurriculumSnapshotModel.findOne({
        programId: program._id,
      })
        .sort({ versionNumber: -1 })
        .lean();

      const parent = parsed.parentSnapshotId
        ? await CurriculumSnapshotModel.findOne({
            _id: parsed.parentSnapshotId,
            programId: program._id,
          }).lean()
        : latest;

      if (parsed.parentSnapshotId && !parent) {
        throw new AppError(404, 'PARENT_SNAPSHOT_NOT_FOUND', 'Parent snapshot not found in this program.');
      }

      const nextVersion = (latest?.versionNumber ?? 0) + 1;
      const courses = parent?.courses ?? [];
      const edges = parent?.edges ?? [];
      const maxCreditsPerSemester =
        parsed.maxCreditsPerSemester ??
        parent?.maxCreditsPerSemester ??
        program.maxCreditsPerSemester;

      const contentHash = computeSnapshotHash({
        courses,
        edges,
        maxCreditsPerSemester,
      });

      const created = await CurriculumSnapshotModel.create({
        programId: program._id,
        versionNumber: nextVersion,
        label: parsed.label,
        status: 'DRAFT',
        revision: 1,
        maxCreditsPerSemester,
        courses,
        edges,
        contentHash,
        parentSnapshotId: parent?._id ?? null,
        createdBy: req.user!.id,
      });

      await recordAudit({
        actor: req.user!,
        action: 'SNAPSHOT_DRAFT_CREATED',
        entityType: 'CurriculumSnapshot',
        entityId: created._id.toString(),
        programId: program._id,
        details: {
          versionNumber: nextVersion,
          label: parsed.label,
          parentSnapshotId: parent?._id.toString() ?? null,
        },
      });

      const populated = await loadPopulatedSnapshot(created._id.toString());
      res.status(201).json({ snapshot: serializeSnapshotDetail(populated) });
    } catch (err) {
      next(err);
    }
  }
);

snapshotsRouter.patch(
  '/:id',
  requireRole('AUTHOR', 'REVIEWER', 'ADMIN'),
  async (req: AuthedRequest, res, next) => {
    try {
      const parsed = UpdateDraftSnapshotSchema.parse(req.body);
      const snapshotId = String(req.params.id);

      const current = await CurriculumSnapshotModel.findById(snapshotId).lean();
      if (!current) {
        throw new AppError(404, 'SNAPSHOT_NOT_FOUND', 'Curriculum snapshot not found.');
      }

      if (current.status !== 'DRAFT') {
        throw new AppError(
          409,
          'SNAPSHOT_IMMUTABLE',
          `Snapshot v${current.versionNumber} is ${current.status} and cannot be modified. Create a new draft snapshot instead.`
        );
      }

      if (current.revision !== parsed.expectedRevision) {
        throw new AppError(
          409,
          'CONCURRENT_MODIFICATION',
          `Conflict: snapshot was modified by another request (expected revision ${parsed.expectedRevision}, current revision ${current.revision}). Reload and retry.`,
          {
            expectedRevision: parsed.expectedRevision,
            currentRevision: current.revision,
          }
        );
      }

      const normalized = normalizeGraph({
        courses: parsed.courses ?? current.courses,
        edges: parsed.edges ?? current.edges,
        maxCreditsPerSemester:
          parsed.maxCreditsPerSemester ?? current.maxCreditsPerSemester,
      });

      const newHash = computeSnapshotHash(normalized);
      const updatedLabel = parsed.label ?? current.label;

      const updated = await CurriculumSnapshotModel.findOneAndUpdate(
        {
          _id: current._id,
          status: 'DRAFT',
          revision: parsed.expectedRevision,
        },
        {
          $set: {
            label: updatedLabel,
            maxCreditsPerSemester: normalized.maxCreditsPerSemester,
            courses: normalized.courses,
            edges: normalized.edges,
            contentHash: newHash,
          },
          $inc: { revision: 1 },
        },
        { new: true, runValidators: true }
      );

      if (!updated) {
        const latest = await CurriculumSnapshotModel.findById(snapshotId)
          .select('status revision')
          .lean();
        if (latest && latest.status !== 'DRAFT') {
          throw new AppError(
            409,
            'SNAPSHOT_IMMUTABLE',
            'Snapshot was approved concurrently and is now immutable.'
          );
        }
        throw new AppError(
          409,
          'CONCURRENT_MODIFICATION',
          'Snapshot was modified concurrently. Please reload and retry.',
          { currentRevision: latest?.revision ?? null }
        );
      }

      await recordAudit({
        actor: req.user!,
        action: 'SNAPSHOT_DRAFT_UPDATED',
        entityType: 'CurriculumSnapshot',
        entityId: updated._id.toString(),
        programId: updated.programId,
        details: {
          versionNumber: updated.versionNumber,
          revision: updated.revision,
          courseCount: normalized.courses.length,
          edgeCount: normalized.edges.length,
          contentHash: newHash,
        },
      });

      const populated = await loadPopulatedSnapshot(updated._id.toString());
      res.json({ snapshot: serializeSnapshotDetail(populated) });
    } catch (err) {
      next(err);
    }
  }
);

snapshotsRouter.post(
  '/:id/approve',
  requireRole('REVIEWER', 'ADMIN'),
  async (req: AuthedRequest, res, next) => {
    try {
      const parsed = ApproveSnapshotSchema.parse(req.body);
      const snapshotId = String(req.params.id);

      const current = await CurriculumSnapshotModel.findById(snapshotId).lean();
      if (!current) {
        throw new AppError(404, 'SNAPSHOT_NOT_FOUND', 'Curriculum snapshot not found.');
      }

      if (current.status !== 'DRAFT') {
        throw new AppError(
          409,
          'SNAPSHOT_IMMUTABLE',
          `Snapshot v${current.versionNumber} is already ${current.status}.`
        );
      }

      if (current.createdBy.toString() === req.user!.id && req.user!.role !== 'ADMIN') {
        throw new AppError(
          403,
          'SELF_APPROVAL_FORBIDDEN',
          'Reviewers cannot approve a draft snapshot they authored.'
        );
      }

      if (current.revision !== parsed.expectedRevision) {
        throw new AppError(
          409,
          'CONCURRENT_MODIFICATION',
          `Conflict: expected revision ${parsed.expectedRevision}, current revision ${current.revision}.`,
          { currentRevision: current.revision }
        );
      }

      const analysis = analyzeCurriculum({
        courses: current.courses,
        edges: current.edges,
        maxCreditsPerSemester: current.maxCreditsPerSemester,
      });

      if (analysis.errorCount > 0 && (!parsed.overrideReason || parsed.overrideReason.trim().length < 10)) {
        throw new AppError(
          422,
          'VALIDATION_ERRORS_BLOCK_APPROVAL',
          `Cannot approve snapshot with ${analysis.errorCount} blocking structural error(s). Resolve them first or provide an explicit overrideReason (min 10 chars).`,
          { violations: analysis.violations.filter((v) => v.severity === 'ERROR') }
        );
      }

      if (analysis.errorCount > 0 && req.user!.role !== 'ADMIN') {
        throw new AppError(
          403,
          'ADMIN_OVERRIDE_REQUIRED',
          'Only an ADMIN may override blocking structural errors during approval.'
        );
      }

      const finalHash = computeSnapshotHash({
        courses: current.courses,
        edges: current.edges,
        maxCreditsPerSemester: current.maxCreditsPerSemester,
      });

      const approvedAt = new Date();
      const updated = await CurriculumSnapshotModel.findOneAndUpdate(
        {
          _id: current._id,
          status: 'DRAFT',
          revision: parsed.expectedRevision,
        },
        {
          $set: {
            status: 'APPROVED',
            contentHash: finalHash,
            approvedBy: new Types.ObjectId(req.user!.id),
            approvedAt,
          },
          $inc: { revision: 1 },
        },
        { new: true }
      );

      if (!updated) {
        throw new AppError(
          409,
          'CONCURRENT_MODIFICATION',
          'Snapshot state changed concurrently. Please reload.'
        );
      }

      await recordAudit({
        actor: req.user!,
        action: 'SNAPSHOT_APPROVED',
        entityType: 'CurriculumSnapshot',
        entityId: updated._id.toString(),
        programId: updated.programId,
        details: {
          versionNumber: updated.versionNumber,
          contentHash: finalHash,
          errorCount: analysis.errorCount,
          warningCount: analysis.warningCount,
          overrideReason: parsed.overrideReason ?? null,
        },
      });

      const populated = await loadPopulatedSnapshot(updated._id.toString());
      res.json({ snapshot: serializeSnapshotDetail(populated) });
    } catch (err) {
      next(err);
    }
  }
);

snapshotsRouter.get('/:id/verify', async (req, res, next) => {
  try {
    const verification = await verifySnapshotIntegrity(String(req.params.id));
    res.json({ verification });
  } catch (err) {
    next(err);
  }
});

snapshotsRouter.get('/:id/diff/:otherId', async (req, res, next) => {
  try {
    const [baseline, proposed] = await Promise.all([
      loadPopulatedSnapshot(String(req.params.id)),
      loadPopulatedSnapshot(String(req.params.otherId)),
    ]);

    const diff = diffCurricula(
      {
        courses: baseline.courses,
        edges: baseline.edges,
        maxCreditsPerSemester: baseline.maxCreditsPerSemester,
      },
      {
        courses: proposed.courses,
        edges: proposed.edges,
        maxCreditsPerSemester: proposed.maxCreditsPerSemester,
      }
    );

    res.json({
      baseline: serializeSnapshotSummary(baseline),
      proposed: serializeSnapshotSummary(proposed),
      diff,
    });
  } catch (err) {
    next(err);
  }
});

snapshotsRouter.post('/:id/simulate-removal', async (req, res, next) => {
  try {
    const parsed = RemovalSimulationSchema.parse(req.body);
    const snap = await CurriculumSnapshotModel.findById(req.params.id).lean();
    if (!snap) {
      throw new AppError(404, 'SNAPSHOT_NOT_FOUND', 'Curriculum snapshot not found.');
    }

    const report = analyzeRemovalImpact(
      {
        courses: snap.courses,
        edges: snap.edges,
        maxCreditsPerSemester: snap.maxCreditsPerSemester,
      },
      parsed.courseCodes,
      { cascadeDeleteEdges: parsed.cascadeDeleteEdges }
    );

    res.json({ report });
  } catch (err) {
    next(err);
  }
});
