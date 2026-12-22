import { analyzeCurriculum } from '../../shared/graph.js';
import type {
  SnapshotDetailDTO,
  SnapshotSummaryDTO,
  UserRole,
} from '../../shared/types.js';
import {
  CurriculumSnapshotModel,
  type ICurriculumSnapshot,
  type IProgram,
  type IUser,
} from '../models.js';
import { computeSnapshotHash } from '../utils/hash.js';
import { AppError } from '../utils/errors.js';

interface PopulatedSnapshot
  extends Omit<ICurriculumSnapshot, 'programId' | 'createdBy' | 'approvedBy'> {
  programId: IProgram;
  createdBy: IUser;
  approvedBy: IUser | null;
}

function mapUserRef(user: IUser) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role as UserRole,
  };
}

export function serializeSnapshotSummary(
  snap: PopulatedSnapshot
): SnapshotSummaryDTO {
  const analysis = analyzeCurriculum({
    courses: snap.courses,
    edges: snap.edges,
    maxCreditsPerSemester: snap.maxCreditsPerSemester,
  });

  return {
    id: snap._id.toString(),
    programId: snap.programId._id.toString(),
    programCode: snap.programId.code,
    programName: snap.programId.name,
    versionNumber: snap.versionNumber,
    label: snap.label,
    status: snap.status,
    revision: snap.revision,
    contentHash: snap.contentHash,
    parentSnapshotId: snap.parentSnapshotId
      ? snap.parentSnapshotId.toString()
      : null,
    maxCreditsPerSemester: snap.maxCreditsPerSemester,
    courseCount: analysis.nodeCount,
    edgeCount: analysis.edgeCount,
    totalCredits: analysis.totalCredits,
    errorCount: analysis.errorCount,
    warningCount: analysis.warningCount,
    isDAG: analysis.isDAG,
    integrityScore: analysis.integrityScore,
    createdBy: mapUserRef(snap.createdBy),
    approvedBy: snap.approvedBy ? mapUserRef(snap.approvedBy) : null,
    approvedAt: snap.approvedAt ? snap.approvedAt.toISOString() : null,
    createdAt: snap.createdAt.toISOString(),
    updatedAt: snap.updatedAt.toISOString(),
  };
}

export function serializeSnapshotDetail(
  snap: PopulatedSnapshot
): SnapshotDetailDTO {
  const analysis = analyzeCurriculum({
    courses: snap.courses,
    edges: snap.edges,
    maxCreditsPerSemester: snap.maxCreditsPerSemester,
  });

  return {
    ...serializeSnapshotSummary(snap),
    courses: snap.courses.map((c) => ({
      code: c.code,
      title: c.title,
      credits: c.credits,
      semester: c.semester,
      category: c.category,
      department: c.department,
      description: c.description ?? '',
      imageUrl: c.imageUrl ?? '',
    })),
    edges: snap.edges.map((e) => ({
      prerequisiteCode: e.prerequisiteCode,
      courseCode: e.courseCode,
      type: e.type,
    })),
    analysis,
  };
}

export async function loadPopulatedSnapshot(
  snapshotId: string
): Promise<PopulatedSnapshot> {
  const doc = await CurriculumSnapshotModel.findById(snapshotId)
    .populate('programId')
    .populate('createdBy', 'name email role')
    .populate('approvedBy', 'name email role')
    .lean<PopulatedSnapshot | null>();

  if (!doc) {
    throw new AppError(404, 'SNAPSHOT_NOT_FOUND', 'Curriculum snapshot not found.');
  }
  return doc;
}

export async function verifySnapshotIntegrity(snapshotId: string): Promise<{
  snapshotId: string;
  status: string;
  storedHash: string;
  computedHash: string;
  intact: boolean;
  verifiedAt: string;
}> {
  const snap = await CurriculumSnapshotModel.findById(snapshotId).lean();
  if (!snap) {
    throw new AppError(404, 'SNAPSHOT_NOT_FOUND', 'Curriculum snapshot not found.');
  }
  const computedHash = computeSnapshotHash({
    courses: snap.courses,
    edges: snap.edges,
    maxCreditsPerSemester: snap.maxCreditsPerSemester,
  });

  return {
    snapshotId: snap._id.toString(),
    status: snap.status,
    storedHash: snap.contentHash,
    computedHash,
    intact: snap.contentHash === computedHash,
    verifiedAt: new Date().toISOString(),
  };
}
