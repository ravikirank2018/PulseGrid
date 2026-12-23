export type UserRole = 'AUTHOR' | 'REVIEWER' | 'ADMIN';

export type SnapshotStatus = 'DRAFT' | 'APPROVED' | 'ARCHIVED';

export type EdgeType = 'PREREQUISITE' | 'COREQUISITE';

export type ProposalStatus =
  | 'DRAFT'
  | 'IN_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'WITHDRAWN';

export type ViolationSeverity = 'ERROR' | 'WARNING';

export type ViolationType =
  | 'SELF_DEPENDENCY'
  | 'CYCLE'
  | 'DANGLING_PREREQUISITE'
  | 'SEMESTER_ORDER_VIOLATION'
  | 'DUPLICATE_EDGE'
  | 'CREDIT_OVERLOAD'
  | 'ORPHANED_CAPSTONE';

export interface CourseNode {
  code: string;
  title: string;
  credits: number;
  semester: number;
  category: 'CORE' | 'ELECTIVE' | 'FOUNDATION' | 'CAPSTONE';
  department: string;
  description?: string;
  imageUrl?: string;
}

export interface DependencyEdge {
  /** Course code that must be taken first (source). */
  prerequisiteCode: string;
  /** Course code that depends on prerequisiteCode (target). */
  courseCode: string;
  type: EdgeType;
}

export interface CurriculumGraphInput {
  courses: CourseNode[];
  edges: DependencyEdge[];
  maxCreditsPerSemester?: number;
}

export interface GraphViolation {
  /** Deterministic canonical fingerprint used to compare baseline vs proposed snapshots. */
  signature: string;
  type: ViolationType;
  severity: ViolationSeverity;
  message: string;
  affectedCourses: string[];
  semester?: number;
  metadata?: Record<string, unknown>;
}

export interface CycleReport {
  nodes: string[];
  path: string[];
  signature: string;
}

export interface TopoSortResult {
  order: string[];
  isDAG: boolean;
  remainingNodes: string[];
}

export interface DownstreamImpactItem {
  code: string;
  title: string;
  semester: number;
  credits: number;
  category: CourseNode['category'];
  depth: number;
  viaPath: string[];
  isDirect: boolean;
}

export interface RemovalImpactReport {
  removedCourses: string[];
  removedEdges: DependencyEdge[];
  directDependents: string[];
  transitiveDependents: DownstreamImpactItem[];
  allAffectedCourses: string[];
  affectedCapstones: string[];
  affectedCredits: number;
  removedCredits: number;
  baselineViolationCount: number;
  postRemovalViolationCount: number;
  violationDelta: ViolationDeltaReport;
  affectedSemesters: number[];
}

export interface ViolationDeltaReport {
  introduced: GraphViolation[];
  preExisting: GraphViolation[];
  resolved: GraphViolation[];
}

export interface LayeredNode {
  code: string;
  layer: number;
  orderInLayer: number;
  inDegree: number;
  outDegree: number;
  isCycleMember: boolean;
}

export interface GraphAnalysisReport {
  nodeCount: number;
  edgeCount: number;
  totalCredits: number;
  semesterCredits: Record<number, number>;
  isDAG: boolean;
  topologicalOrder: string[];
  cycles: CycleReport[];
  criticalPath: string[];
  criticalPathLength: number;
  maxDepth: number;
  violations: GraphViolation[];
  errorCount: number;
  warningCount: number;
  integrityScore: number;
  layers: LayeredNode[];
  isolatedCourses: string[];
  roots: string[];
  sinks: string[];
}

export type ProposalOperation =
  | {
      kind: 'ADD_COURSE';
      course: CourseNode;
    }
  | {
      kind: 'UPDATE_COURSE';
      code: string;
      patch: Partial<Omit<CourseNode, 'code'>>;
    }
  | {
      kind: 'REMOVE_COURSE';
      code: string;
    }
  | {
      kind: 'ADD_EDGE';
      edge: DependencyEdge;
    }
  | {
      kind: 'REMOVE_EDGE';
      prerequisiteCode: string;
      courseCode: string;
    };

export interface CurriculumDiff {
  addedCourses: CourseNode[];
  removedCourses: CourseNode[];
  modifiedCourses: Array<{
    code: string;
    before: CourseNode;
    after: CourseNode;
    changedFields: string[];
  }>;
  addedEdges: DependencyEdge[];
  removedEdges: DependencyEdge[];
  violationDelta: ViolationDeltaReport;
}

export interface SnapshotSummaryDTO {
  id: string;
  programId: string;
  programCode: string;
  programName: string;
  versionNumber: number;
  label: string;
  status: SnapshotStatus;
  revision: number;
  contentHash: string;
  parentSnapshotId: string | null;
  maxCreditsPerSemester: number;
  courseCount: number;
  edgeCount: number;
  totalCredits: number;
  errorCount: number;
  warningCount: number;
  isDAG: boolean;
  integrityScore: number;
  createdBy: { id: string; name: string; email: string; role: UserRole };
  approvedBy?: { id: string; name: string; email: string; role: UserRole } | null;
  approvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SnapshotDetailDTO extends SnapshotSummaryDTO {
  courses: CourseNode[];
  edges: DependencyEdge[];
  analysis: GraphAnalysisReport;
}

export type Weekday = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT';

export interface FacultyDTO {
  id: string;
  programId: string;
  employeeId: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  subjects: string[];
  maxHoursPerWeek: number;
  availability: Weekday[];
  avatarColor: string;
  createdAt: string;
  updatedAt: string;
}

export interface TimeSlotSpec {
  id: string;
  label: string;
  startTime: string;
  endTime: string;
}

export interface TimetableEntry {
  day: Weekday;
  slotId: string;
  courseCode: string;
  courseTitle: string;
  facultyId: string | null;
  facultyName: string;
  room: string;
  sessionType: 'LECTURE' | 'LAB' | 'SEMINAR';
}

export interface UnplacedSession {
  courseCode: string;
  courseTitle: string;
  reason: string;
}

export interface TimetableGenerationResult {
  entries: TimetableEntry[];
  unplaced: UnplacedSession[];
  facultyHours: Record<string, number>;
  totalSessionsRequested: number;
  totalSessionsPlaced: number;
  hasConflicts: boolean;
}

export interface TimetableDTO {
  id: string;
  programId: string;
  programCode?: string;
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
  generatedAt: string;
  generatedBy?: { id: string; name: string; email: string } | null;
}
