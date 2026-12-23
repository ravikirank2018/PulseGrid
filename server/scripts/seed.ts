import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { connectDatabase, disconnectDatabase } from '../db.js';
import {
  AuditLogModel,
  ChangeProposalModel,
  CurriculumSnapshotModel,
  FacultyModel,
  HackathonEventModel,
  HigherEdPathModel,
  type IUser,
  OutcomeMappingModel,
  PlacementRecordModel,
  ProgramModel,
  QuestionBankItemModel,
  ResearchPaperModel,
  StartupIdeaModel,
  TimetableModel,
  UserModel,
} from '../models.js';
import { computeSnapshotHash } from '../utils/hash.js';
import { runMigrations } from './migrate.js';
import {
  DEFAULT_ROOMS,
  DEFAULT_TIME_SLOTS,
  DEFAULT_WEEKDAYS,
  generateTimetable,
} from '../../shared/timetable.js';
import type {
  CourseNode,
  DependencyEdge,
  TimetableEntry,
  UserRole,
  Weekday,
} from '../../shared/types.js';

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

const GIT_COURSES: CourseNode[] = [
  // Semester 1
  { code: 'MA101', title: 'Engineering Mathematics I', credits: 4, semester: 1, category: 'FOUNDATION', department: 'Mathematics', description: 'Differential calculus, matrices, and eigenvalues for engineers.' },
  { code: 'PH101', title: 'Applied Physics', credits: 3, semester: 1, category: 'FOUNDATION', department: 'Physics', description: 'Optics, semiconductors, and quantum fundamentals.' },
  { code: 'CS111', title: 'C Programming & Problem Solving', credits: 4, semester: 1, category: 'CORE', department: 'CSE', description: 'Structured programming, pointers, memory, and algorithmic thinking.' },
  { code: 'EC101', title: 'Digital Logic & Circuits', credits: 3, semester: 1, category: 'CORE', department: 'ECE', description: 'Boolean algebra, logic gates, combinational and sequential circuits.' },
  // Semester 2
  { code: 'MA102', title: 'Discrete Mathematics', credits: 4, semester: 2, category: 'FOUNDATION', department: 'Mathematics', description: 'Logic, graphs, combinatorics, and recurrence relations.' },
  { code: 'CS121', title: 'Data Structures & Lab', credits: 4, semester: 2, category: 'CORE', department: 'CSE', description: 'Stacks, queues, trees, heaps, graphs, and hands-on lab sessions.' },
  { code: 'CS122', title: 'Object-Oriented Programming', credits: 3, semester: 2, category: 'CORE', department: 'CSE', description: 'Classes, polymorphism, generics, and design patterns in Java.' },
  { code: 'HS102', title: 'Technical Communication', credits: 2, semester: 2, category: 'ELECTIVE', department: 'Humanities', description: 'Engineering writing, documentation, and presentation skills.' },
  // Semester 3
  { code: 'CS211', title: 'Design & Analysis of Algorithms', credits: 4, semester: 3, category: 'CORE', department: 'CSE', description: 'Divide-and-conquer, greedy, DP, and NP-completeness.' },
  { code: 'CS212', title: 'Database Management Systems & Lab', credits: 4, semester: 3, category: 'CORE', department: 'CSE', description: 'SQL, normalization, indexing, ACID transactions, and NoSQL lab.' },
  { code: 'CS213', title: 'Operating Systems', credits: 4, semester: 3, category: 'CORE', department: 'CSE', description: 'Scheduling, concurrency, deadlocks, paging, and filesystems.' },
  { code: 'CS214', title: 'Computer Organization', credits: 3, semester: 3, category: 'CORE', department: 'CSE', description: 'ISA, pipelining, caches, and microarchitecture.' },
  // Semester 4
  { code: 'CS221', title: 'Computer Networks', credits: 4, semester: 4, category: 'CORE', department: 'CSE', description: 'OSI/TCP-IP, routing, congestion control, and socket programming.' },
  { code: 'CS222', title: 'Software Engineering', credits: 3, semester: 4, category: 'CORE', department: 'CSE', description: 'Agile workflows, testing, architecture, and CI/CD.' },
  { code: 'CS223', title: 'Machine Learning & Lab', credits: 4, semester: 4, category: 'ELECTIVE', department: 'AI & DS', description: 'Regression, trees, neural nets, evaluation metrics, and Python lab.' },
  { code: 'CS299', title: 'Mini Project & Seminar', credits: 3, semester: 4, category: 'CAPSTONE', department: 'CSE', description: 'Team capstone delivering a tested full-stack software system.' },
];

const GIT_EDGES: DependencyEdge[] = [
  { prerequisiteCode: 'MA101', courseCode: 'MA102', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS111', courseCode: 'CS121', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS111', courseCode: 'CS122', type: 'PREREQUISITE' },
  { prerequisiteCode: 'EC101', courseCode: 'CS214', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS121', courseCode: 'CS211', type: 'PREREQUISITE' },
  { prerequisiteCode: 'MA102', courseCode: 'CS211', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS121', courseCode: 'CS212', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS121', courseCode: 'CS213', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS214', courseCode: 'CS213', type: 'COREQUISITE' },
  { prerequisiteCode: 'CS213', courseCode: 'CS221', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS122', courseCode: 'CS222', type: 'PREREQUISITE' },
  { prerequisiteCode: 'MA102', courseCode: 'CS223', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS211', courseCode: 'CS223', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS212', courseCode: 'CS299', type: 'PREREQUISITE' },
  { prerequisiteCode: 'CS222', courseCode: 'CS299', type: 'COREQUISITE' },
];

interface SeedFacultySpec {
  employeeId: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  subjects: string[];
  maxHoursPerWeek: number;
  availability: Weekday[];
  avatarColor: string;
}

const GIT_FACULTY: SeedFacultySpec[] = [
  { employeeId: 'GIT-F01', name: 'Dr. Aarav Sharma', email: 'aarav.sharma@greenfield.edu', department: 'Mathematics', designation: 'Professor', subjects: ['MA101', 'MA102'], maxHoursPerWeek: 16, availability: ['MON', 'TUE', 'WED', 'THU', 'FRI'], avatarColor: '#d8ccf8' },
  { employeeId: 'GIT-F02', name: 'Prof. Meera Iyer', email: 'meera.iyer@greenfield.edu', department: 'Physics', designation: 'Associate Professor', subjects: ['PH101', 'HS102'], maxHoursPerWeek: 14, availability: ['MON', 'TUE', 'WED', 'THU', 'FRI'], avatarColor: '#fde68a' },
  { employeeId: 'GIT-F03', name: 'Dr. Rohan Kulkarni', email: 'rohan.kulkarni@greenfield.edu', department: 'CSE', designation: 'Professor', subjects: ['CS111', 'CS121'], maxHoursPerWeek: 16, availability: ['MON', 'TUE', 'WED', 'THU', 'FRI'], avatarColor: '#f9c6cf' },
  { employeeId: 'GIT-F04', name: 'Prof. Kavita Rao', email: 'kavita.rao@greenfield.edu', department: 'ECE', designation: 'Assistant Professor', subjects: ['EC101', 'CS214'], maxHoursPerWeek: 16, availability: ['MON', 'TUE', 'WED', 'THU', 'FRI'], avatarColor: '#cde7d8' },
  { employeeId: 'GIT-F05', name: 'Dr. Vikram Menon', email: 'vikram.menon@greenfield.edu', department: 'CSE', designation: 'Professor', subjects: ['CS211', 'CS213'], maxHoursPerWeek: 16, availability: ['MON', 'TUE', 'WED', 'THU', 'FRI'], avatarColor: '#bfdbfe' },
  { employeeId: 'GIT-F06', name: 'Prof. Ananya Deshmukh', email: 'ananya.d@greenfield.edu', department: 'CSE', designation: 'Associate Professor', subjects: ['CS122', 'CS212'], maxHoursPerWeek: 16, availability: ['MON', 'TUE', 'WED', 'THU', 'FRI'], avatarColor: '#d8ccf8' },
  { employeeId: 'GIT-F07', name: 'Dr. Siddharth Nair', email: 'siddharth.nair@greenfield.edu', department: 'AI & DS', designation: 'Assistant Professor', subjects: ['CS223', 'CS221'], maxHoursPerWeek: 16, availability: ['MON', 'TUE', 'WED', 'THU', 'FRI'], avatarColor: '#fde68a' },
  { employeeId: 'GIT-F08', name: 'Prof. Neha Gupta', email: 'neha.gupta@greenfield.edu', department: 'CSE', designation: 'Assistant Professor', subjects: ['CS222', 'CS299'], maxHoursPerWeek: 14, availability: ['MON', 'TUE', 'WED', 'THU', 'FRI'], avatarColor: '#f9c6cf' },
];

export async function runSeed(): Promise<{
  usersCreated: number;
  programsCreated: number;
  snapshotsCreated: number;
  proposalsCreated: number;
  facultyCreated: number;
  timetablesCreated: number;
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
  let facultyCreated = 0;
  let timetablesCreated = 0;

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

  // --- College Showcase: Greenfield Institute of Technology (B.Tech CSE) ---
  let gitProgram = await ProgramModel.findOne({ code: 'GIT-CSE' });
  if (!gitProgram) {
    gitProgram = await ProgramModel.create({
      code: 'GIT-CSE',
      name: 'Greenfield Institute — B.Tech CSE',
      department: 'Computer Science & Engineering',
      degreeLevel: 'Undergraduate',
      description:
        'Complete 4-semester college curriculum with full subject set, faculty roster, prerequisite graph, and generated weekly timetables.',
      adminEmail: 'hod.cse@greenfield.edu',
      maxCreditsPerSemester: 21,
      revision: 1,
      createdBy: admin._id,
    });
    programsCreated += 1;
  }

  let gitSnap = await CurriculumSnapshotModel.findOne({
    programId: gitProgram._id,
    versionNumber: 1,
  });
  if (!gitSnap) {
    const hash = computeSnapshotHash({
      courses: GIT_COURSES,
      edges: GIT_EDGES,
      maxCreditsPerSemester: 21,
    });
    gitSnap = await CurriculumSnapshotModel.create({
      programId: gitProgram._id,
      versionNumber: 1,
      label: 'Academic Year 2026-27 Curriculum',
      status: 'DRAFT',
      revision: 1,
      maxCreditsPerSemester: 21,
      courses: GIT_COURSES,
      edges: GIT_EDGES,
      contentHash: hash,
      parentSnapshotId: null,
      createdBy: author._id,
    });
    snapshotsCreated += 1;
  }

  const gitFacultyDocs: Array<{
    id: string;
    name: string;
    subjects: string[];
    maxHoursPerWeek: number;
    availability: Weekday[];
  }> = [];

  for (const spec of GIT_FACULTY) {
    let f = await FacultyModel.findOne({
      programId: gitProgram._id,
      employeeId: spec.employeeId,
    });
    if (!f) {
      f = await FacultyModel.create({
        programId: gitProgram._id,
        ...spec,
        createdBy: admin._id,
      });
      facultyCreated += 1;
    }
    gitFacultyDocs.push({
      id: f._id.toString(),
      name: f.name,
      subjects: f.subjects,
      maxHoursPerWeek: f.maxHoursPerWeek,
      availability: f.availability,
    });
  }

  // Generate real conflict-free weekly timetables for Semesters 1–4.
  const accumulatedEntries: TimetableEntry[] = [];
  for (const sem of [1, 2, 3, 4]) {
    const existingTt = await TimetableModel.findOne({
      programId: gitProgram._id,
      semester: sem,
    }).lean();
    if (existingTt) {
      accumulatedEntries.push(...(existingTt.entries ?? []));
      continue;
    }
    const gen = generateTimetable({
      courses: GIT_COURSES,
      semester: sem,
      faculty: gitFacultyDocs,
      days: DEFAULT_WEEKDAYS,
      slots: DEFAULT_TIME_SLOTS,
      rooms: DEFAULT_ROOMS,
      existingEntries: accumulatedEntries,
    });
    await TimetableModel.create({
      programId: gitProgram._id,
      semester: sem,
      title: `Greenfield CSE — Semester ${sem} Timetable`,
      days: DEFAULT_WEEKDAYS,
      slots: DEFAULT_TIME_SLOTS,
      rooms: DEFAULT_ROOMS,
      entries: gen.entries,
      unplaced: gen.unplaced,
      facultyHours: gen.facultyHours,
      totalSessionsRequested: gen.totalSessionsRequested,
      totalSessionsPlaced: gen.totalSessionsPlaced,
      hasConflicts: gen.hasConflicts,
      generatedBy: admin._id,
      generatedAt: new Date(),
    });
    accumulatedEntries.push(...gen.entries);
    timetablesCreated += 1;
  }

  // Seed extended Hub records for Greenfield Institute (idempotent).
  if ((await PlacementRecordModel.countDocuments({ programId: gitProgram._id })) === 0) {
    await PlacementRecordModel.insertMany([
      { programId: gitProgram._id, studentName: 'Aarav Patel', rollNumber: 'GIT26CS01', batch: '2026', codingScore: 92, aptitudeScore: 86, communicationScore: 88, overallScore: 89, skills: ['DSA', 'React', 'Node.js', 'SQL'], targetRole: 'Software Engineer', company: 'Google', packageLpa: 28, status: 'PLACED' },
      { programId: gitProgram._id, studentName: 'Diya Nair', rollNumber: 'GIT26CS02', batch: '2026', codingScore: 85, aptitudeScore: 90, communicationScore: 91, overallScore: 88, skills: ['Python', 'ML', 'SQL', 'Statistics'], targetRole: 'ML Engineer', company: 'Microsoft', packageLpa: 24, status: 'PLACED' },
      { programId: gitProgram._id, studentName: 'Karthik Reddy', rollNumber: 'GIT26CS03', batch: '2026', codingScore: 78, aptitudeScore: 82, communicationScore: 76, overallScore: 79, skills: ['Java', 'Spring Boot', 'Docker'], targetRole: 'Backend Developer', company: 'Atlassian', packageLpa: 18, status: 'INTERVIEWING' },
      { programId: gitProgram._id, studentName: 'Sneha Kulkarni', rollNumber: 'GIT26CS04', batch: '2026', codingScore: 81, aptitudeScore: 74, communicationScore: 84, overallScore: 80, skills: ['TypeScript', 'Cloud', 'DBMS'], targetRole: 'Full-Stack Engineer', company: 'Razorpay', packageLpa: 16, status: 'READY' },
      { programId: gitProgram._id, studentName: 'Rohan Verma', rollNumber: 'GIT26CS05', batch: '2026', codingScore: 62, aptitudeScore: 70, communicationScore: 72, overallScore: 67, skills: ['C', 'HTML/CSS', 'Git'], targetRole: 'Frontend Intern', company: '', packageLpa: 0, status: 'PREPARING' },
    ]);
  }

  if ((await HackathonEventModel.countDocuments({ programId: gitProgram._id })) === 0) {
    await HackathonEventModel.insertMany([
      { programId: gitProgram._id, title: 'Smart India Hackathon — Campus Round', organizer: 'Ministry of Education / GIT', type: 'HACKATHON', mode: 'IN_PERSON', location: 'GIT Innovation Hall', eventDate: '2027-01-18', deadline: '2027-01-08', theme: 'AI for Education & Civic Tech', prizePool: '₹1,00,000', url: 'https://www.sih.gov.in', skills: ['AI/ML', 'Full-Stack', 'IoT'], bookmarked: true },
      { programId: gitProgram._id, title: 'Bengaluru Cloud & GenAI Hack', organizer: 'CloudNative India', type: 'HACKATHON', mode: 'HYBRID', location: 'Bengaluru / Remote', eventDate: '2027-02-06', deadline: '2027-01-25', theme: 'Developer Tools & Agentic AI', prizePool: '₹2,50,000', url: 'https://devpost.com', skills: ['TypeScript', 'Docker', 'LLM'], bookmarked: true },
      { programId: gitProgram._id, title: 'Google Summer of Code (GSoC)', organizer: 'Google Open Source', type: 'OPEN_SOURCE', mode: 'ONLINE', location: 'Global Remote', eventDate: '2027-03-15', deadline: '2027-04-02', theme: 'Open Source Contributions', prizePool: 'Stipend USD 1,500–3,000', url: 'https://summerofcode.withgoogle.com', skills: ['Git', 'Python', 'C++', 'React'], bookmarked: true },
      { programId: gitProgram._id, title: 'LFX Mentorship Program', organizer: 'Linux Foundation', type: 'OPEN_SOURCE', mode: 'ONLINE', location: 'Global Remote', eventDate: '2027-03-01', deadline: '2027-02-15', theme: 'Kubernetes, Security & Systems', prizePool: 'Paid Mentorship', url: 'https://lfx.linuxfoundation.org', skills: ['Linux', 'Go', 'OS'], bookmarked: false },
    ]);
  }

  if ((await StartupIdeaModel.countDocuments({ programId: gitProgram._id })) === 0) {
    await StartupIdeaModel.insertMany([
      { programId: gitProgram._id, title: 'CampusGrid LabBooking AI', founder: 'Aarav Patel & Team', domain: 'EdTech SaaS', stage: 'PROTOTYPE', fundingTarget: '₹5L Seed Grant', fundingSource: 'DST NIDHI Prayas / College Incubator', summary: 'Smart lab scheduling and equipment utilization assistant for engineering colleges.', nextMilestone: 'Pilot with 3 campus labs' },
      { programId: gitProgram._id, title: 'MediScan Rural Triage', founder: 'Diya Nair', domain: 'HealthTech AI', stage: 'INCUBATED', fundingTarget: '₹15L Pre-Seed', fundingSource: 'BIRAC BIG Grant / Angel Syndicate', summary: 'Offline-first mobile screening helper for rural primary health centers.', nextMilestone: 'Complete clinical dataset validation' },
      { programId: gitProgram._id, title: 'ZeroWaste Mess Analytics', founder: 'Karthik Reddy', domain: 'Sustainability', stage: 'IDEA', fundingTarget: '₹2L Prototype Grant', fundingSource: 'GIT Entrepreneurship Cell', summary: 'Forecasts daily hostel dining demand to cut food waste by 25%.', nextMilestone: 'Build 2-week forecasting MVP' },
    ]);
  }

  if ((await HigherEdPathModel.countDocuments({ programId: gitProgram._id })) === 0) {
    await HigherEdPathModel.insertMany([
      { programId: gitProgram._id, track: 'MTECH_GATE', title: 'M.Tech in CSE / AI (IITs & IISc)', exams: ['GATE CS/DA'], targetScore: 'AIR < 500 (72+ marks)', timeline: 'Start prep Sem 5 · Exam Feb Final Year', scholarships: 'AICTE GATE Stipend ₹12,400/mo', topUniversities: 'IISc Bengaluru, IIT Bombay, IIT Madras, IIT Delhi', recommendedCourses: ['MA102', 'CS211', 'CS212', 'CS213', 'CS214'], notes: 'Strong fundamentals in Discrete Math, Algorithms, OS, and DBMS carry ~55% weightage.' },
      { programId: gitProgram._id, track: 'MS_ABROAD', title: 'MS in Computer Science (US / Europe)', exams: ['GRE', 'IELTS / TOEFL'], targetScore: 'GRE 320+ · IELTS 7.5+', timeline: 'Exams Sem 6 · Apps Sep–Dec Final Year', scholarships: 'Fulbright-Nehru, DAAD (Germany), RA/TA Assistantships', topUniversities: 'CMU, Georgia Tech, TU Munich, ETH Zurich, NUS', recommendedCourses: ['CS211', 'CS221', 'CS223', 'CS299'], notes: 'Publish 1 mini-project paper and build strong open-source PRs for standout SOPs.' },
      { programId: gitProgram._id, track: 'MBA', title: 'MBA / Tech Product Management', exams: ['CAT', 'GMAT'], targetScore: 'CAT 98+ %ile / GMAT 700+', timeline: 'Prep Sem 6–7 · Interviews Q1', scholarships: 'IIM Merit-cum-Means & Corporate Fellowships', topUniversities: 'IIM A/B/C, ISB, INSEAD', recommendedCourses: ['HS102', 'CS222', 'CS299'], notes: 'Lead campus clubs, internships, and product hackathons to sharpen leadership essays.' },
    ]);
  }

  if ((await ResearchPaperModel.countDocuments({ programId: gitProgram._id })) === 0) {
    await ResearchPaperModel.insertMany([
      { programId: gitProgram._id, title: 'Deterministic Cycle-Free Curriculum Dependency Governance Using Tarjan SCC', authors: 'Dr. Vikram Menon, Aarav Patel', venue: 'IEEE EDUCON 2026', year: 2026, status: 'PUBLISHED', doiOrLink: 'https://doi.org/10.1109/EDUCON2026.0012', abstract: 'Formalizes prerequisite delta attribution preventing false blame on pre-existing academic violations.', domain: 'EdTech & Graph Algorithms' },
      { programId: gitProgram._id, title: 'Constraint-Aware Weekly Timetable Synthesis for Multi-Cohort CS Programs', authors: 'Prof. Ananya Deshmukh, Diya Nair', venue: 'ACM ITiCSE 2027', year: 2027, status: 'UNDER_REVIEW', doiOrLink: '', abstract: 'MRV-guided heuristic scheduler minimizing faculty overload and cross-semester room clashes.', domain: 'Operations Research' },
      { programId: gitProgram._id, title: 'Low-Latency Edge Inference for Rural Healthcare Triage', authors: 'Dr. Siddharth Nair, Sneha Kulkarni', venue: 'NeurIPS Workshop Draft', year: 2027, status: 'DRAFTING', doiOrLink: '', abstract: 'Quantized vision-language models evaluated on low-memory Android devices.', domain: 'Applied AI' },
    ]);
  }

  if ((await QuestionBankItemModel.countDocuments({ programId: gitProgram._id })) === 0) {
    await QuestionBankItemModel.insertMany([
      { programId: gitProgram._id, courseCode: 'CS121', semester: 2, question: 'Compare time complexities of BFS and DFS on an adjacency list representation of graph G(V, E).', answerKey: 'Both run in O(V + E). BFS finds shortest paths in unweighted graphs; DFS enables cycle detection & topological sort.', type: 'SHORT', difficulty: 'EASY', bloomsLevel: 'UNDERSTAND', marks: 5 },
      { programId: gitProgram._id, courseCode: 'CS211', semester: 3, question: 'Prove why Dijkstra’s algorithm fails with negative edge weights and design a counterexample with 3 vertices.', answerKey: 'Greedy finalized node can be improved later through a negative edge (e.g., A->B=4, A->C=2, C->B=-3).', type: 'LONG', difficulty: 'MEDIUM', bloomsLevel: 'ANALYZE', marks: 10 },
      { programId: gitProgram._id, courseCode: 'CS212', semester: 3, question: 'Normalize a given university registration table to BCNF, showing functional dependencies at each step.', answerKey: 'Decompose tables where determinant is not a superkey while preserving lossless join.', type: 'LONG', difficulty: 'MEDIUM', bloomsLevel: 'APPLY', marks: 10 },
      { programId: gitProgram._id, courseCode: 'CS213', semester: 3, question: 'Which of the following is NOT one of Coffman’s four necessary conditions for deadlock?', answerKey: 'Preemption (correct condition is No Preemption).', type: 'MCQ', difficulty: 'EASY', bloomsLevel: 'REMEMBER', marks: 2 },
      { programId: gitProgram._id, courseCode: 'CS223', semester: 4, question: 'Write Python pseudocode to compute precision, recall, and F1-score from a binary confusion matrix.', answerKey: 'P = TP/(TP+FP), R = TP/(TP+FN), F1 = 2PR/(P+R).', type: 'CODING', difficulty: 'MEDIUM', bloomsLevel: 'APPLY', marks: 8 },
    ]);
  }

  if ((await OutcomeMappingModel.countDocuments({ programId: gitProgram._id })) === 0) {
    await OutcomeMappingModel.insertMany([
      { programId: gitProgram._id, courseCode: 'MA101', outcomes: ['PO1', 'PO2'], skills: ['Calculus', 'Linear Algebra'] },
      { programId: gitProgram._id, courseCode: 'CS111', outcomes: ['PO1', 'PO3', 'PO5'], skills: ['C Programming', 'Debugging'] },
      { programId: gitProgram._id, courseCode: 'CS121', outcomes: ['PO1', 'PO2', 'PO3'], skills: ['DSA', 'Trees', 'Graphs'] },
      { programId: gitProgram._id, courseCode: 'CS211', outcomes: ['PO2', 'PO3', 'PO4'], skills: ['Algorithms', 'Optimization'] },
      { programId: gitProgram._id, courseCode: 'CS212', outcomes: ['PO3', 'PO5', 'PO12'], skills: ['SQL', 'NoSQL', 'Indexing'] },
      { programId: gitProgram._id, courseCode: 'CS213', outcomes: ['PO1', 'PO2', 'PO5'], skills: ['Concurrency', 'OS'] },
      { programId: gitProgram._id, courseCode: 'CS223', outcomes: ['PO2', 'PO4', 'PO5', 'PO12'], skills: ['Machine Learning', 'Python'] },
      { programId: gitProgram._id, courseCode: 'CS299', outcomes: ['PO3', 'PO6', 'PO9', 'PO10', 'PO11'], skills: ['Full-Stack', 'Teamwork', 'Design'] },
    ]);
  }

  return {
    usersCreated,
    programsCreated,
    snapshotsCreated,
    proposalsCreated,
    facultyCreated,
    timetablesCreated,
  };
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
