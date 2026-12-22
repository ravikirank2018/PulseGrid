import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';
import { runMigrations } from '../server/scripts/migrate.js';
import { runSeed } from '../server/scripts/seed.js';
import { AuditLogModel, CurriculumSnapshotModel } from '../server/models.js';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let authorToken = '';
let reviewerToken = '';
let adminToken = '';

beforeAll(async () => {
  process.env.JWT_SECRET = 'test-secret-curriculum-os-minimum-32-chars-long!!';
  process.env.MONGODB_DB_NAME = 'curriculum_os_test';
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
  await runMigrations();
  await runSeed();

  // Verify migrations & seed are idempotent.
  const migAgain = await runMigrations();
  expect(migAgain.applied).toHaveLength(0);
  const seedAgain = await runSeed();
  expect(seedAgain.usersCreated).toBe(0);
  expect(seedAgain.programsCreated).toBe(0);

  app = createApp();

  const login = async (email: string, password: string) => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email, password });
    expect(res.status).toBe(200);
    return res.body.token as string;
  };

  adminToken = await login('admin@curriculumos.edu', 'ChangeMeAdmin!2026');
  reviewerToken = await login('reviewer@curriculumos.edu', 'ChangeMeReviewer!2026');
  authorToken = await login('author@curriculumos.edu', 'ChangeMeAuthor!2026');
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

describe('API Auth, Governance, Immutability, OCC, and Audit Logging', () => {
  it('rejects unauthenticated requests and enforces role-based access control', async () => {
    const noAuth = await request(app).get('/api/programs');
    expect(noAuth.status).toBe(401);

    const authorListUsers = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${authorToken}`);
    expect(authorListUsers.status).toBe(403);

    const adminListUsers = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminListUsers.status).toBe(200);
    expect(adminListUsers.body.users.length).toBeGreaterThanOrEqual(3);
  });

  it('enforces immutable APPROVED snapshots at both API and Mongoose database levels', async () => {
    const snapsRes = await request(app)
      .get('/api/snapshots?status=APPROVED')
      .set('Authorization', `Bearer ${reviewerToken}`);
    expect(snapsRes.status).toBe(200);
    const approvedSnap = snapsRes.body.snapshots[0];
    expect(approvedSnap.status).toBe('APPROVED');

    // 1. API rejects PATCH on approved snapshot with 409 SNAPSHOT_IMMUTABLE
    const patchRes = await request(app)
      .patch(`/api/snapshots/${approvedSnap.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ expectedRevision: approvedSnap.revision, label: 'Tampered Label' });
    expect(patchRes.status).toBe(409);
    expect(patchRes.body.error.code).toBe('SNAPSHOT_IMMUTABLE');

    // 2. Direct Mongoose mutation bypass throws ImmutableSnapshotError
    await expect(
      CurriculumSnapshotModel.findByIdAndUpdate(approvedSnap.id, {
        $set: { label: 'Bypass Attempt' },
      })
    ).rejects.toThrow(/IMMUTABLE_SNAPSHOT/);

    await expect(
      CurriculumSnapshotModel.deleteOne({ _id: approvedSnap.id })
    ).rejects.toThrow(/IMMUTABLE_SNAPSHOT/);

    // 3. SHA-256 verification confirms snapshot content is still intact
    const verifyRes = await request(app)
      .get(`/api/snapshots/${approvedSnap.id}/verify`)
      .set('Authorization', `Bearer ${authorToken}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.verification.intact).toBe(true);
  });

  it('prevents silent lost updates under concurrent draft modifications (OCC)', async () => {
    const programsRes = await request(app)
      .get('/api/programs')
      .set('Authorization', `Bearer ${authorToken}`);
    const csProgram = programsRes.body.programs.find(
      (p: { code: string }) => p.code === 'CS-BS'
    );

    const draftRes = await request(app)
      .post(`/api/snapshots/programs/${csProgram.id}/drafts`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({ label: 'Concurrency Test Draft' });
    expect(draftRes.status).toBe(201);
    const draft = draftRes.body.snapshot;

    // Two parallel updates claiming the exact same revision
    const [r1, r2] = await Promise.all([
      request(app)
        .patch(`/api/snapshots/${draft.id}`)
        .set('Authorization', `Bearer ${authorToken}`)
        .send({ expectedRevision: draft.revision, label: 'Edit A' }),
      request(app)
        .patch(`/api/snapshots/${draft.id}`)
        .set('Authorization', `Bearer ${reviewerToken}`)
        .send({ expectedRevision: draft.revision, label: 'Edit B' }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);
    const conflict = r1.status === 409 ? r1 : r2;
    expect(conflict.body.error.code).toBe('CONCURRENT_MODIFICATION');
  });

  it('separates pre-existing warnings from introduced errors and enforces separation of duties', async () => {
    const snapsRes = await request(app)
      .get('/api/snapshots')
      .set('Authorization', `Bearer ${authorToken}`);
    // Seeded CS-BS v2 draft has a deliberate pre-existing CREDIT_OVERLOAD:SEM-4 warning.
    const csDraft = snapsRes.body.snapshots.find(
      (s: { programCode: string; versionNumber: number }) =>
        s.programCode === 'CS-BS' && s.versionNumber === 2
    );
    expect(csDraft).toBeTruthy();

    // 1. Simulate removing CS201 on CS-BS v2 -> must show pre-existing SEM-4 warning separately
    const simRes = await request(app)
      .post(`/api/snapshots/${csDraft.id}/simulate-removal`)
      .set('Authorization', `Bearer ${authorToken}`)
      .send({ courseCodes: ['CS201'] });
    expect(simRes.status).toBe(200);
    expect(simRes.body.report.directDependents).toContain('CS202');
    expect(simRes.body.report.allAffectedCourses).toContain('CS499');
    expect(
      simRes.body.report.violationDelta.preExisting.some(
        (v: { signature: string }) => v.signature === 'CREDIT_OVERLOAD:SEM-4'
      )
    ).toBe(true);
    expect(
      simRes.body.report.violationDelta.introduced.some(
        (v: { signature: string }) => v.signature === 'CREDIT_OVERLOAD:SEM-4'
      )
    ).toBe(false);

    // 2. Reviewer creates a proposal, then attempts to SELF-APPROVE -> must be 403!
    const propRes = await request(app)
      .post('/api/proposals')
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({
        baseSnapshotId: csDraft.id,
        title: 'Add Technical Writing Elective',
        rationale: 'Improve engineering documentation skills across upper-division courses.',
        operations: [
          {
            kind: 'ADD_COURSE',
            course: {
              code: 'ENG301',
              title: 'Technical Writing',
              credits: 2,
              semester: 5,
              category: 'ELECTIVE',
              department: 'Humanities',
            },
          },
        ],
      });
    expect(propRes.status).toBe(201);
    const createdProp = propRes.body.proposal;
    expect(createdProp.preview.introducedErrorsCount).toBe(0);
    expect(createdProp.preview.preExistingWarningsCount).toBeGreaterThanOrEqual(1);

    const selfApprove = await request(app)
      .post(`/api/proposals/${createdProp.id}/approve`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ expectedRevision: createdProp.revision, comment: 'Self approve try' });
    expect(selfApprove.status).toBe(403);
    expect(selfApprove.body.error.code).toBe('SELF_APPROVAL_FORBIDDEN');

    // 3. Another user (ADMIN) approves cleanly despite pre-existing warning!
    const approveRes = await request(app)
      .post(`/api/proposals/${createdProp.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ expectedRevision: createdProp.revision, comment: 'Looks solid.' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.proposal.status).toBe('APPROVED');
    expect(approveRes.body.proposal.resultingSnapshotId).toBeTruthy();

    // 4. Terminal proposal cannot be rejected or approved again
    const reApprove = await request(app)
      .post(`/api/proposals/${createdProp.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ expectedRevision: approveRes.body.proposal.revision });
    expect(reApprove.status).toBe(409);
  });

  it('blocks deleting or updating append-only audit log entries', async () => {
    const logsRes = await request(app)
      .get('/api/audit')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.logs.length).toBeGreaterThan(0);

    const entryId = logsRes.body.logs[0].id;
    await expect(
      AuditLogModel.findByIdAndUpdate(entryId, { $set: { action: 'TAMPERED' } })
    ).rejects.toThrow(/IMMUTABLE_AUDIT_LOG/);
    await expect(
      AuditLogModel.deleteOne({ _id: entryId })
    ).rejects.toThrow(/IMMUTABLE_AUDIT_LOG/);
  });

  it('exposes auth provider config and safely rejects unconfigured Google OAuth attempts', async () => {
    const cfgRes = await request(app).get('/api/auth/config');
    expect(cfgRes.status).toBe(200);
    expect(typeof cfgRes.body.googleEnabled).toBe('boolean');
    expect('adminContactEmail' in cfgRes.body).toBe(true);

    const prevClient = process.env.GOOGLE_CLIENT_ID;
    const prevViteClient = process.env.VITE_GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.VITE_GOOGLE_CLIENT_ID;
    try {
      const gRes = await request(app)
        .post('/api/auth/google')
        .send({ credential: 'fake-google-id-token-value-123456' });
      expect(gRes.status).toBe(503);
      expect(gRes.body.error.code).toBe('GOOGLE_AUTH_NOT_CONFIGURED');
    } finally {
      if (prevClient !== undefined) process.env.GOOGLE_CLIENT_ID = prevClient;
      if (prevViteClient !== undefined) process.env.VITE_GOOGLE_CLIENT_ID = prevViteClient;
    }
  });
});
