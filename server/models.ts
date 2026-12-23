import mongoose, { Schema, Types } from 'mongoose';
import type {
  CourseNode,
  DependencyEdge,
  ProposalOperation,
  ProposalStatus,
  SnapshotStatus,
  TimeSlotSpec,
  TimetableEntry,
  UnplacedSession,
  UserRole,
  Weekday,
} from '../shared/types.js';

export interface IUser {
  _id: Types.ObjectId;
  email: string;
  name: string;
  passwordHash: string;
  authProvider: 'local' | 'google';
  googleId?: string;
  avatarUrl?: string;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, default: '' },
    authProvider: {
      type: String,
      enum: ['local', 'google'],
      default: 'local',
      required: true,
    },
    googleId: { type: String, sparse: true, unique: true },
    avatarUrl: { type: String, default: '' },
    role: {
      type: String,
      enum: ['AUTHOR', 'REVIEWER', 'ADMIN'],
      default: 'AUTHOR',
      required: true,
    },
  },
  { timestamps: true }
);

export interface IProgram {
  _id: Types.ObjectId;
  code: string;
  name: string;
  department: string;
  degreeLevel: string;
  description: string;
  adminEmail?: string;
  maxCreditsPerSemester: number;
  revision: number;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ProgramSchema = new Schema<IProgram>(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    department: { type: String, required: true, trim: true },
    degreeLevel: { type: String, default: 'Undergraduate', trim: true },
    description: { type: String, default: '', trim: true },
    adminEmail: { type: String, default: '', lowercase: true, trim: true },
    maxCreditsPerSemester: { type: Number, default: 21, min: 6, max: 36 },
    revision: { type: Number, default: 1, min: 1 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

const CourseSubSchema = new Schema<CourseNode>(
  {
    code: { type: String, required: true, uppercase: true, trim: true },
    title: { type: String, required: true, trim: true },
    credits: { type: Number, required: true, min: 0, max: 20 },
    semester: { type: Number, required: true, min: 1, max: 12 },
    category: {
      type: String,
      enum: ['CORE', 'ELECTIVE', 'FOUNDATION', 'CAPSTONE'],
      required: true,
    },
    department: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    imageUrl: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const EdgeSubSchema = new Schema<DependencyEdge>(
  {
    prerequisiteCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    courseCode: { type: String, required: true, uppercase: true, trim: true },
    type: {
      type: String,
      enum: ['PREREQUISITE', 'COREQUISITE'],
      default: 'PREREQUISITE',
      required: true,
    },
  },
  { _id: false }
);

export interface ICurriculumSnapshot {
  _id: Types.ObjectId;
  programId: Types.ObjectId;
  versionNumber: number;
  label: string;
  status: SnapshotStatus;
  revision: number;
  maxCreditsPerSemester: number;
  courses: CourseNode[];
  edges: DependencyEdge[];
  contentHash: string;
  parentSnapshotId: Types.ObjectId | null;
  createdBy: Types.ObjectId;
  approvedBy: Types.ObjectId | null;
  approvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const CurriculumSnapshotSchema = new Schema<ICurriculumSnapshot>(
  {
    programId: {
      type: Schema.Types.ObjectId,
      ref: 'Program',
      required: true,
      index: true,
    },
    versionNumber: { type: Number, required: true, min: 1 },
    label: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['DRAFT', 'APPROVED', 'ARCHIVED'],
      default: 'DRAFT',
      required: true,
      index: true,
    },
    revision: { type: Number, default: 1, min: 1 },
    maxCreditsPerSemester: { type: Number, default: 21, min: 6, max: 36 },
    courses: { type: [CourseSubSchema], default: [] },
    edges: { type: [EdgeSubSchema], default: [] },
    contentHash: { type: String, required: true, immutable: false },
    parentSnapshotId: {
      type: Schema.Types.ObjectId,
      ref: 'CurriculumSnapshot',
      default: null,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

CurriculumSnapshotSchema.index(
  { programId: 1, versionNumber: 1 },
  { unique: true }
);

// === HARD DATABASE-LEVEL IMMUTABILITY GUARDS ===
// Approved and archived snapshots cannot be altered or deleted even if called
// directly via Mongoose bypassing service/controller checks.
CurriculumSnapshotSchema.pre('save', async function () {
  if (this.isNew) return;
  const existing = await this.model('CurriculumSnapshot')
    .findById(this._id)
    .select('status')
    .lean<{ status: SnapshotStatus } | null>();
  if (existing && (existing.status === 'APPROVED' || existing.status === 'ARCHIVED')) {
    const err = new Error(
      `IMMUTABLE_SNAPSHOT: Snapshot ${this._id.toString()} is ${existing.status} and cannot be modified.`
    );
    err.name = 'ImmutableSnapshotError';
    throw err;
  }
});

async function blockImmutableSnapshotQuery(
  this: mongoose.Query<unknown, ICurriculumSnapshot>
) {
  const existing = await this.model
    .findOne(this.getFilter())
    .select('status')
    .lean<{ _id: Types.ObjectId; status: SnapshotStatus } | null>();
  if (existing && (existing.status === 'APPROVED' || existing.status === 'ARCHIVED')) {
    const err = new Error(
      `IMMUTABLE_SNAPSHOT: Snapshot ${existing._id.toString()} is ${existing.status} and cannot be modified or deleted.`
    );
    err.name = 'ImmutableSnapshotError';
    throw err;
  }
}

CurriculumSnapshotSchema.pre('findOneAndUpdate', blockImmutableSnapshotQuery);
CurriculumSnapshotSchema.pre('updateOne', blockImmutableSnapshotQuery);
CurriculumSnapshotSchema.pre('updateMany', async function () {
  const lockedCount = await this.model.countDocuments({
    ...this.getFilter(),
    status: { $in: ['APPROVED', 'ARCHIVED'] },
  });
  if (lockedCount > 0) {
    const err = new Error(
      'IMMUTABLE_SNAPSHOT: Cannot bulk-update APPROVED or ARCHIVED snapshots.'
    );
    err.name = 'ImmutableSnapshotError';
    throw err;
  }
});
CurriculumSnapshotSchema.pre('findOneAndDelete', blockImmutableSnapshotQuery);
CurriculumSnapshotSchema.pre('deleteOne', blockImmutableSnapshotQuery);
CurriculumSnapshotSchema.pre('deleteMany', async function () {
  const lockedCount = await this.model.countDocuments({
    ...this.getFilter(),
    status: { $in: ['APPROVED', 'ARCHIVED'] },
  });
  if (lockedCount > 0) {
    const err = new Error(
      'IMMUTABLE_SNAPSHOT: Cannot bulk-delete APPROVED or ARCHIVED snapshots.'
    );
    err.name = 'ImmutableSnapshotError';
    throw err;
  }
});

export interface IChangeProposal {
  _id: Types.ObjectId;
  programId: Types.ObjectId;
  baseSnapshotId: Types.ObjectId;
  baseSnapshotRevision: number;
  baseContentHash: string;
  title: string;
  rationale: string;
  operations: ProposalOperation[];
  status: ProposalStatus;
  revision: number;
  createdBy: Types.ObjectId;
  reviewedBy: Types.ObjectId | null;
  reviewedAt: Date | null;
  reviewComment: string;
  overrideReason: string;
  resultingSnapshotId: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const ChangeProposalSchema = new Schema<IChangeProposal>(
  {
    programId: {
      type: Schema.Types.ObjectId,
      ref: 'Program',
      required: true,
      index: true,
    },
    baseSnapshotId: {
      type: Schema.Types.ObjectId,
      ref: 'CurriculumSnapshot',
      required: true,
      index: true,
    },
    baseSnapshotRevision: { type: Number, required: true, min: 1 },
    baseContentHash: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    rationale: { type: String, required: true, trim: true },
    operations: {
      type: Schema.Types.Mixed,
      required: true,
      default: [],
    },
    status: {
      type: String,
      enum: ['DRAFT', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'WITHDRAWN'],
      default: 'IN_REVIEW',
      required: true,
      index: true,
    },
    revision: { type: Number, default: 1, min: 1 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    reviewComment: { type: String, default: '', trim: true },
    overrideReason: { type: String, default: '', trim: true },
    resultingSnapshotId: {
      type: Schema.Types.ObjectId,
      ref: 'CurriculumSnapshot',
      default: null,
    },
  },
  { timestamps: true }
);

export interface IAuditLog {
  _id: Types.ObjectId;
  actorId: Types.ObjectId | null;
  actorEmail: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  programId: Types.ObjectId | null;
  details: Record<string, unknown>;
  createdAt: Date;
}

const AuditLogSchema = new Schema<IAuditLog>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorEmail: { type: String, required: true },
    actorName: { type: String, required: true },
    actorRole: { type: String, required: true },
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true, index: true },
    entityId: { type: String, required: true, index: true },
    programId: {
      type: Schema.Types.ObjectId,
      ref: 'Program',
      default: null,
      index: true,
    },
    details: { type: Schema.Types.Mixed, default: {} },
    createdAt: { type: Date, default: Date.now, immutable: true, index: true },
  },
  { versionKey: false }
);

// === APPEND-ONLY AUDIT LOG GUARDS ===
AuditLogSchema.pre('findOneAndUpdate', function () {
  throw new Error('IMMUTABLE_AUDIT_LOG: Audit log entries cannot be modified.');
});
AuditLogSchema.pre('updateOne', function () {
  throw new Error('IMMUTABLE_AUDIT_LOG: Audit log entries cannot be modified.');
});
AuditLogSchema.pre('updateMany', function () {
  throw new Error('IMMUTABLE_AUDIT_LOG: Audit log entries cannot be modified.');
});
AuditLogSchema.pre('findOneAndDelete', function () {
  throw new Error('IMMUTABLE_AUDIT_LOG: Audit log entries cannot be deleted.');
});
AuditLogSchema.pre('deleteOne', function () {
  throw new Error('IMMUTABLE_AUDIT_LOG: Audit log entries cannot be deleted.');
});
AuditLogSchema.pre('deleteMany', function () {
  throw new Error('IMMUTABLE_AUDIT_LOG: Audit log entries cannot be deleted.');
});

export interface IMigrationRecord {
  _id: Types.ObjectId;
  id: string;
  description: string;
  appliedAt: Date;
}

const MigrationRecordSchema = new Schema<IMigrationRecord>(
  {
    id: { type: String, required: true, unique: true },
    description: { type: String, required: true },
    appliedAt: { type: Date, default: Date.now, required: true },
  },
  { versionKey: false }
);

export const UserModel =
  (mongoose.models.User as mongoose.Model<IUser>) ||
  mongoose.model<IUser>('User', UserSchema);

export const ProgramModel =
  (mongoose.models.Program as mongoose.Model<IProgram>) ||
  mongoose.model<IProgram>('Program', ProgramSchema);

export const CurriculumSnapshotModel =
  (mongoose.models.CurriculumSnapshot as mongoose.Model<ICurriculumSnapshot>) ||
  mongoose.model<ICurriculumSnapshot>(
    'CurriculumSnapshot',
    CurriculumSnapshotSchema
  );

export const ChangeProposalModel =
  (mongoose.models.ChangeProposal as mongoose.Model<IChangeProposal>) ||
  mongoose.model<IChangeProposal>('ChangeProposal', ChangeProposalSchema);

export const AuditLogModel =
  (mongoose.models.AuditLog as mongoose.Model<IAuditLog>) ||
  mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);

export interface IFaculty {
  _id: Types.ObjectId;
  programId: Types.ObjectId;
  employeeId: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  subjects: string[];
  maxHoursPerWeek: number;
  availability: Weekday[];
  avatarColor: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const FacultySchema = new Schema<IFaculty>(
  {
    programId: {
      type: Schema.Types.ObjectId,
      ref: 'Program',
      required: true,
      index: true,
    },
    employeeId: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    department: { type: String, required: true, trim: true },
    designation: { type: String, default: 'Assistant Professor', trim: true },
    subjects: { type: [String], default: [] },
    maxHoursPerWeek: { type: Number, default: 16, min: 1, max: 40 },
    availability: {
      type: [String],
      enum: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
      default: ['MON', 'TUE', 'WED', 'THU', 'FRI'],
    },
    avatarColor: { type: String, default: '#d8ccf8', trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

FacultySchema.index({ programId: 1, employeeId: 1 }, { unique: true });

export interface ITimetable {
  _id: Types.ObjectId;
  programId: Types.ObjectId;
  semester: number;
  title: string;
  days: Weekday[];
  slots: TimeSlotSpec[];
  rooms: string[];
  entries: TimetableEntry[];
  unplaced: UnplacedSession[];
  facultyHours: Record<string, number>;
  totalSessionsRequested: number;
  totalSessionsPlaced: number;
  hasConflicts: boolean;
  generatedBy: Types.ObjectId;
  generatedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const TimetableSchema = new Schema<ITimetable>(
  {
    programId: {
      type: Schema.Types.ObjectId,
      ref: 'Program',
      required: true,
      index: true,
    },
    semester: { type: Number, required: true, min: 1, max: 12 },
    title: { type: String, required: true, trim: true },
    days: {
      type: [String],
      enum: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
      default: ['MON', 'TUE', 'WED', 'THU', 'FRI'],
    },
    slots: { type: Schema.Types.Mixed, default: [] },
    rooms: { type: [String], default: [] },
    entries: { type: Schema.Types.Mixed, default: [] },
    unplaced: { type: Schema.Types.Mixed, default: [] },
    facultyHours: { type: Schema.Types.Mixed, default: {} },
    totalSessionsRequested: { type: Number, default: 0 },
    totalSessionsPlaced: { type: Number, default: 0 },
    hasConflicts: { type: Boolean, default: false },
    generatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    generatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

TimetableSchema.index({ programId: 1, semester: 1, generatedAt: -1 });

export const MigrationRecordModel =
  (mongoose.models.MigrationRecord as mongoose.Model<IMigrationRecord>) ||
  mongoose.model<IMigrationRecord>('MigrationRecord', MigrationRecordSchema);

export const FacultyModel =
  (mongoose.models.Faculty as mongoose.Model<IFaculty>) ||
  mongoose.model<IFaculty>('Faculty', FacultySchema);

export const TimetableModel =
  (mongoose.models.Timetable as mongoose.Model<ITimetable>) ||
  mongoose.model<ITimetable>('Timetable', TimetableSchema);

// === EXTENDED ACADEMIC HUB COLLECTIONS ===

const PlacementRecordSchema = new Schema(
  {
    programId: { type: Schema.Types.ObjectId, ref: 'Program', required: true, index: true },
    studentName: { type: String, required: true, trim: true },
    rollNumber: { type: String, required: true, uppercase: true, trim: true },
    batch: { type: String, default: '2026', trim: true },
    codingScore: { type: Number, default: 0, min: 0, max: 100 },
    aptitudeScore: { type: Number, default: 0, min: 0, max: 100 },
    communicationScore: { type: Number, default: 0, min: 0, max: 100 },
    overallScore: { type: Number, default: 0, min: 0, max: 100 },
    skills: { type: [String], default: [] },
    targetRole: { type: String, default: 'Software Engineer', trim: true },
    company: { type: String, default: '', trim: true },
    packageLpa: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['PREPARING', 'READY', 'INTERVIEWING', 'PLACED'],
      default: 'PREPARING',
    },
  },
  { timestamps: true }
);

const HackathonEventSchema = new Schema(
  {
    programId: { type: Schema.Types.ObjectId, ref: 'Program', required: true, index: true },
    title: { type: String, required: true, trim: true },
    organizer: { type: String, required: true, trim: true },
    type: { type: String, enum: ['HACKATHON', 'OPEN_SOURCE'], default: 'HACKATHON' },
    mode: { type: String, enum: ['IN_PERSON', 'ONLINE', 'HYBRID'], default: 'HYBRID' },
    location: { type: String, default: 'Online', trim: true },
    eventDate: { type: String, required: true, trim: true },
    deadline: { type: String, default: '', trim: true },
    theme: { type: String, default: '', trim: true },
    prizePool: { type: String, default: '', trim: true },
    url: { type: String, default: '', trim: true },
    skills: { type: [String], default: [] },
    bookmarked: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const StartupIdeaSchema = new Schema(
  {
    programId: { type: Schema.Types.ObjectId, ref: 'Program', required: true, index: true },
    title: { type: String, required: true, trim: true },
    founder: { type: String, required: true, trim: true },
    domain: { type: String, required: true, trim: true },
    stage: {
      type: String,
      enum: ['IDEA', 'PROTOTYPE', 'INCUBATED', 'FUNDED'],
      default: 'IDEA',
    },
    fundingTarget: { type: String, default: '', trim: true },
    fundingSource: { type: String, default: '', trim: true },
    summary: { type: String, default: '', trim: true },
    nextMilestone: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);

const HigherEdPathSchema = new Schema(
  {
    programId: { type: Schema.Types.ObjectId, ref: 'Program', required: true, index: true },
    track: {
      type: String,
      enum: ['MS_ABROAD', 'MTECH_GATE', 'MBA', 'PHD', 'FELLOWSHIP'],
      default: 'MS_ABROAD',
    },
    title: { type: String, required: true, trim: true },
    exams: { type: [String], default: [] },
    targetScore: { type: String, default: '', trim: true },
    timeline: { type: String, default: '', trim: true },
    scholarships: { type: String, default: '', trim: true },
    topUniversities: { type: String, default: '', trim: true },
    recommendedCourses: { type: [String], default: [] },
    notes: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);

const ResearchPaperSchema = new Schema(
  {
    programId: { type: Schema.Types.ObjectId, ref: 'Program', required: true, index: true },
    title: { type: String, required: true, trim: true },
    authors: { type: String, required: true, trim: true },
    venue: { type: String, default: '', trim: true },
    year: { type: Number, default: 2026 },
    status: {
      type: String,
      enum: ['IDEA', 'DRAFTING', 'SUBMITTED', 'UNDER_REVIEW', 'PUBLISHED'],
      default: 'DRAFTING',
    },
    doiOrLink: { type: String, default: '', trim: true },
    abstract: { type: String, default: '', trim: true },
    domain: { type: String, default: 'Computer Science', trim: true },
  },
  { timestamps: true }
);

const QuestionBankItemSchema = new Schema(
  {
    programId: { type: Schema.Types.ObjectId, ref: 'Program', required: true, index: true },
    courseCode: { type: String, required: true, uppercase: true, trim: true },
    semester: { type: Number, required: true, min: 1, max: 12 },
    question: { type: String, required: true, trim: true },
    answerKey: { type: String, default: '', trim: true },
    type: { type: String, enum: ['MCQ', 'SHORT', 'LONG', 'CODING'], default: 'SHORT' },
    difficulty: { type: String, enum: ['EASY', 'MEDIUM', 'HARD'], default: 'MEDIUM' },
    bloomsLevel: {
      type: String,
      enum: ['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYZE', 'EVALUATE', 'CREATE'],
      default: 'APPLY',
    },
    marks: { type: Number, default: 5, min: 1, max: 30 },
  },
  { timestamps: true }
);

const OutcomeMappingSchema = new Schema(
  {
    programId: { type: Schema.Types.ObjectId, ref: 'Program', required: true, index: true },
    courseCode: { type: String, required: true, uppercase: true, trim: true },
    outcomes: { type: [String], default: [] },
    skills: { type: [String], default: [] },
  },
  { timestamps: true }
);
OutcomeMappingSchema.index({ programId: 1, courseCode: 1 }, { unique: true });

export const PlacementRecordModel =
  mongoose.models.PlacementRecord ||
  mongoose.model('PlacementRecord', PlacementRecordSchema);
export const HackathonEventModel =
  mongoose.models.HackathonEvent ||
  mongoose.model('HackathonEvent', HackathonEventSchema);
export const StartupIdeaModel =
  mongoose.models.StartupIdea ||
  mongoose.model('StartupIdea', StartupIdeaSchema);
export const HigherEdPathModel =
  mongoose.models.HigherEdPath ||
  mongoose.model('HigherEdPath', HigherEdPathSchema);
export const ResearchPaperModel =
  mongoose.models.ResearchPaper ||
  mongoose.model('ResearchPaper', ResearchPaperSchema);
export const QuestionBankItemModel =
  mongoose.models.QuestionBankItem ||
  mongoose.model('QuestionBankItem', QuestionBankItemSchema);
export const OutcomeMappingModel =
  mongoose.models.OutcomeMapping ||
  mongoose.model('OutcomeMapping', OutcomeMappingSchema);
