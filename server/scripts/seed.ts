import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { connectDatabase, disconnectDatabase } from '../db.js';
import {
  AuditLogModel,
  ChangeProposalModel,
  CurriculumSnapshotModel,
  type IUser,
  ProgramModel,
  UserModel,
} from '../models.js';
import { computeSnapshotHash } from '../utils/hash.js';
import { runMigrations } from './migrate.js';
import type { CourseNode, DependencyEdge, UserRole } from '../../shared/types.js';

interface SeedUserSpec {
  email: string;
  password: string;
  name: string;
  role: UserRole;
}

const CS_COURSES_V1: CourseNode[] = [
  {
    code: 'MATH101',
    title: 'Calculus I',
    credits: 4,
    semester: 1,
    category: 'FOUNDATION',
    department: 'Mathematics',
    description: 'Limits, derivatives, and foundational integral calculus.',
  },
  {
    code: 'CS101',
    title: 'Introduction to Programming',
    credits: 4,
    semester: 1,
    category: 'CORE',
    department: 'Computer Science',
    description: 'Structured programming, control flow, and problem solving.',
  },
  {
    code: 'CS102',
    title: 'Discrete Structures',
    credits: 3,
    semester: 2,
    category: 'FOUNDATION',
    department: 'Computer Science',
    description: 'Logic, proofs, sets, relations, and elementary graph theory.',
  },
  {
    code: 'CS201',
    title: 'Data Structures & Algorithms',
    credits: 4,
    semester: 2,
    category: 'CORE',
    department: 'Computer Science',
    description: 'Trees, graphs, hashing, sorting, and asymptotic complexity.',
  },
  {
    code: 'MATH201',
    title: 'Linear Algebra',
    credits: 3,
    semester: 2,
    category: 'FOUNDATION',
    department: 'Mathematics',
    description: 'Matrices, vector spaces, eigenvalues, and linear transformations.',
  },
  {
    code: 'CS202',
    title: 'Computer Architecture',
    credits: 4,
    semester: 3,
    category: 'CORE',
    department: 'Computer Science',
    description: 'Digital logic, ISA, pipelining, and memory hierarchy.',
  },
  {
    code: 'CS203',
    title: 'Software Engineering',
    credits: 3,
    semester: 3,
    category: 'CORE',
    department: 'Computer Science',
    description: 'Lifecycle processes, testing, architecture, and version control.',
  },
  {
    code: 'CS301',
    title: 'Operating Systems',
    credits: 4,
    semester: 4,
    category: 'CORE',
    department: 'Computer Science',
    description: 'Processes, concurrency, virtual memory, and file systems.',
  },
  {
    code: 'CS302',
    title: 'Database Systems',
    credits: 4,
    semester: 4,
    category: 'CORE',
    department: 'Computer Science',
    description: 'Relational algebra, indexing, transactions, and NoSQL storage.',
  },
  {
    code: 'CS303',
    title: 'Machine Learning',
    credits: 4,
    semester: 4,
    category: 'ELECTIVE',
    department: 'Computer Science',
    description: 'Supervised and unsupervised learning, evaluation, and regularization.',
  },
  {
    code: 'CS401',
    title: 'Distributed Systems',
    credits: 4,
    semester: 5,
    category: 'CORE',
    department: 'Computer Science',
    description: 'Consensus, replication, fault tolerance, and distributed clocks.',
  },
  {
    code: 'CS402',
    title: 'Compiler Design',
    credits: 3,
    semester: 5,
    category: 'ELECTIVE',
    department: 'Computer Science',
    description: 'Lexing, parsing, semantic analysis, and code generation.',
  },
  {
    code: 'CS403',
    title: 'AI Governance & Ethics',
    credits: 2,
    semester: 5,
    category: 'ELECTIVE',
    department: 'Computer Science',
    description: 'Fairness, interpretability, and regulatory compliance for AI systems.',
  },
  {
    code: 'CS499',
    title: 'Senior Capstone Project',
    credits: 6,
    semester: 6,
    category: 'CAPSTONE',
    department: 'Computer Science',
    description: 'Team-based engineering capstone integrating systems and software rigor.',
  },
];

const CS_EDGES_V1: DependencyEdge[] = [
  { prerequisiteCode: 'CS101', courseCode: 'CS201', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS102', courseCode: 'CS301', type: 'PREREQUISITE' },
  { prerequisiteCode: 'MATH101', courseCode: 'MATH201', type: 'PREREQUISITE' },
  { prerequisiteCode: 'MATH101', courseCode: 'CS102', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS201', courseCode: 'CS202', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS201', courseCode: 'CS203', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS201', courseCode: 'CS302', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS201', courseCode: 'CS303', type: 'PREREQUISITE' },
  { prerequisiteCode: 'MATH201', courseCode: 'CS303', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS202', courseCode: 'CS301', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS301', courseCode: 'CS401', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS302', courseCode: 'CS401', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS202', courseCode: 'CS402', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS303', courseCode: 'CS403', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS203', courseCode: 'CS499', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS401', courseCode: 'CS499', type: 'PREREQUISITE' },
];

const DS_COURSES_V1: CourseNode[] = [
  {
    code: 'STAT101',
    title: 'Probability & Statistics',
    credits: 4,
    semester: 1,
    category: 'FOUNDATION',
    department: 'Statistics',
    description: 'Random variables, distributions, hypothesis testing, and inference.',
  },
  {
    code: 'DS101',
    title: 'Python for Data Science',
    credits: 4,
    semester: 1,
    category: 'CORE',
    department: 'Data Science',
    description: 'Data wrangling, visualization, and reproducible notebooks.',
  },
  {
    code: 'DS201',
    title: 'Applied Regression Modeling',
    credits: 4,
    semester: 2,
    category: 'CORE',
    department: 'Statistics',
    description: 'Linear, logistic, and generalized additive modeling.',
  },
  {
    code: 'DS202',
    title: 'Data Engineering Pipelines',
    credits: 4,
    semester: 2,
    category: 'CORE',
    department: 'Data Science',
    description: 'ETL orchestration, schema validation, and analytical storage.',
  },
  {
    code: 'DS301',
    title: 'Deep Learning Foundations',
    credits: 4,
    semester: 3,
    category: 'CORE',
    department: 'Data Science',
    description: 'Neural networks, optimization, CNNs, and transformer architectures.',
  },
  {
    code: 'DS302',
    title: 'Causal Inference',
    credits: 3,
    semester: 3,
    category: 'ELECTIVE',
    department: 'Statistics',
    description: 'Potential outcomes, DAGs, instrumental variables, and A/B testing.',
  },
  {
    code: 'DS401',
    title: 'MLOps & Model Governance',
    credits: 3,
    semester: 4,
    category: 'CORE',
    department: 'Data Science',
    description: 'Model registries, drift monitoring, lineage, and auditability.',
  },
  {
    code: 'DS499',
    title: 'Data Science Capstone',
    credits: 6,
    semester: 4,
    category: 'CAPSTONE',
    department: 'Data Science',
    description: 'End-to-end applied analytics system with stakeholder review.',
  },
];

const DS_EDGES_V1: DependencyEdge[] = [
  { prerequisiteCode: 'STAT101', courseCode: 'DS201', type: 'PREREQUISITE' },
  { prerequisiteCode: 'DS101', courseCode: 'DS201', type: 'PREREQUISITE' },
  { prerequisiteCode: 'DS101', courseCode: 'DS202', type: 'PREREQUISITE' },
  { prerequisiteCode: 'DS201', courseCode: 'DS301', type: 'PREREQUISITE' },
  { prerequisiteCode: 'DS201', courseCode: 'DS302', type: 'PREREQUISITE' },
  { prerequisiteCode: 'DS202', courseCode: 'DS401', type: 'PREREQUISITE' },
  { prerequisiteCode: 'DS301', courseCode: 'DS401', type: 'PREREQUISITE' },
  { prerequisiteCode: 'DS401', courseCode: 'DS499', type: 'PREREQUISITE' },
];

export async function runSeed(): Promise<{
  usersCreated: number;
  programsCreated: number;
  snapshotsCreated: number;
  proposalsCreated: number;
}> {
  await runMigrations();

  const seedUsers: SeedUserSpec[] = [
    {
      email: (process.env.SEED_ADMIN_EMAIL ?? 'admin@curriculumos.edu').toLowerCase(),
      password: process.env.SEED_ADMIN_PASSWORD ?? 'ChangeMeAdmin!2026',
      name: process.env.SEED_ADMIN_NAME ?? 'Dr. Elena Vance',
      role: 'ADMIN',
    },
    {
      email: (process.env.SEED_REVIEWER_EMAIL ?? 'reviewer@curriculumos.edu').toLowerCase(),
      password: process.env.SEED_REVIEWER_PASSWORD ?? 'ChangeMeReviewer!2026',
      name: process.env.SEED_REVIEWER_NAME ?? 'Prof. Marcus Chen',
      role: 'REVIEWER',
    },
    {
      email: (process.env.SEED_AUTHOR_EMAIL ?? 'author@curriculumos.edu').toLowerCase(),
      password: process.env.SEED_AUTHOR_PASSWORD ?? 'ChangeMeAuthor!2026',
      name: process.env.SEED_AUTHOR_NAME ?? 'Dr. Priya Nair',
      role: 'AUTHOR',
    },
  ];

  let usersCreated = 0;
  const userDocs = new Map<UserRole, IUser>();

  for (const spec of seedUsers) {
    let existing = await UserModel.findOne({ email: spec.email });
    if (!existing) {
      const passwordHash = await bcrypt.hash(spec.password, 10);
      existing = await UserModel.create({
        email: spec.email,
        name: spec.name,
        passwordHash,
        role: spec.role,
      });
      usersCreated += 1;
    }
    userDocs.set(spec.role, existing);
  }

  const admin = userDocs.get('ADMIN')!;
  const reviewer = userDocs.get('REVIEWER')!;
  const author = userDocs.get('AUTHOR')!;

  let programsCreated = 0;
  let snapshotsCreated = 0;
  let proposalsCreated = 0;

  // --- Program 1: B.S. Computer Science ---
  let csProgram = await ProgramModel.findOne({ code: 'CS-BS' });
  if (!csProgram) {
    csProgram = await ProgramModel.create({
      code: 'CS-BS',
      name: 'B.S. Computer Science',
      department: 'Computer Science',
      degreeLevel: 'Undergraduate',
      description:
        'Accredited undergraduate computer science track covering foundations, systems, data, and senior capstone.',
      maxCreditsPerSemester: 21,
      revision: 1,
      createdBy: admin._id,
    });
    programsCreated += 1;
  }

  let csSnapV1 = await CurriculumSnapshotModel.findOne({
    programId: csProgram._id,
    versionNumber: 1,
  });
  if (!csSnapV1) {
    const hash = computeSnapshotHash({
      courses: CS_COURSES_V1,
      edges: CS_EDGES_V1,
      maxCreditsPerSemester: 21,
    });
    csSnapV1 = await CurriculumSnapshotModel.create({
      programId: csProgram._id,
      versionNumber: 1,
      label: 'AY 2026-27 Approved Baseline',
      status: 'APPROVED',
      revision: 1,
      maxCreditsPerSemester: 21,
      courses: CS_COURSES_V1,
      edges: CS_EDGES_V1,
      contentHash: hash,
      parentSnapshotId: null,
      createdBy: author._id,
      approvedBy: reviewer._id,
      approvedAt: new Date('2026-08-15T10:00:00.000Z'),
    });
    snapshotsCreated += 1;

    await AuditLogModel.create({
      actorId: reviewer._id,
      actorEmail: reviewer.email,
      actorName: reviewer.name,
      actorRole: reviewer.role,
      action: 'SNAPSHOT_APPROVED',
      entityType: 'CurriculumSnapshot',
      entityId: csSnapV1._id.toString(),
      programId: csProgram._id,
      details: { versionNumber: 1, label: csSnapV1.label, contentHash: hash, seeded: true },
    });
  }

  // Draft v2 contains one deliberate pre-existing warning (orphaned elective capstone lab? No: let's add a pre-existing CREDIT_OVERLOAD in Semester 4 via an extra elective)
  // so QA reviewers can test pre-existing vs introduced violation attribution immediately!
  let csSnapV2 = await CurriculumSnapshotModel.findOne({
    programId: csProgram._id,
    versionNumber: 2,
  });
  if (!csSnapV2) {
    const draftCourses: CourseNode[] = [
      ...CS_COURSES_V1,
      {
        code: 'CS304',
        title: 'Cloud Infrastructure Lab',
        credits: 5,
        semester: 4,
        category: 'ELECTIVE',
        department: 'Computer Science',
        description: 'Container orchestration and observability workshop.',
      },
      {
        code: 'CS305',
        title: 'Security Engineering',
        credits: 5,
        semester: 4,
        category: 'ELECTIVE',
        department: 'Computer Science',
        description: 'Threat modeling, cryptography basics, and secure coding.',
      },
    ];
    // Sem 4 now has 4+4+4+5+5 = 22 credits > 21 (deliberate pre-existing WARNING: CREDIT_OVERLOAD:SEM-4)
    const draftEdges: DependencyEdge[] = [
      ...CS_EDGES_V1,
      { prerequisiteCode: 'CS203', courseCode: 'CS304', type: 'PREREQUISITE' },
      { prerequisiteCode: 'CS201', courseCode: 'CS305', type: 'PREREQUISITE' },
    ];
    const hash = computeSnapshotHash({
      courses: draftCourses,
      edges: draftEdges,
      maxCreditsPerSemester: 21,
    });
    csSnapV2 = await CurriculumSnapshotModel.create({
      programId: csProgram._id,
      versionNumber: 2,
      label: 'AY 2027-28 Working Draft',
      status: 'DRAFT',
      revision: 1,
      maxCreditsPerSemester: 21,
      courses: draftCourses,
      edges: draftEdges,
      contentHash: hash,
      parentSnapshotId: csSnapV1._id,
      createdBy: author._id,
    });
    snapshotsCreated += 1;

    await AuditLogModel.create({
      actorId: author._id,
      actorEmail: author.email,
      actorName: author.name,
      actorRole: author.role,
      action: 'SNAPSHOT_DRAFT_CREATED',
      entityType: 'CurriculumSnapshot',
      entityId: csSnapV2._id.toString(),
      programId: csProgram._id,
      details: { versionNumber: 2, parentVersion: 1, seeded: true },
    });
  }

  // --- Program 2: B.S. Data Science ---
  let dsProgram = await ProgramModel.findOne({ code: 'DS-BS' });
  if (!dsProgram) {
    dsProgram = await ProgramModel.create({
      code: 'DS-BS',
      name: 'B.S. Data Science',
      department: 'Data Science',
      degreeLevel: 'Undergraduate',
      description:
        'Interdisciplinary program spanning statistical inference, data engineering, ML, and governance.',
      maxCreditsPerSemester: 21,
      revision: 1,
      createdBy: admin._id,
    });
    programsCreated += 1;
  }

  let dsSnapV1 = await CurriculumSnapshotModel.findOne({
    programId: dsProgram._id,
    versionNumber: 1,
  });
  if (!dsSnapV1) {
    const hash = computeSnapshotHash({
      courses: DS_COURSES_V1,
      edges: DS_EDGES_V1,
      maxCreditsPerSemester: 21,
    });
    dsSnapV1 = await CurriculumSnapshotModel.create({
      programId: dsProgram._id,
      versionNumber: 1,
      label: 'AY 2026-27 Approved Baseline',
      status: 'APPROVED',
      revision: 1,
      maxCreditsPerSemester: 21,
      courses: DS_COURSES_V1,
      edges: DS_EDGES_V1,
      contentHash: hash,
      parentSnapshotId: null,
      createdBy: author._id,
      approvedBy: reviewer._id,
      approvedAt: new Date('2026-08-20T14:30:00.000Z'),
    });
    snapshotsCreated += 1;

    await AuditLogModel.create({
      actorId: reviewer._id,
      actorEmail: reviewer.email,
      actorName: reviewer.name,
      actorRole: reviewer.role,
      action: 'SNAPSHOT_APPROVED',
      entityType: 'CurriculumSnapshot',
      entityId: dsSnapV1._id.toString(),
      programId: dsProgram._id,
      details: { versionNumber: 1, label: dsSnapV1.label, contentHash: hash, seeded: true },
    });
  }

  // Sample in-review proposal against CS v2 demonstrating real impact & delta attribution
  const existingProp = await ChangeProposalModel.findOne({
    programId: csProgram._id,
    title: 'Add Distributed Security Seminar in Semester 5',
  });
  if (!existingProp && csSnapV2) {
    const prop = await ChangeProposalModel.create({
      programId: csProgram._id,
      baseSnapshotId: csSnapV2._id,
      baseSnapshotRevision: csSnapV2.revision,
      baseContentHash: csSnapV2.contentHash,
      title: 'Add Distributed Security Seminar in Semester 5',
      rationale:
        'Introduce an elective seminar building directly on Operating Systems and Security Engineering to strengthen cloud security readiness.',
      operations: [
        {
          kind: 'ADD_COURSE',
          course: {
            code: 'CS405',
            title: 'Distributed Security Seminar',
            credits: 3,
            semester: 5,
            category: 'ELECTIVE',
            department: 'Computer Science',
            description: 'Zero-trust architectures, attestation, and secure consensus.',
          },
        },
        {
          kind: 'ADD_EDGE',
          edge: {
            prerequisiteCode: 'CS301',
            courseCode: 'CS405',
            type: 'PREREQUISITE',
          },
        },
        {
          kind: 'ADD_EDGE',
          edge: {
            prerequisiteCode: 'CS305',
            courseCode: 'CS405',
            type: 'PREREQUISITE',
          },
        },
      ],
      status: 'IN_REVIEW',
      revision: 1,
      createdBy: author._id,
    });
    proposalsCreated += 1;

    await AuditLogModel.create({
      actorId: author._id,
      actorEmail: author.email,
      actorName: author.name,
      actorRole: author.role,
      action: 'PROPOSAL_CREATED',
      entityType: 'ChangeProposal',
      entityId: prop._id.toString(),
      programId: csProgram._id,
      details: { title: prop.title, status: prop.status, seeded: true },
    });
  }

  return { usersCreated, programsCreated, snapshotsCreated, proposalsCreated };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  (async () => {
    try {
      await connectDatabase();
      const summary = await runSeed();
      console.log('[seed] Complete:', JSON.stringify(summary, null, 2));
      console.log(
        '[seed] Demo accounts ready (check .env for configured passwords):',
        '\n  ADMIN:    ' + (process.env.SEED_ADMIN_EMAIL ?? 'admin@curriculumos.edu'),
        '\n  REVIEWER: ' + (process.env.SEED_REVIEWER_EMAIL ?? 'reviewer@curriculumos.edu'),
        '\n  AUTHOR:   ' + (process.env.SEED_AUTHOR_EMAIL ?? 'author@curriculumos.edu')
      );
    } catch (err) {
      console.error('[seed] Failed:', err);
      process.exitCode = 1;
    } finally {
      await disconnectDatabase();
    }
  })();
}
