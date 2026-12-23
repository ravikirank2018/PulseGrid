import type { CourseNode, DependencyEdge, TimetableDTO, Weekday } from '@shared/types';
import type { ExamScheduleResult, SubstituteCandidate } from '@shared/timetable';
import type { GraduationPlanResult } from '@shared/graph';

export interface PlacementDTO {
  id: string;
  programId: string;
  studentName: string;
  rollNumber: string;
  batch: string;
  codingScore: number;
  aptitudeScore: number;
  communicationScore: number;
  overallScore: number;
  skills: string[];
  targetRole: string;
  company: string;
  packageLpa: number;
  status: 'PREPARING' | 'READY' | 'INTERVIEWING' | 'PLACED';
}

export interface HackathonDTO {
  id: string;
  programId: string;
  title: string;
  organizer: string;
  type: 'HACKATHON' | 'OPEN_SOURCE';
  mode: 'IN_PERSON' | 'ONLINE' | 'HYBRID';
  location: string;
  eventDate: string;
  deadline: string;
  theme: string;
  prizePool: string;
  url: string;
  skills: string[];
  bookmarked: boolean;
}

export interface StartupDTO {
  id: string;
  programId: string;
  title: string;
  founder: string;
  domain: string;
  stage: 'IDEA' | 'PROTOTYPE' | 'INCUBATED' | 'FUNDED';
  fundingTarget: string;
  fundingSource: string;
  summary: string;
  nextMilestone: string;
}

export interface HigherEdDTO {
  id: string;
  programId: string;
  track: 'MS_ABROAD' | 'MTECH_GATE' | 'MBA' | 'PHD' | 'FELLOWSHIP';
  title: string;
  exams: string[];
  targetScore: string;
  timeline: string;
  scholarships: string;
  topUniversities: string;
  recommendedCourses: string[];
  notes: string;
}

export interface ResearchDTO {
  id: string;
  programId: string;
  title: string;
  authors: string;
  venue: string;
  year: number;
  status: 'IDEA' | 'DRAFTING' | 'SUBMITTED' | 'UNDER_REVIEW' | 'PUBLISHED';
  doiOrLink: string;
  abstract: string;
  domain: string;
}

export interface QuestionDTO {
  id: string;
  programId: string;
  courseCode: string;
  semester: number;
  question: string;
  answerKey: string;
  type: 'MCQ' | 'SHORT' | 'LONG' | 'CODING';
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  bloomsLevel: 'REMEMBER' | 'UNDERSTAND' | 'APPLY' | 'ANALYZE' | 'EVALUATE' | 'CREATE';
  marks: number;
}

export interface OutcomeMappingDTO {
  id: string;
  programId: string;
  courseCode: string;
  outcomes: string[];
  skills: string[];
}

export interface PublicRoadmapDTO {
  program: {
    code: string;
    name: string;
    department: string;
    degreeLevel: string;
    description: string;
    adminEmail: string;
    maxCreditsPerSemester: number;
  };
  courses: CourseNode[];
  edges: DependencyEdge[];
  faculty: Array<{
    name: string;
    designation: string;
    department: string;
    subjects: string[];
    avatarColor: string;
  }>;
  timetables: Array<{
    semester: number;
    title: string;
    days: Weekday[];
    slots: TimetableDTO['slots'];
    entries: TimetableDTO['entries'];
  }>;
}

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api';

async function hubReq<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers ?? {}) },
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = data.error as { message?: string } | undefined;
    throw new Error(err?.message ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export const hubApi = {
  publicRoadmap: (programCode: string) =>
    hubReq<PublicRoadmapDTO>(`/public/roadmap/${encodeURIComponent(programCode)}`),

  listPlacements: (programId: string) =>
    hubReq<{ placements: PlacementDTO[] }>(`/hub/placements?programId=${programId}`),
  createPlacement: (payload: Omit<PlacementDTO, 'id' | 'overallScore'>) =>
    hubReq<{ placement: PlacementDTO }>('/hub/placements', { method: 'POST', body: JSON.stringify(payload) }),
  deletePlacement: (id: string) =>
    hubReq<{ ok: boolean }>(`/hub/placements/${id}`, { method: 'DELETE' }),

  listHackathons: (programId: string) =>
    hubReq<{ events: HackathonDTO[] }>(`/hub/hackathons?programId=${programId}`),
  createHackathon: (payload: Omit<HackathonDTO, 'id'>) =>
    hubReq<{ event: HackathonDTO }>('/hub/hackathons', { method: 'POST', body: JSON.stringify(payload) }),
  toggleBookmark: (id: string) =>
    hubReq<{ event: HackathonDTO }>(`/hub/hackathons/${id}/bookmark`, { method: 'PATCH' }),
  deleteHackathon: (id: string) =>
    hubReq<{ ok: boolean }>(`/hub/hackathons/${id}`, { method: 'DELETE' }),

  listStartups: (programId: string) =>
    hubReq<{ startups: StartupDTO[] }>(`/hub/startups?programId=${programId}`),
  createStartup: (payload: Omit<StartupDTO, 'id'>) =>
    hubReq<{ startup: StartupDTO }>('/hub/startups', { method: 'POST', body: JSON.stringify(payload) }),
  deleteStartup: (id: string) =>
    hubReq<{ ok: boolean }>(`/hub/startups/${id}`, { method: 'DELETE' }),

  listHigherEd: (programId: string) =>
    hubReq<{ paths: HigherEdDTO[] }>(`/hub/higher-ed?programId=${programId}`),
  createHigherEd: (payload: Omit<HigherEdDTO, 'id'>) =>
    hubReq<{ path: HigherEdDTO }>('/hub/higher-ed', { method: 'POST', body: JSON.stringify(payload) }),
  deleteHigherEd: (id: string) =>
    hubReq<{ ok: boolean }>(`/hub/higher-ed/${id}`, { method: 'DELETE' }),

  listResearch: (programId: string) =>
    hubReq<{ papers: ResearchDTO[] }>(`/hub/research?programId=${programId}`),
  createResearch: (payload: Omit<ResearchDTO, 'id'>) =>
    hubReq<{ paper: ResearchDTO }>('/hub/research', { method: 'POST', body: JSON.stringify(payload) }),
  updateResearchStatus: (id: string, status: ResearchDTO['status']) =>
    hubReq<{ paper: ResearchDTO }>(`/hub/research/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  deleteResearch: (id: string) =>
    hubReq<{ ok: boolean }>(`/hub/research/${id}`, { method: 'DELETE' }),

  listQuestions: (programId: string) =>
    hubReq<{ questions: QuestionDTO[] }>(`/hub/questions?programId=${programId}`),
  createQuestion: (payload: Omit<QuestionDTO, 'id'>) =>
    hubReq<{ question: QuestionDTO }>('/hub/questions', { method: 'POST', body: JSON.stringify(payload) }),
  deleteQuestion: (id: string) =>
    hubReq<{ ok: boolean }>(`/hub/questions/${id}`, { method: 'DELETE' }),

  listOutcomes: (programId: string) =>
    hubReq<{ mappings: OutcomeMappingDTO[] }>(`/hub/outcomes?programId=${programId}`),
  saveOutcome: (payload: { programId: string; courseCode: string; outcomes: string[]; skills: string[] }) =>
    hubReq<{ mapping: OutcomeMappingDTO }>('/hub/outcomes', { method: 'PUT', body: JSON.stringify(payload) }),

  generateExams: (payload: { programId: string; startDate: string; semesters?: number[] }) =>
    hubReq<{ schedule: ExamScheduleResult }>('/hub/exams/generate', { method: 'POST', body: JSON.stringify(payload) }),

  findSubstitutes: (payload: { programId: string; courseCode: string; day: Weekday; slotId: string; excludeFacultyId?: string }) =>
    hubReq<{ candidates: SubstituteCandidate[] }>('/hub/faculty/substitutes', { method: 'POST', body: JSON.stringify(payload) }),

  graduationPlan: (payload: { programId: string; passedCodes: string[]; maxCreditsPerTerm: number }) =>
    hubReq<{ plan: GraduationPlanResult }>('/hub/graduation-plan', { method: 'POST', body: JSON.stringify(payload) }),

  swapTimetableSlot: (id: string, payload: { fromDay: Weekday; fromSlotId: string; toDay: Weekday; toSlotId: string }) =>
    hubReq<{ timetable: TimetableDTO }>(`/timetables/${id}/swap`, { method: 'PATCH', body: JSON.stringify(payload) }),

  assistantChat: (programId: string | undefined, message: string) =>
    hubReq<{ reply: string; mode: 'gemini' | 'local-engine' }>('/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({ programId, message }),
    }),
};
