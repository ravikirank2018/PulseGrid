import { Router } from 'express';
import {
  ChangeProposalModel,
  CurriculumSnapshotModel,
  ProgramModel,
} from '../models.js';
import { type AuthedRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { recordAudit } from '../services/audit.js';
import { computeSnapshotHash } from '../utils/hash.js';
import { AppError } from '../utils/errors.js';
import { CreateProgramSchema } from '../utils/validation.js';
import { analyzeCurriculum } from '../../shared/graph.js';

export const programsRouter = Router();

programsRouter.use(requireAuth);

programsRouter.get('/', async (_req, res, next) => {
  try {
    const programs = await ProgramModel.find().sort({ code: 1 }).lean();

    const enriched = await Promise.all(
      programs.map(async (program) => {
        const snapshots = await CurriculumSnapshotModel.find({
          programId: program._id,
        })
          .sort({ versionNumber: -1 })
          .lean();

        const pendingProposalsCount = await ChangeProposalModel.countDocuments({
          programId: program._id,
          status: 'IN_REVIEW',
        });

        const latestApproved = snapshots.find((s) => s.status === 'APPROVED') ?? null;
        const latestDraft = snapshots.find((s) => s.status === 'DRAFT') ?? null;
        const activeSnap = latestDraft ?? latestApproved ?? snapshots[0] ?? null;

        const analysis = activeSnap
          ? analyzeCurriculum({
              courses: activeSnap.courses,
              edges: activeSnap.edges,
              maxCreditsPerSemester: activeSnap.maxCreditsPerSemester,
            })
          : null;

        return {
          id: program._id.toString(),
          code: program.code,
          name: program.name,
          department: program.department,
          degreeLevel: program.degreeLevel,
          description: program.description,
          adminEmail: program.adminEmail ?? '',
          maxCreditsPerSemester: program.maxCreditsPerSemester,
          revision: program.revision,
          snapshotCount: snapshots.length,
          approvedSnapshotCount: snapshots.filter((s) => s.status === 'APPROVED').length,
          draftSnapshotCount: snapshots.filter((s) => s.status === 'DRAFT').length,
          pendingProposalsCount,
          latestApprovedVersion: latestApproved?.versionNumber ?? null,
          latestDraftVersion: latestDraft?.versionNumber ?? null,
          metrics: analysis
            ? {
                courseCount: analysis.nodeCount,
                edgeCount: analysis.edgeCount,
                totalCredits: analysis.totalCredits,
                errorCount: analysis.errorCount,
                warningCount: analysis.warningCount,
                isDAG: analysis.isDAG,
                integrityScore: analysis.integrityScore,
                maxDepth: analysis.maxDepth,
                criticalPathLength: analysis.criticalPathLength,
              }
            : {
                courseCount: 0,
                edgeCount: 0,
                totalCredits: 0,
                errorCount: 0,
                warningCount: 0,
                isDAG: true,
                integrityScore: 100,
                maxDepth: 0,
                criticalPathLength: 0,
              },
          createdAt: program.createdAt.toISOString(),
          updatedAt: program.updatedAt.toISOString(),
        };
      })
    );

    res.json({ programs: enriched });
  } catch (err) {
    next(err);
  }
});

programsRouter.post(
  '/',
  requireRole('AUTHOR', 'REVIEWER', 'ADMIN'),
  async (req: AuthedRequest, res, next) => {
    try {
      const parsed = CreateProgramSchema.parse(req.body);
      const code = parsed.code.toUpperCase();

      const existing = await ProgramModel.findOne({ code }).lean();
      if (existing) {
        throw new AppError(409, 'PROGRAM_EXISTS', `Program ${code} already exists.`);
      }

      const program = await ProgramModel.create({
        code,
        name: parsed.name,
        department: parsed.department,
        degreeLevel: parsed.degreeLevel,
        description: parsed.description,
        adminEmail: (parsed.adminEmail ?? '').toLowerCase(),
        maxCreditsPerSemester: parsed.maxCreditsPerSemester,
        revision: 1,
        createdBy: req.user!.id,
      });

      const initialHash = computeSnapshotHash({
        courses: [],
        edges: [],
        maxCreditsPerSemester: program.maxCreditsPerSemester,
      });

      const initialSnapshot = await CurriculumSnapshotModel.create({
        programId: program._id,
        versionNumber: 1,
        label: 'Initial Working Draft',
        status: 'DRAFT',
        revision: 1,
        maxCreditsPerSemester: program.maxCreditsPerSemester,
        courses: [],
        edges: [],
        contentHash: initialHash,
        parentSnapshotId: null,
        createdBy: req.user!.id,
      });

      await recordAudit({
        actor: req.user!,
        action: 'PROGRAM_CREATED',
        entityType: 'Program',
        entityId: program._id.toString(),
        programId: program._id,
        details: { code: program.code, name: program.name, initialSnapshotId: initialSnapshot._id.toString() },
      });

      res.status(201).json({
        program: {
          id: program._id.toString(),
          code: program.code,
          name: program.name,
          department: program.department,
          degreeLevel: program.degreeLevel,
          description: program.description,
          adminEmail: program.adminEmail ?? '',
          maxCreditsPerSemester: program.maxCreditsPerSemester,
          revision: program.revision,
        },
        initialSnapshotId: initialSnapshot._id.toString(),
      });
    } catch (err) {
      next(err);
    }
  }
);

programsRouter.get('/:id', async (req, res, next) => {
  try {
    const program = await ProgramModel.findById(req.params.id).lean();
    if (!program) {
      throw new AppError(404, 'PROGRAM_NOT_FOUND', 'Program not found.');
    }
    res.json({
      program: {
        id: program._id.toString(),
        code: program.code,
        name: program.name,
        department: program.department,
        degreeLevel: program.degreeLevel,
        description: program.description,
        adminEmail: program.adminEmail ?? '',
        maxCreditsPerSemester: program.maxCreditsPerSemester,
        revision: program.revision,
        createdAt: program.createdAt.toISOString(),
        updatedAt: program.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});
