import type {
  CourseNode,
  CurriculumDiff,
  DependencyEdge,
  FacultyDTO,
  ProposalOperation,
  RemovalImpactReport,
  SnapshotDetailDTO,
  SnapshotSummaryDTO,
  TimetableDTO,
  UserRole,
  Weekday,
} from '@shared/types';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  avatarUrl?: string;
  authProvider?: 'local' | 'google';
}

export interface AuthConfigDTO {
  googleEnabled: boolean;
  googleClientId: string | null;
  adminContactEmail: string | null;
}

export interface ProgramDTO {
  id: string;
  code: string;
  name: string;
  department: string;
  degreeLevel: string;
  description: string;
  adminEmail?: string;
  maxCreditsPerSemester: number;
  revision: number;
  snapshotCount: number;
  approvedSnapshotCount: number;
  draftSnapshotCount: number;
  pendingProposalsCount: number;
  latestApprovedVersion: number | null;
  latestDraftVersion: number | null;
  metrics: {
    courseCount: number;
    edgeCount: number;
    totalCredits: number;
    errorCount: number;
    warningCount: number;
    isDAG: boolean;
    integrityScore: number;
    maxDepth: number;
    criticalPathLength: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface ProposalDTO {
  id: string;
  programId: string;
  programCode: string;
  programName: string;
  baseSnapshotId: string;
  baseSnapshotRevision: number;
  baseContentHash: string;
  title: string;
  rationale: string;
  operations: ProposalOperation[];
  status: 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  revision: number;
  createdBy: AuthUser | null;
  reviewedBy: AuthUser | null;
  reviewedAt: string | null;
  reviewComment: string;
  overrideReason: string;
  resultingSnapshotId: string | null;
  preview: {
    baseVersionNumber: number;
    baseStatus: string;
    staleBaseline: boolean;
    diff: CurriculumDiff;
    proposedSummary: {
      courseCount: number;
      edgeCount: number;
      totalCredits: number;
      errorCount: number;
      warningCount: number;
      isDAG: boolean;
      integrityScore: number;
    };
    introducedErrorsCount: number;
    preExistingErrorsCount: number;
    preExistingWarningsCount: number;
    resolvedCount: number;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogDTO {
  id: string;
  actorId: string | null;
  actorEmail: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  programId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface HealthDTO {
  service: string;
  status: 'ok' | 'degraded';
  database: {
    connected: boolean;
    mode: string;
    dbName: string;
    readyState: number;
  };
  timestamp: string;
}

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: unknown
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api';

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
  });

  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = {};
    }
  }

  if (!res.ok) {
    const errObj = json.error as
      | { code?: string; message?: string; details?: unknown }
      | undefined;
    throw new ApiClientError(
      res.status,
      errObj?.code ?? 'REQUEST_FAILED',
      errObj?.message ?? `Request failed with status ${res.status}.`,
      errObj?.details
    );
  }

  return json as T;
}

export const api = {
  health: () => request<HealthDTO>('/health'),

  me: () => request<{ user: AuthUser }>('/auth/me'),

  authConfig: () => request<AuthConfigDTO>('/auth/config'),

  login: (email: string, password: string) =>
    request<{ user: AuthUser; token: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  googleLogin: (credential: string) =>
    request<{ user: AuthUser; token: string }>('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    }),

  register: (name: string, email: string, password: string) =>
    request<{ user: AuthUser; token: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    }),

  logout: () =>
    request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),

  listUsers: () =>
    request<{
      users: Array<AuthUser & { createdAt: string; updatedAt: string }>;
    }>('/auth/users'),

  updateUserRole: (userId: string, role: UserRole) =>
    request<{ user: AuthUser }>(`/auth/users/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  listPrograms: () => request<{ programs: ProgramDTO[] }>('/programs'),

  createProgram: (payload: {
    code: string;
    name: string;
    department: string;
    degreeLevel: string;
    description: string;
    adminEmail?: string;
    maxCreditsPerSemester: number;
  }) =>
    request<{ program: ProgramDTO; initialSnapshotId: string }>('/programs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listSnapshots: (programId?: string) =>
    request<{ snapshots: SnapshotSummaryDTO[] }>(
      programId
        ? `/snapshots?programId=${encodeURIComponent(programId)}`
        : '/snapshots'
    ),

  getSnapshot: (id: string) =>
    request<{ snapshot: SnapshotDetailDTO }>(`/snapshots/${id}`),

  createDraftSnapshot: (
    programId: string,
    payload: {
      label: string;
      parentSnapshotId?: string;
      maxCreditsPerSemester?: number;
    }
  ) =>
    request<{ snapshot: SnapshotDetailDTO }>(
      `/snapshots/programs/${programId}/drafts`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  updateDraftSnapshot: (
    id: string,
    payload: {
      expectedRevision: number;
      label?: string;
      maxCreditsPerSemester?: number;
      courses?: CourseNode[];
      edges?: DependencyEdge[];
    }
  ) =>
    request<{ snapshot: SnapshotDetailDTO }>(`/snapshots/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  approveSnapshot: (
    id: string,
    payload: { expectedRevision: number; overrideReason?: string }
  ) =>
    request<{ snapshot: SnapshotDetailDTO }>(`/snapshots/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifySnapshot: (id: string) =>
    request<{
      verification: {
        snapshotId: string;
        status: string;
        storedHash: string;
        computedHash: string;
        intact: boolean;
        verifiedAt: string;
      };
    }>(`/snapshots/${id}/verify`),

  diffSnapshots: (baseId: string, proposedId: string) =>
    request<{
      baseline: SnapshotSummaryDTO;
      proposed: SnapshotSummaryDTO;
      diff: CurriculumDiff;
    }>(`/snapshots/${baseId}/diff/${proposedId}`),

  simulateRemoval: (
    id: string,
    courseCodes: string[],
    cascadeDeleteEdges = false
  ) =>
    request<{ report: RemovalImpactReport }>(
      `/snapshots/${id}/simulate-removal`,
      {
        method: 'POST',
        body: JSON.stringify({ courseCodes, cascadeDeleteEdges }),
      }
    ),

  listProposals: (programId?: string) =>
    request<{ proposals: ProposalDTO[] }>(
      programId
        ? `/proposals?programId=${encodeURIComponent(programId)}`
        : '/proposals'
    ),

  createProposal: (payload: {
    baseSnapshotId: string;
    title: string;
    rationale: string;
    operations: ProposalOperation[];
    submitForReview?: boolean;
  }) =>
    request<{ proposal: ProposalDTO }>('/proposals', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  approveProposal: (
    id: string,
    payload: {
      expectedRevision: number;
      comment?: string;
      overrideReason?: string;
    }
  ) =>
    request<{
      proposal: {
        id: string;
        status: string;
        revision: number;
        resultingSnapshotId: string;
        resultingVersionNumber: number;
        resultingContentHash: string;
        reviewedAt: string;
      };
    }>(`/proposals/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  rejectProposal: (
    id: string,
    payload: { expectedRevision: number; comment: string }
  ) =>
    request<{ proposal: { id: string; status: string; revision: number } }>(
      `/proposals/${id}/reject`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  withdrawProposal: (id: string) =>
    request<{ proposal: { id: string; status: string; revision: number } }>(
      `/proposals/${id}/withdraw`,
      { method: 'POST' }
    ),

  listAudit: (params?: {
    programId?: string;
    action?: string;
    entityType?: string;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.programId) qs.set('programId', params.programId);
    if (params?.action) qs.set('action', params.action);
    if (params?.entityType) qs.set('entityType', params.entityType);
    if (params?.limit) qs.set('limit', String(params.limit));
    const s = qs.toString();
    return request<{ logs: AuditLogDTO[] }>(`/audit${s ? `?${s}` : ''}`);
  },

  listFaculty: (programId?: string) =>
    request<{ faculty: FacultyDTO[] }>(
      programId
        ? `/faculty?programId=${encodeURIComponent(programId)}`
        : '/faculty'
    ),

  createFaculty: (payload: {
    programId: string;
    employeeId: string;
    name: string;
    email: string;
    department: string;
    designation: string;
    subjects: string[];
    maxHoursPerWeek: number;
    availability: Weekday[];
    avatarColor?: string;
  }) =>
    request<{ faculty: FacultyDTO }>('/faculty', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateFaculty: (
    id: string,
    payload: Partial<{
      name: string;
      email: string;
      department: string;
      designation: string;
      subjects: string[];
      maxHoursPerWeek: number;
      availability: Weekday[];
    }>
  ) =>
    request<{ faculty: FacultyDTO }>(`/faculty/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteFaculty: (id: string) =>
    request<{ ok: boolean }>(`/faculty/${id}`, { method: 'DELETE' }),

  listTimetables: (programId?: string, semester?: number) => {
    const qs = new URLSearchParams();
    if (programId) qs.set('programId', programId);
    if (semester !== undefined) qs.set('semester', String(semester));
    const s = qs.toString();
    return request<{ timetables: TimetableDTO[] }>(`/timetables${s ? `?${s}` : ''}`);
  },

  generateTimetable: (payload: {
    programId: string;
    snapshotId?: string;
    semester: number;
    title?: string;
    days?: Weekday[];
    rooms?: string[];
    respectOtherSemesters?: boolean;
  }) =>
    request<{ timetable: TimetableDTO }>('/timetables/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteTimetable: (id: string) =>
    request<{ ok: boolean }>(`/timetables/${id}`, { method: 'DELETE' }),
};
