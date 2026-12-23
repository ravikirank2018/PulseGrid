import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { connectDatabase, disconnectDatabase } from '../db.js';
import {
  AuditLogModel,
  ChangeProposalModel,
  CurriculumSnapshotModel,
  FacultyModel,
  MigrationRecordModel,
  ProgramModel,
  TimetableModel,
  UserModel,
} from '../models.js';

export interface MigrationStep {
  id: string;
  description: string;
  up: () => Promise<void>;
}

const MIGRATIONS: MigrationStep[] = [
  {
    id: '001_create_core_indexes',
    description:
      'Synchronize unique and query indexes for users, programs, snapshots, proposals, and audit logs.',
    up: async () => {
      await Promise.all([
        UserModel.syncIndexes(),
        ProgramModel.syncIndexes(),
        CurriculumSnapshotModel.syncIndexes(),
        ChangeProposalModel.syncIndexes(),
        AuditLogModel.syncIndexes(),
        MigrationRecordModel.syncIndexes(),
      ]);
    },
  },
  {
    id: '002_add_audit_composite_index',
    description:
      'Ensure compound indexes for audit timeline queries and proposal review queue sorting.',
    up: async () => {
      await AuditLogModel.collection.createIndex(
        { programId: 1, createdAt: -1 },
        { name: 'idx_audit_program_created' }
      );
      await ChangeProposalModel.collection.createIndex(
        { programId: 1, status: 1, updatedAt: -1 },
        { name: 'idx_proposal_program_status_updated' }
      );
      await CurriculumSnapshotModel.collection.createIndex(
        { programId: 1, status: 1, versionNumber: -1 },
        { name: 'idx_snapshot_program_status_version' }
      );
    },
  },
  {
    id: '003_add_faculty_and_timetable_indexes',
    description:
      'Synchronize unique and cohort query indexes for faculty assignments and generated weekly timetables.',
    up: async () => {
      await Promise.all([
        FacultyModel.syncIndexes(),
        TimetableModel.syncIndexes(),
      ]);
    },
  },
];

export async function runMigrations(): Promise<{
  applied: string[];
  skipped: string[];
}> {
  const applied: string[] = [];
  const skipped: string[] = [];

  for (const step of MIGRATIONS) {
    const existing = await MigrationRecordModel.findOne({ id: step.id }).lean();
    if (existing) {
      skipped.push(step.id);
      continue;
    }
    await step.up();
    await MigrationRecordModel.create({
      id: step.id,
      description: step.description,
      appliedAt: new Date(),
    });
    applied.push(step.id);
  }

  return { applied, skipped };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  (async () => {
    try {
      await connectDatabase();
      const result = await runMigrations();
      console.log('[migrate] Complete:', JSON.stringify(result, null, 2));
    } catch (err) {
      console.error('[migrate] Failed:', err);
      process.exitCode = 1;
    } finally {
      await disconnectDatabase();
    }
  })();
}
