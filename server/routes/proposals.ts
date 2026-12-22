import { Router } from 'express';
import { Types } from 'mongoose';
import {
  analyzeCurriculum,
  applyOperations,
  diffCurricula,
} from '../../shared/graph.js';
import {
  ChangeProposalModel,
  CurriculumSnapshotModel,
  type IProgram,
  type IUser,
} from '../models.js';
import { type AuthedRequest, requireAuth, requireRole } from '../middleware/auth.js';
import { recordAudit } from '../services/audit.js';
import { computeSnapshotHash } from '../utils/hash.js';
import { AppError } from '../utils/errors.js';
import {
  CreateProposalSchema,
  ReviewProposalSchema,
} from '../utils/validation.js';
import type { ProposalOperation } from '../../shared/types.js';

export const proposalsRouter = Router();

proposalsRouter.use(requireAuth);

interface PopulatedProposal {
  _id: Types.ObjectId;
  programId: IProgram;
  baseSnapshotId: Types.ObjectId;
  baseSnapshotRevision: number;
  baseContentHash: string;
  title: string;
  rationale: string;
  operations: ProposalOperation[];
  status: string;
  revision: number;
  createdBy: IUser;
  reviewedBy: IUser | null;
  reviewedAt: Date | null;
  reviewComment: string;
  overrideReason: string;
  resultingSnapshotId: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

async function computeProposalAnalysis(prop: PopulatedProposal) {
  const baseSnap = await CurriculumSnapshotModel.findById(
    prop.baseSnapshotId
  ).lean();
  if (!baseSnap) return null;

  const baseGraph = {
    courses: baseSnap.courses,
    edges: baseSnap.edges,
    maxCreditsPerSemester: baseSnap.maxCreditsPerSemester,
  };
  const proposedGraph = applyOperations(baseGraph, prop.operations);
  const diff = diffCurricula(baseGraph, proposedGraph);
  const proposedAnalysis = analyzeCurriculum(proposedGraph);
  const staleBaseline = baseSnap.contentHash !== prop.baseContentHash;

  return {
    baseVersionNumber: baseSnap.versionNumber,
    baseStatus: baseSnap.status,
    staleBaseline,
    diff,
    proposedSummary: {
      courseCount: proposedAnalysis.nodeCount,
      edgeCount: proposedAnalysis.edgeCount,
      totalCredits: proposedAnalysis.totalCredits,
      errorCount: proposedAnalysis.errorCount,
      warningCount: proposedAnalysis.warningCount,
      isDAG: proposedAnalysis.isDAG,
      integrityScore: proposedAnalysis.integrityScore,
    },
    introducedErrorsCount: diff.violationDelta.introduced.filter(
      (v) => v.severity === 'ERROR'
    ).length,
    preExistingErrorsCount: diff.violationDelta.preExisting.filter(
      (v) => v.severity === 'ERROR'
    ).length,
    preExistingWarningsCount: diff.violationDelta.preExisting.filter(
      (v) => v.severity === 'WARNING'
    ).length,
    resolvedCount: diff.violationDelta.resolved.length,
  };
}

function formatUser(user: IUser | null) {
  if (!user) return null;
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

proposalsRouter.get('/', async (req, res, next) => {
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

    const docs = await ChangeProposalModel.find(filter)
      .populate('programId')
      .populate('createdBy', 'name email role')
      .populate('reviewedBy', 'name email role')
      .sort({ updatedAt: -1 })
      .lean<PopulatedProposal[]>();

    const proposals = await Promise.all(
      docs.map(async (p) => {
        const preview = await computeProposalAnalysis(p);
        return {
          id: p._id.toString(),
          programId: p.programId._id.toString(),
          programCode: p.programId.code,
          programName: p.programId.name,
          baseSnapshotId: p.baseSnapshotId.toString(),
          baseSnapshotRevision: p.baseSnapshotRevision,
          baseContentHash: p.baseContentHash,
          title: p.title,
          rationale: p.rationale,
          operations: p.operations,
          status: p.status,
          revision: p.revision,
          createdBy: formatUser(p.createdBy),
          reviewedBy: formatUser(p.reviewedBy),
          reviewedAt: p.reviewedAt ? p.reviewedAt.toISOString() : null,
          reviewComment: p.reviewComment,
          overrideReason: p.overrideReason,
          resultingSnapshotId: p.resultingSnapshotId
            ? p.resultingSnapshotId.toString()
            : null,
          preview,
          createdAt: p.createdAt.toISOString(),
          updatedAt: p.updatedAt.toISOString(),
        };
      })
    );

    res.json({ proposals });
  } catch (err) {
    next(err);
  }
});

proposalsRouter.post(
  '/',
  requireRole('AUTHOR', 'REVIEWER', 'ADMIN'),
  async (req: AuthedRequest, res, next) => {
    try {
      const parsed = CreateProposalSchema.parse(req.body);
      const baseSnap = await CurriculumSnapshotModel.findById(
        parsed.baseSnapshotId
      ).lean();
      if (!baseSnap) {
        throw new AppError(404, 'SNAPSHOT_NOT_FOUND', 'Base snapshot not found.');
      }

      const status = parsed.submitForReview ? 'IN_REVIEW' : 'DRAFT';
      const created = await ChangeProposalModel.create({
        programId: baseSnap.programId,
        baseSnapshotId: baseSnap._id,
        baseSnapshotRevision: baseSnap.revision,
        baseContentHash: baseSnap.contentHash,
        title: parsed.title,
        rationale: parsed.rationale,
        operations: parsed.operations,
        status,
        revision: 1,
        createdBy: new Types.ObjectId(req.user!.id),
      });

      await recordAudit({
        actor: req.user!,
        action: 'PROPOSAL_CREATED',
        entityType: 'ChangeProposal',
        entityId: created._id.toString(),
        programId: baseSnap.programId,
        details: {
          title: parsed.title,
          baseSnapshotId: baseSnap._id.toString(),
          baseVersionNumber: baseSnap.versionNumber,
          operationCount: parsed.operations.length,
          status,
        },
      });

      const doc = await ChangeProposalModel.findById(created._id)
        .populate('programId')
        .populate('createdBy', 'name email role')
        .populate('reviewedBy', 'name email role')
        .lean<PopulatedProposal>();

      const preview = doc ? await computeProposalAnalysis(doc) : null;

      res.status(201).json({
        proposal: doc
          ? {
              id: doc._id.toString(),
              programId: doc.programId._id.toString(),
              programCode: doc.programId.code,
              programName: doc.programId.name,
              baseSnapshotId: doc.baseSnapshotId.toString(),
              baseSnapshotRevision: doc.baseSnapshotRevision,
              baseContentHash: doc.baseContentHash,
              title: doc.title,
              rationale: doc.rationale,
              operations: doc.operations,
              status: doc.status,
              revision: doc.revision,
              createdBy: formatUser(doc.createdBy),
              reviewedBy: formatUser(doc.reviewedBy),
              reviewedAt: null,
              reviewComment: '',
              overrideReason: '',
              resultingSnapshotId: null,
              preview,
              createdAt: doc.createdAt.toISOString(),
              updatedAt: doc.updatedAt.toISOString(),
            }
          : null,
      });
    } catch (err) {
      next(err);
    }
  }
);

proposalsRouter.post(
  '/:id/approve',
  requireRole('REVIEWER', 'ADMIN'),
  async (req: AuthedRequest, res, next) => {
    try {
      const parsed = ReviewProposalSchema.parse(req.body);
      const proposal = await ChangeProposalModel.findById(req.params.id).lean();
      if (!proposal) {
        throw new AppError(404, 'PROPOSAL_NOT_FOUND', 'Proposal not found.');
      }

      if (proposal.status !== 'IN_REVIEW') {
        throw new AppError(
          409,
          'INVALID_PROPOSAL_STATE',
          `Cannot approve proposal in state ${proposal.status}. Only IN_REVIEW proposals may be approved.`
        );
      }

      // Separation of duties: proposal creator CANNOT self-approve their own proposal!
      if (proposal.createdBy.toString() === req.user!.id) {
        throw new AppError(
          403,
          'SELF_APPROVAL_FORBIDDEN',
          'Separation of duties violation: you cannot approve your own change proposal.'
        );
      }

      if (proposal.revision !== parsed.expectedRevision) {
        throw new AppError(
          409,
          'CONCURRENT_MODIFICATION',
          `Proposal was modified concurrently (expected revision ${parsed.expectedRevision}, current revision ${proposal.revision}).`,
          { currentRevision: proposal.revision }
        );
      }

      const baseSnap = await CurriculumSnapshotModel.findById(
        proposal.baseSnapshotId
      ).lean();
      if (!baseSnap) {
        throw new AppError(404, 'BASE_SNAPSHOT_NOT_FOUND', 'Base snapshot no longer exists.');
      }

      if (baseSnap.contentHash !== proposal.baseContentHash) {
        throw new AppError(
          409,
          'STALE_BASELINE',
          'Base snapshot has changed since this proposal was created. Re-create or rebase the proposal.'
        );
      }

      const baseGraph = {
        courses: baseSnap.courses,
        edges: baseSnap.edges,
        maxCreditsPerSemester: baseSnap.maxCreditsPerSemester,
      };
      const proposedGraph = applyOperations(baseGraph, proposal.operations);
      const diff = diffCurricula(baseGraph, proposedGraph);

      // CRITICAL: Only INTRODUCED errors block approval.
      // Pre-existing violations are explicitly tracked and MUST NOT be falsely attributed to this change.
      const introducedErrors = diff.violationDelta.introduced.filter(
        (v) => v.severity === 'ERROR'
      );
      if (introducedErrors.length > 0) {
        if (!parsed.overrideReason || parsed.overrideReason.trim().length < 10) {
          throw new AppError(
            422,
            'INTRODUCED_ERRORS_BLOCK',
            `Proposal introduces ${introducedErrors.length} new blocking error(s). Resolve them or provide an ADMIN overrideReason (min 10 chars).`,
            {
              introducedErrors,
              preExistingCount: diff.violationDelta.preExisting.length,
            }
          );
        }
        if (req.user!.role !== 'ADMIN') {
          throw new AppError(
            403,
            'ADMIN_OVERRIDE_REQUIRED',
            'Only an ADMIN can approve a proposal that introduces blocking errors.'
          );
        }
      }

      // Compute next snapshot version and persist a NEW immutable APPROVED snapshot.
      const latestSnap = await CurriculumSnapshotModel.findOne({
        programId: proposal.programId,
      })
        .sort({ versionNumber: -1 })
        .select('versionNumber')
        .lean();
      const nextVersion = (latestSnap?.versionNumber ?? 0) + 1;
      const newHash = computeSnapshotHash(proposedGraph);
      const approvedAt = new Date();

      const updatedProposal = await ChangeProposalModel.findOneAndUpdate(
        {
          _id: proposal._id,
          status: 'IN_REVIEW',
          revision: parsed.expectedRevision,
        },
        {
          $set: {
            status: 'APPROVED',
            reviewedBy: new Types.ObjectId(req.user!.id),
            reviewedAt: approvedAt,
            reviewComment: parsed.comment,
            overrideReason: parsed.overrideReason,
          },
          $inc: { revision: 1 },
        },
        { new: true }
      );

      if (!updatedProposal) {
        throw new AppError(
          409,
          'CONCURRENT_MODIFICATION',
          'Proposal was reviewed or modified concurrently.'
        );
      }

      const resultingSnapshot = await CurriculumSnapshotModel.create({
        programId: proposal.programId,
        versionNumber: nextVersion,
        label: `v${nextVersion} — ${proposal.title}`,
        status: 'APPROVED',
        revision: 1,
        maxCreditsPerSemester: proposedGraph.maxCreditsPerSemester,
        courses: proposedGraph.courses,
        edges: proposedGraph.edges,
        contentHash: newHash,
        parentSnapshotId: baseSnap._id,
        createdBy: proposal.createdBy,
        approvedBy: new Types.ObjectId(req.user!.id),
        approvedAt,
      });

      updatedProposal.resultingSnapshotId = resultingSnapshot._id;
      await updatedProposal.save();

      await recordAudit({
        actor: req.user!,
        action: 'PROPOSAL_APPROVED',
        entityType: 'ChangeProposal',
        entityId: proposal._id.toString(),
        programId: proposal.programId,
        details: {
          title: proposal.title,
          baseVersionNumber: baseSnap.versionNumber,
          resultingSnapshotId: resultingSnapshot._id.toString(),
          resultingVersionNumber: nextVersion,
          resultingContentHash: newHash,
          introducedViolations: diff.violationDelta.introduced.length,
          preExistingViolations: diff.violationDelta.preExisting.length,
          resolvedViolations: diff.violationDelta.resolved.length,
          overrideReason: parsed.overrideReason || null,
        },
      });

      res.json({
        proposal: {
          id: updatedProposal._id.toString(),
          status: updatedProposal.status,
          revision: updatedProposal.revision,
          resultingSnapshotId: resultingSnapshot._id.toString(),
          resultingVersionNumber: nextVersion,
          resultingContentHash: newHash,
          reviewedAt: approvedAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

proposalsRouter.post(
  '/:id/reject',
  requireRole('REVIEWER', 'ADMIN'),
  async (req: AuthedRequest, res, next) => {
    try {
      const parsed = ReviewProposalSchema.parse(req.body);
      if (!parsed.comment || parsed.comment.trim().length < 5) {
        throw new AppError(
          422,
          'REJECTION_REASON_REQUIRED',
          'Rejecting a proposal requires a review comment (at least 5 characters).'
        );
      }

      const proposal = await ChangeProposalModel.findById(req.params.id).lean();
      if (!proposal) {
        throw new AppError(404, 'PROPOSAL_NOT_FOUND', 'Proposal not found.');
      }

      if (proposal.status !== 'IN_REVIEW') {
        throw new AppError(
          409,
          'INVALID_PROPOSAL_STATE',
          `Cannot reject proposal in state ${proposal.status}.`
        );
      }

      if (proposal.revision !== parsed.expectedRevision) {
        throw new AppError(
          409,
          'CONCURRENT_MODIFICATION',
          `Proposal was modified concurrently (expected revision ${parsed.expectedRevision}, current revision ${proposal.revision}).`
        );
      }

      const updated = await ChangeProposalModel.findOneAndUpdate(
        {
          _id: proposal._id,
          status: 'IN_REVIEW',
          revision: parsed.expectedRevision,
        },
        {
          $set: {
            status: 'REJECTED',
            reviewedBy: new Types.ObjectId(req.user!.id),
            reviewedAt: new Date(),
            reviewComment: parsed.comment.trim(),
          },
          $inc: { revision: 1 },
        },
        { new: true }
      );

      if (!updated) {
        throw new AppError(
          409,
          'CONCURRENT_MODIFICATION',
          'Proposal was modified concurrently.'
        );
      }

      await recordAudit({
        actor: req.user!,
        action: 'PROPOSAL_REJECTED',
        entityType: 'ChangeProposal',
        entityId: updated._id.toString(),
        programId: updated.programId,
        details: { title: updated.title, comment: parsed.comment.trim() },
      });

      res.json({
        proposal: {
          id: updated._id.toString(),
          status: updated.status,
          revision: updated.revision,
          reviewComment: updated.reviewComment,
          reviewedAt: updated.reviewedAt?.toISOString() ?? null,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

proposalsRouter.post(
  '/:id/withdraw',
  requireRole('AUTHOR', 'REVIEWER', 'ADMIN'),
  async (req: AuthedRequest, res, next) => {
    try {
      const proposal = await ChangeProposalModel.findById(req.params.id).lean();
      if (!proposal) {
        throw new AppError(404, 'PROPOSAL_NOT_FOUND', 'Proposal not found.');
      }

      if (
        proposal.createdBy.toString() !== req.user!.id &&
        req.user!.role !== 'ADMIN'
      ) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Only the proposal creator or an ADMIN can withdraw this proposal.'
        );
      }

      if (proposal.status !== 'DRAFT' && proposal.status !== 'IN_REVIEW') {
        throw new AppError(
          409,
          'INVALID_PROPOSAL_STATE',
          `Cannot withdraw proposal in terminal state ${proposal.status}.`
        );
      }

      const updated = await ChangeProposalModel.findOneAndUpdate(
        { _id: proposal._id, status: { $in: ['DRAFT', 'IN_REVIEW'] } },
        { $set: { status: 'WITHDRAWN' }, $inc: { revision: 1 } },
        { new: true }
      );

      if (!updated) {
        throw new AppError(409, 'CONCURRENT_MODIFICATION', 'Proposal state changed concurrently.');
      }

      await recordAudit({
        actor: req.user!,
        action: 'PROPOSAL_WITHDRAWN',
        entityType: 'ChangeProposal',
        entityId: updated._id.toString(),
        programId: updated.programId,
        details: { title: updated.title },
      });

      res.json({
        proposal: {
          id: updated._id.toString(),
          status: updated.status,
          revision: updated.revision,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);
