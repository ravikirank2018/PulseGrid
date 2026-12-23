import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Command,
  FileText,
  GraduationCap,
  HelpCircle,
  Lock,
  LogOut,
  Menu,
  Plus,
  Printer,
  Rocket,
  Search,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  X,
  Briefcase,
  Award,
  GitBranch,
  GitCompare,
  GitPullRequest,
  History,
} from 'lucide-react';
import type {
  FacultyDTO,
  SnapshotDetailDTO,
  SnapshotSummaryDTO,
  TimetableDTO,
} from '@shared/types';
import {
  api,
  ApiClientError,
  type AuthUser,
  type HealthDTO,
  type ProgramDTO,
  type ProposalDTO,
} from './api/client';
import { AuthScreen } from './components/AuthScreen';
import { DependencyGraph } from './components/DependencyGraph';
import { CoursesEditorView } from './components/CoursesEditorView';
import { ImpactSimulator } from './components/ImpactSimulator';
import { SnapshotDiffView } from './components/SnapshotDiffView';
import { ProposalsView } from './components/ProposalsView';
import { AuditLogView } from './components/AuditLogView';
import { UsersAdminView } from './components/UsersAdminView';
import { FacultyView } from './components/FacultyView';
import { TimetableView } from './components/TimetableView';
import { OnboardingGuideModal } from './components/OnboardingGuideModal';
import { ResequencerView } from './components/ResequencerView';
import { StudentRoadmapView } from './components/StudentRoadmapView';
import { OutcomesMatrixView } from './components/OutcomesMatrixView';
import { CareersHubView } from './components/CareersHubView';
import { ResearchHubView } from './components/ResearchHubView';
import { PublicRoadmapPage } from './components/PublicRoadmapPage';
import { CommandPalette } from './components/CommandPalette';
import { AssistantChatbot } from './components/AssistantChatbot';
import { ToastStack, type ToastMessage } from './components/Toast';

const GUIDE_STORAGE_KEY = 'curriculum_os_guide_dismissed_v2';

type TabKey =
  | 'overview'
  | 'courses'
  | 'faculty'
  | 'timetable'
  | 'careers'
  | 'research'
  | 'resequencer'
  | 'roadmap'
  | 'outcomes'
  | 'impact'
  | 'snapshots'
  | 'proposals'
  | 'audit'
  | 'users';

export default function App() {
  const publicRoadmapCode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('roadmap')?.trim() || null;
  }, []);

  const [authChecking, setAuthChecking] = useState(!publicRoadmapCode);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [health, setHealth] = useState<HealthDTO | null>(null);

  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [selectedProgramId, setSelectedProgramId] = useState<string>('');
  const [snapshots, setSnapshots] = useState<SnapshotSummaryDTO[]>([]);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string>('');
  const [activeSnapshot, setActiveSnapshot] =
    useState<SnapshotDetailDTO | null>(null);
  const [proposals, setProposals] = useState<ProposalDTO[]>([]);
  const [faculty, setFaculty] = useState<FacultyDTO[]>([]);
  const [timetables, setTimetables] = useState<TimetableDTO[]>([]);

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [careerSubTab, setCareerSubTab] = useState<'placements' | 'hackathons' | 'startups' | 'higher-ed'>('placements');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<string | null>(null);
  const [expandedCourseCode, setExpandedCourseCode] = useState<string | null>(
    null
  );
  const [overviewSearch, setOverviewSearch] = useState('');
  const [overviewSemFilter, setOverviewSemFilter] = useState<string>('');
  const [overviewSort, setOverviewSort] = useState<'semester' | 'code' | 'credits'>('semester');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [showNewProgram, setShowNewProgram] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState<boolean>(() => {
    try {
      return localStorage.getItem(GUIDE_STORAGE_KEY) !== 'true';
    } catch {
      return false;
    }
  });
  const [newProgram, setNewProgram] = useState({
    code: '',
    name: '',
    department: '',
    degreeLevel: 'Undergraduate',
    description: '',
    adminEmail: '',
    maxCreditsPerSemester: 21,
  });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  function dismissGuide() {
    setShowGuideModal(false);
    try {
      localStorage.setItem(GUIDE_STORAGE_KEY, 'true');
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
  }

  const pushToast = useCallback(
    (tone: ToastMessage['tone'], text: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, tone, text }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5000);
    },
    []
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (publicRoadmapCode) return;
    (async () => {
      try {
        const h = await api.health();
        setHealth(h);
      } catch {
        setHealth(null);
      }
      try {
        const res = await api.me();
        setUser(res.user);
      } catch {
        setUser(null);
      } finally {
        setAuthChecking(false);
      }
    })();
  }, [publicRoadmapCode]);

  const loadSnapshotDetail = useCallback(
    async (snapId: string) => {
      if (!snapId) {
        setActiveSnapshot(null);
        return;
      }
      try {
        const res = await api.getSnapshot(snapId);
        setActiveSnapshot(res.snapshot);
      } catch (err) {
        pushToast(
          'error',
          err instanceof ApiClientError
            ? err.message
            : 'Failed to load curriculum details.'
        );
      }
    },
    [pushToast]
  );

  const loadProgramWorkspace = useCallback(
    async (programId: string, preferredSnapId?: string) => {
      if (!programId) return;
      setLoadingWorkspace(true);
      try {
        const [snapRes, propRes, facRes, ttRes] = await Promise.all([
          api.listSnapshots(programId),
          api.listProposals(programId),
          api.listFaculty(programId),
          api.listTimetables(programId),
        ]);
        setSnapshots(snapRes.snapshots);
        setProposals(propRes.proposals);
        setFaculty(facRes.faculty);
        setTimetables(ttRes.timetables);

        const targetSnap =
          (preferredSnapId &&
            snapRes.snapshots.find((s) => s.id === preferredSnapId)?.id) ||
          snapRes.snapshots[0]?.id ||
          '';
        setSelectedSnapshotId(targetSnap);
        await loadSnapshotDetail(targetSnap);
      } catch (err) {
        pushToast(
          'error',
          err instanceof ApiClientError
            ? err.message
            : 'Failed to load program data.'
        );
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [loadSnapshotDetail, pushToast]
  );

  const loadPrograms = useCallback(
    async (preferredProgramId?: string) => {
      try {
        const res = await api.listPrograms();
        setPrograms(res.programs);
        // Prefer Greenfield Institute showcase college on first load if present.
        const gitDefault = res.programs.find((p) => p.code === 'GIT-CSE')?.id;
        const nextId =
          (preferredProgramId &&
            res.programs.find((p) => p.id === preferredProgramId)?.id) ||
          selectedProgramId ||
          gitDefault ||
          res.programs[0]?.id ||
          '';
        if (nextId) {
          setSelectedProgramId(nextId);
          await loadProgramWorkspace(nextId);
        }
      } catch (err) {
        pushToast(
          'error',
          err instanceof ApiClientError
            ? err.message
            : 'Failed to fetch programs.'
        );
      }
    },
    [loadProgramWorkspace, pushToast, selectedProgramId]
  );

  useEffect(() => {
    if (user) {
      void loadPrograms();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  async function handleLogout() {
    try {
      await api.logout();
    } finally {
      setUser(null);
      setPrograms([]);
      setSnapshots([]);
      setActiveSnapshot(null);
      setProposals([]);
      setFaculty([]);
      setTimetables([]);
    }
  }

  async function handleCreateDraft(parentSnapId?: string) {
    if (!selectedProgramId) return;
    try {
      const nextNum =
        Math.max(0, ...snapshots.map((s) => s.versionNumber)) + 1;
      const res = await api.createDraftSnapshot(selectedProgramId, {
        label: `Draft Edition ${nextNum}`,
        parentSnapshotId: parentSnapId ?? selectedSnapshotId ?? undefined,
      });
      pushToast(
        'success',
        `Created editable edition ${res.snapshot.versionNumber}.`
      );
      await loadProgramWorkspace(selectedProgramId, res.snapshot.id);
      setActiveTab('courses');
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Could not create edition.'
      );
    }
  }

  async function handleApproveDraft() {
    if (!activeSnapshot || activeSnapshot.status !== 'DRAFT') return;
    try {
      const res = await api.approveSnapshot(activeSnapshot.id, {
        expectedRevision: activeSnapshot.revision,
      });
      setActiveSnapshot(res.snapshot);
      pushToast(
        'success',
        `Edition ${res.snapshot.versionNumber} is now APPROVED & locked.`
      );
      await loadProgramWorkspace(selectedProgramId, res.snapshot.id);
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Approval blocked.'
      );
    }
  }

  async function handleVerifySnapshot(id: string) {
    try {
      const res = await api.verifySnapshot(id);
      if (res.verification.intact) {
        pushToast(
          'success',
          `Integrity verified: snapshot hash matches stored record.`
        );
      } else {
        pushToast(
          'error',
          'Integrity mismatch: snapshot content does not match its recorded hash!'
        );
      }
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Verification failed.'
      );
    }
  }

  async function handleCreateProgram(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await api.createProgram({
        ...newProgram,
        code: newProgram.code.trim().toUpperCase(),
        maxCreditsPerSemester: Number(newProgram.maxCreditsPerSemester),
      });
      pushToast('success', `Created program ${res.program.code}.`);
      setShowNewProgram(false);
      setNewProgram({
        code: '',
        name: '',
        department: '',
        degreeLevel: 'Undergraduate',
        description: '',
        adminEmail: '',
        maxCreditsPerSemester: 21,
      });
      await loadPrograms(res.program.id);
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiClientError
          ? err.message
          : 'Failed to create program.'
      );
    }
  }

  const overviewCourses = useMemo(() => {
    const list = activeSnapshot?.courses ?? [];
    const q = overviewSearch.trim().toLowerCase();
    return [...list]
      .filter((c) => {
        if (overviewSemFilter && String(c.semester) !== overviewSemFilter) {
          return false;
        }
        if (!q) return true;
        return (
          c.code.toLowerCase().includes(q) ||
          c.title.toLowerCase().includes(q) ||
          c.department.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (overviewSort === 'code') return a.code.localeCompare(b.code);
        if (overviewSort === 'credits') return b.credits - a.credits;
        return a.semester - b.semester || a.code.localeCompare(b.code);
      });
  }, [activeSnapshot, overviewSearch, overviewSemFilter, overviewSort]);

  const overviewSemesters = useMemo(
    () =>
      [...new Set((activeSnapshot?.courses ?? []).map((c) => c.semester))].sort(
        (a, b) => a - b
      ),
    [activeSnapshot]
  );

  if (publicRoadmapCode) {
    return <PublicRoadmapPage programCode={publicRoadmapCode} />;
  }

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white text-sm text-slate-500">
        Loading CURRICULUM OS…
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        dbMode={health?.database.mode}
        dbConnected={health?.database.connected}
        onAuthenticated={(u) => setUser(u)}
      />
    );
  }

  const pendingCount = proposals.filter((p) => p.status === 'IN_REVIEW').length;
  const primaryNav: Array<{ key: TabKey; label: string; badge?: number }> = [
    { key: 'overview', label: 'Overview' },
    { key: 'courses', label: 'Courses' },
    { key: 'faculty', label: 'Faculty' },
    { key: 'timetable', label: 'Timetable' },
    { key: 'careers', label: 'Careers' },
    { key: 'research', label: 'Research' },
  ];
  const moreNav: Array<{ key: TabKey; label: string; badge?: number }> = [
    { key: 'resequencer', label: 'Re-Sequencer' },
    { key: 'roadmap', label: 'Student Roadmap' },
    { key: 'outcomes', label: 'Outcomes (PO/ABET)' },
    { key: 'impact', label: 'Impact Simulator' },
    { key: 'snapshots', label: 'Snapshots & Diff' },
    { key: 'proposals', label: 'Proposals', badge: pendingCount || undefined },
    { key: 'audit', label: 'Audit Log' },
    ...(user.role === 'ADMIN' ? [{ key: 'users' as TabKey, label: 'Users & Roles' }] : []),
  ];
  const navItems = [...primaryNav, ...moreNav];
  const isMoreActive = moreNav.some((m) => m.key === activeTab);

  const activeProgram =
    programs.find((p) => p.id === selectedProgramId) ?? null;
  const selectedCourseObj =
    selectedCourse && activeSnapshot
      ? activeSnapshot.courses.find((c) => c.code === selectedCourse) ?? null
      : null;

  const userInitials = user.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase())
    .join('');

  const totalWeeklyClasses = timetables.reduce(
    (sum, t) => sum + t.totalSessionsPlaced,
    0
  );

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* === FLOATING SAGE-GREEN PILL HEADER NAVBAR (matches reference UI) === */}
      <header className="sticky top-0 z-30 bg-white/95 px-3 pt-3 pb-2 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-3 rounded-3xl bg-[#d8e4c5] px-4 py-2.5 sm:px-6">
          {/* Left: Clean bold wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="shrink-0 text-left text-sm font-black tracking-wide text-slate-950 sm:text-base"
          >
            CURRICULUM OS
          </button>

          {/* Center: Pill navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 lg:flex"
          >
            {primaryNav.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.key);
                    setMoreMenuOpen(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-neutral-950 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-black/5 hover:text-slate-950'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <div className="relative">
              <button
                type="button"
                onClick={() => setMoreMenuOpen((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                  isMoreActive
                    ? 'bg-neutral-950 text-white'
                    : 'text-slate-700 hover:bg-black/5 hover:text-slate-950'
                }`}
              >
                More
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              {moreMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
                  {moreNav.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.key);
                        setMoreMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold ${
                        activeTab === item.key
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-700 hover:bg-[#f1f4f6]'
                      }`}
                    >
                      <span>{item.label}</span>
                      {item.badge !== undefined && (
                        <span className="rounded-full bg-[#f8df72] px-1.5 py-0.5 text-[10px] font-bold text-slate-900">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="ml-1 inline-flex items-center gap-1.5 rounded-full bg-white/70 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-white"
              title="Open Command Palette (Ctrl+K)"
            >
              <Command className="h-3 w-3" />
              <span>Ctrl+K</span>
            </button>
          </nav>

          {/* Right: User profile pill + Sign out + mobile menu button */}
          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2.5 rounded-full bg-white/60 py-1 pl-1 pr-3 sm:flex">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#fde68a] text-xs font-bold text-slate-900">
                {userInitials || 'U'}
              </span>
              <div className="leading-tight">
                <div className="text-xs font-bold text-slate-900">
                  {user.name}
                </div>
                <div className="text-[10px] font-medium text-slate-600">
                  {user.role}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              title="Sign out"
              className="rounded-full bg-white/70 p-2 text-slate-700 transition hover:bg-white hover:text-slate-950"
            >
              <LogOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="rounded-full bg-white/70 p-2 text-slate-800 lg:hidden"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile dropdown nav */}
        {mobileMenuOpen && (
          <div className="mx-auto mt-2 max-w-[1360px] rounded-2xl border border-slate-200 bg-white p-2 shadow-lg lg:hidden">
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {navItems.map((item) => {
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`rounded-full px-3 py-2 text-xs font-semibold ${
                      active
                        ? 'bg-neutral-950 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* === SUB-HEADER: Program Picker + Live Status + Actions === */}
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3 px-4 pt-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedProgramId}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedProgramId(id);
              setSelectedCourse(null);
              setExpandedCourseCode(null);
              void loadProgramWorkspace(id);
            }}
            aria-label="Select college or degree program"
            className="rounded-full border border-slate-200 bg-[#f6f8fa] px-4 py-2 text-xs font-bold text-slate-900 outline-none focus:border-blue-400"
          >
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>

          {activeProgram?.code === 'GIT-CSE' && (
            <span className="inline-flex items-center rounded-full bg-[#d8ccf8]/70 px-3 py-1 text-[11px] font-bold text-slate-900">
              Demo College
            </span>
          )}

          {activeSnapshot && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold ${
                activeSnapshot.status === 'APPROVED'
                  ? 'bg-[#def2e6] text-emerald-900'
                  : 'bg-[#fef3c7] text-amber-900'
              }`}
            >
              {activeSnapshot.status === 'APPROVED' && (
                <Lock className="h-3 w-3" />
              )}
              {activeSnapshot.status === 'APPROVED' ? 'Approved' : 'Draft'}
            </span>
          )}

          {health && (
            <span className="hidden items-center gap-1.5 text-[11px] font-medium text-slate-500 sm:inline-flex">
              <span
                className={`h-2 w-2 rounded-full ${
                  health.database.connected ? 'bg-emerald-500' : 'bg-rose-400'
                }`}
              />
              {health.database.mode === 'atlas'
                ? 'MongoDB Atlas · Live'
                : `Database: ${health.database.mode}`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowGuideModal(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <HelpCircle className="h-3.5 w-3.5 text-blue-600" />
            Guide
          </button>
          {activeSnapshot && (
            <button
              type="button"
              onClick={() => void handleVerifySnapshot(activeSnapshot.id)}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Verify Hash
            </button>
          )}
          {activeSnapshot?.status === 'DRAFT' &&
            (user.role === 'REVIEWER' || user.role === 'ADMIN') && (
              <button
                type="button"
                onClick={() => void handleApproveDraft()}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Approve &amp; Lock
              </button>
            )}
          <button
            type="button"
            onClick={() => setShowNewProgram(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-blue-500 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-600"
          >
            <Plus className="h-3.5 w-3.5" />
            New Program
          </button>
        </div>
      </div>

      {/* === MAIN CONTENT === */}
      <main className="mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-6">
        {loadingWorkspace && !activeSnapshot ? (
          <div className="py-20 text-center text-sm text-slate-500">
            Loading college curriculum…
          </div>
        ) : !activeSnapshot && activeTab !== 'users' && activeTab !== 'audit' ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-[#f6f8fa] px-6 py-20 text-center">
            <BookOpen className="h-10 w-10 text-slate-300" />
            <h2 className="mt-3 text-base font-semibold text-slate-800">
              No degree programs yet
            </h2>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Create your first college program to manage subjects, faculty, timetables, and prerequisite graphs.
            </p>
            <button
              type="button"
              onClick={() => setShowNewProgram(true)}
              className="mt-4 rounded-full bg-blue-500 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-600"
            >
              + New Program
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'overview' && activeSnapshot && (
              <div className="space-y-6">
                {/* Bold Page Heading matching reference screenshot */}
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h1 className="text-2xl font-extrabold uppercase tracking-tight text-slate-950 sm:text-3xl">
                      {activeProgram?.name ?? activeSnapshot.programName}
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">
                      {activeProgram?.description ||
                        'Manage subjects, assign faculty, generate conflict-free timetables, and track prerequisites.'}
                      {activeProgram?.adminEmail && (
                        <>
                          {' · '}
                          <a
                            href={`mailto:${activeProgram.adminEmail}`}
                            className="font-medium text-blue-600 hover:underline"
                          >
                            {activeProgram.adminEmail}
                          </a>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('faculty')}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#f1f4f6] px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-200"
                    >
                      <Users className="h-3.5 w-3.5" />
                      Add Faculty
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('timetable')}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#f8df72] px-4 py-2 text-xs font-bold text-slate-900 hover:bg-[#f5d54d]"
                    >
                      <CalendarDays className="h-3.5 w-3.5" />
                      Generate Timetable
                    </button>
                  </div>
                </div>

                {/* === 3 PASTEL KPI CARDS (matches screenshot aesthetic!) === */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div className="flex items-center gap-4 rounded-3xl bg-[#f1f4f6] px-6 py-5">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#d8ccf8] text-slate-900">
                      <BookOpen className="h-6 w-6" />
                    </div>
                    <div>
                      <div className="text-2xl font-extrabold uppercase tracking-tight text-slate-950">
                        {activeSnapshot.analysis.nodeCount} Subjects
                      </div>
                      <div className="text-sm text-slate-500">
                        {activeSnapshot.analysis.totalCredits} total credits · Health {activeSnapshot.analysis.integrityScore}%
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 rounded-3xl bg-[#f1f4f6] px-6 py-5">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#fde68a] text-slate-900">
                      <Users className="h-6 w-6" />
                    </div>
                    <div>
                      <div className="text-2xl font-extrabold uppercase tracking-tight text-slate-950">
                        {faculty.length} Faculty
                      </div>
                      <div className="text-sm text-slate-500">
                        Active instructors assigned
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 rounded-3xl bg-[#f1f4f6] px-6 py-5">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#f9c6cf] text-slate-900">
                      <CalendarDays className="h-6 w-6" />
                    </div>
                    <div>
                      <div className="text-2xl font-extrabold uppercase tracking-tight text-slate-950">
                        {totalWeeklyClasses} Classes
                      </div>
                      <div className="text-sm text-slate-500">
                        {timetables.length} weekly timetable(s) ready
                      </div>
                    </div>
                  </div>
                </div>

                {/* === FRESH FEATURE HUB GRID === */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-800">
                      Explore All Features
                    </h2>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#f1f4f6] px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Print Brochure
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {[
                      { title: 'Semester Re-Sequencer', desc: 'Drag courses between terms with live clash & path alerts', bg: '#e9e3fb', icon: Sparkles, go: () => setActiveTab('resequencer') },
                      { title: 'Student Roadmap & Grad', desc: 'Shareable no-login URL & shortest graduation plan', bg: '#def2e6', icon: GraduationCap, go: () => setActiveTab('roadmap') },
                      { title: 'Placements & Skill Tests', desc: 'Coding, aptitude, comm scores & company matching', bg: '#fef3c7', icon: Briefcase, go: () => { setCareerSubTab('placements'); setActiveTab('careers'); } },
                      { title: 'Hackathons & Open Source', desc: 'Nearby hackathons, GSoC, LFX & bookmark tracker', bg: '#fce2e6', icon: Trophy, go: () => { setCareerSubTab('hackathons'); setActiveTab('careers'); } },
                      { title: 'Startups & Funding Hub', desc: 'Enterprise ideas, incubators, grants & milestones', bg: '#dbeafe', icon: Rocket, go: () => { setCareerSubTab('startups'); setActiveTab('careers'); } },
                      { title: 'Higher Education Guide', desc: 'MS, M.Tech (GATE), MBA exams & scholarships', bg: '#e4edd5', icon: GraduationCap, go: () => { setCareerSubTab('higher-ed'); setActiveTab('careers'); } },
                      { title: 'Research & Question Bank', desc: 'Publications pipeline & printable Bloom’s exam papers', bg: '#e9e3fb', icon: FileText, go: () => setActiveTab('research') },
                      { title: 'Outcomes PO/ABET Matrix', desc: 'Interactive accreditation heatmap & skill coverage', bg: '#fef3c7', icon: Award, go: () => setActiveTab('outcomes') },
                      { title: 'Impact Simulator', desc: 'Check all downstream courses before removing one', bg: '#fce2e6', icon: GitBranch, go: () => setActiveTab('impact') },
                      { title: 'Snapshots & Diff', desc: 'Immutable editions, hash verify & delta compare', bg: '#dbeafe', icon: GitCompare, go: () => setActiveTab('snapshots') },
                      { title: 'Proposals & Approvals', desc: 'Separation-of-duties review & approval queue', bg: '#def2e6', icon: GitPullRequest, go: () => setActiveTab('proposals') },
                      { title: 'Permanent Audit Log', desc: 'Complete immutable governance activity history', bg: '#f1f4f6', icon: History, go: () => setActiveTab('audit') },
                    ].map((card) => {
                      const CardIcon = card.icon;
                      return (
                        <button
                          key={card.title}
                          type="button"
                          onClick={card.go}
                          className="group flex items-start gap-3 rounded-3xl border border-slate-200/70 bg-white p-4 text-left transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-sm"
                        >
                          <span
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-slate-900"
                            style={{ backgroundColor: card.bg }}
                          >
                            <CardIcon className="h-5 w-5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-slate-900 group-hover:text-blue-600">
                              {card.title}
                            </div>
                            <div className="mt-0.5 text-[11px] leading-snug text-slate-500">
                              {card.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* === ROUNDED SEARCH + FILTER + SORT + ACCORDION COURSE LIST (matches screenshot!) === */}
                <div className="rounded-3xl bg-[#f6f8fa] p-4 sm:p-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-1 flex-wrap items-center gap-2.5">
                      <div className="relative min-w-[210px] flex-1 max-w-sm">
                        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={overviewSearch}
                          onChange={(e) => setOverviewSearch(e.target.value)}
                          placeholder="Search subjects…"
                          className="w-full rounded-full border border-slate-200 bg-white py-2 pl-10 pr-4 text-sm outline-none focus:border-blue-400"
                        />
                      </div>
                      <select
                        value={overviewSemFilter}
                        onChange={(e) => setOverviewSemFilter(e.target.value)}
                        className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 outline-none focus:border-blue-400"
                      >
                        <option value="">All semesters</option>
                        {overviewSemesters.map((s) => (
                          <option key={s} value={String(s)}>
                            Semester {s}
                          </option>
                        ))}
                      </select>
                    </div>

                    <select
                      value={overviewSort}
                      onChange={(e) =>
                        setOverviewSort(
                          e.target.value as 'semester' | 'code' | 'credits'
                        )
                      }
                      aria-label="Sort subjects"
                      className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 outline-none focus:border-blue-400"
                    >
                      <option value="semester">Sort: Semester</option>
                      <option value="code">Sort: Code</option>
                      <option value="credits">Sort: Credits</option>
                    </select>
                  </div>

                  <div className="space-y-3">
                    {overviewCourses.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center text-sm text-slate-400">
                        No subjects match your filter.
                      </div>
                    ) : (
                      overviewCourses.slice(0, 12).map((course) => {
                        const isOpen = expandedCourseCode === course.code;
                        const assignedTeachers = faculty.filter((f) =>
                          f.subjects.includes(course.code)
                        );
                        return (
                          <div
                            key={course.code}
                            className="overflow-hidden rounded-2xl border border-slate-200/70 bg-white transition hover:border-slate-300"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCourseCode(
                                    isOpen ? null : course.code
                                  )
                                }
                                className="flex min-w-0 flex-1 items-center gap-3 text-left"
                              >
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500">
                                  <ChevronDown
                                    className={`h-4 w-4 transition-transform ${
                                      isOpen ? 'rotate-180' : ''
                                    }`}
                                  />
                                </span>
                                {course.imageUrl && (
                                  <img
                                    src={course.imageUrl}
                                    alt={course.title}
                                    className="h-9 w-12 shrink-0 rounded-lg border border-slate-200 object-cover"
                                  />
                                )}
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-extrabold uppercase tracking-tight text-slate-900">
                                    {course.code} · {course.title}
                                  </div>
                                  <div className="text-xs text-slate-500">
                                    Semester {course.semester} · {course.credits} credits · {course.category}
                                    {assignedTeachers.length > 0
                                      ? ` · ${assignedTeachers.map((t) => t.name).join(', ')}`
                                      : ''}
                                  </div>
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCourse(course.code);
                                  document
                                    .getElementById('dependency-graph-section')
                                    ?.scrollIntoView({ behavior: 'smooth' });
                                }}
                                className="inline-flex items-center gap-1 rounded-full bg-[#f8df72] px-4 py-2 text-xs font-bold text-slate-900 transition hover:bg-[#f5d54d]"
                              >
                                View subject
                                <ChevronRight className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            {isOpen && (
                              <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 text-xs text-slate-600">
                                <p>
                                  {course.description ||
                                    'No course description added yet.'}
                                </p>
                                <div className="mt-2.5 flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setActiveTab('courses')}
                                    className="rounded-full bg-white px-3 py-1 font-semibold text-slate-800 ring-1 ring-slate-200 hover:bg-slate-100"
                                  >
                                    Edit course / image
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setActiveTab('timetable')}
                                    className="rounded-full bg-white px-3 py-1 font-semibold text-slate-800 ring-1 ring-slate-200 hover:bg-slate-100"
                                  >
                                    Open Semester {course.semester} timetable
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setActiveTab('impact')}
                                    className="rounded-full bg-rose-50 px-3 py-1 font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
                                  >
                                    Simulate removal
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* === Interactive Prerequisite Graph + Inspector === */}
                <section
                  id="dependency-graph-section"
                  className="grid grid-cols-1 gap-5 xl:grid-cols-12"
                >
                  <div className="xl:col-span-9">
                    <div className="mb-2.5 flex items-center justify-between">
                      <h2 className="text-base font-extrabold uppercase tracking-tight text-slate-900">
                        Prerequisite Dependency Map
                      </h2>
                      <span className="text-xs text-slate-500">
                        {activeSnapshot.analysis.edgeCount} links · Critical path: {activeSnapshot.analysis.criticalPathLength}
                      </span>
                    </div>
                    <DependencyGraph
                      courses={activeSnapshot.courses}
                      edges={activeSnapshot.edges}
                      analysis={activeSnapshot.analysis}
                      selectedCourse={selectedCourse}
                      onSelectCourse={setSelectedCourse}
                    />
                  </div>
                  <div className="space-y-4 xl:col-span-3">
                    {selectedCourseObj ? (
                      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-[#f6f8fa]">
                        {selectedCourseObj.imageUrl && (
                          <img
                            src={selectedCourseObj.imageUrl}
                            alt={selectedCourseObj.title}
                            className="h-32 w-full object-cover"
                          />
                        )}
                        <div className="p-4">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-sm font-bold text-blue-700">
                              {selectedCourseObj.code}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedCourse(null)}
                              className="text-xs text-slate-400 hover:text-slate-700"
                            >
                              Clear
                            </button>
                          </div>
                          <h3 className="mt-1 text-sm font-bold text-slate-900">
                            {selectedCourseObj.title}
                          </h3>
                          <p className="mt-1 text-xs text-slate-600">
                            {selectedCourseObj.description || 'No description provided.'}
                          </p>
                          <button
                            type="button"
                            onClick={() => setActiveTab('impact')}
                            className="mt-3 w-full rounded-full bg-[#f8df72] px-3 py-2 text-xs font-bold text-slate-900 hover:bg-[#f5d54d]"
                          >
                            Simulate Removing {selectedCourseObj.code}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-3xl bg-[#f1f4f6] p-5 text-xs text-slate-600">
                        Click any subject node in the graph to highlight its upstream prerequisites and downstream dependents.
                      </div>
                    )}

                    <div className="rounded-3xl bg-[#f1f4f6] p-5">
                      <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-800">
                        <Activity className="h-3.5 w-3.5 text-blue-600" />
                        Diagnostics ({activeSnapshot.analysis.violations.length})
                      </h3>
                      <div className="mt-3 space-y-2">
                        {activeSnapshot.analysis.violations.length === 0 ? (
                          <div className="flex items-center gap-2 rounded-2xl bg-[#def2e6] px-3 py-2.5 text-xs font-medium text-emerald-900">
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                            Curriculum is healthy — zero issues.
                          </div>
                        ) : (
                          activeSnapshot.analysis.violations.map((v) => (
                            <div
                              key={v.signature}
                              className={`rounded-2xl px-3 py-2 text-[11px] ${
                                v.severity === 'ERROR'
                                  ? 'bg-[#fce2e6] text-rose-900'
                                  : 'bg-[#fef3c7] text-amber-900'
                              }`}
                            >
                              <div className="flex items-center gap-1 font-bold">
                                <AlertTriangle className="h-3 w-3 shrink-0" />
                                {v.type}
                              </div>
                              <p className="mt-0.5 leading-snug">{v.message}</p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'courses' && activeSnapshot && (
              <CoursesEditorView
                snapshot={activeSnapshot}
                onSnapshotUpdated={(snap) => {
                  setActiveSnapshot(snap);
                  void loadProgramWorkspace(selectedProgramId, snap.id);
                }}
                onCreateDraftFromSnapshot={() =>
                  void handleCreateDraft(activeSnapshot.id)
                }
                onReloadSnapshot={() =>
                  void loadSnapshotDetail(activeSnapshot.id)
                }
                onToast={pushToast}
              />
            )}

            {activeTab === 'faculty' && activeSnapshot && (
              <FacultyView
                programId={selectedProgramId}
                courses={activeSnapshot.courses}
                faculty={faculty}
                onRefresh={() =>
                  void loadProgramWorkspace(selectedProgramId, selectedSnapshotId)
                }
                onToast={pushToast}
              />
            )}

            {activeTab === 'timetable' && activeSnapshot && (
              <TimetableView
                programId={selectedProgramId}
                snapshotId={activeSnapshot.id}
                courses={activeSnapshot.courses}
                faculty={faculty}
                timetables={timetables}
                onRefresh={() =>
                  void loadProgramWorkspace(selectedProgramId, selectedSnapshotId)
                }
                onToast={pushToast}
              />
            )}

            {activeTab === 'careers' && (
              <CareersHubView
                programId={selectedProgramId}
                initialSubTab={careerSubTab}
                onToast={pushToast}
              />
            )}

            {activeTab === 'research' && activeSnapshot && (
              <ResearchHubView
                programId={selectedProgramId}
                courses={activeSnapshot.courses}
                onToast={pushToast}
              />
            )}

            {activeTab === 'resequencer' && activeSnapshot && (
              <ResequencerView
                snapshot={activeSnapshot}
                onProposalCreated={() => {
                  void loadProgramWorkspace(selectedProgramId, activeSnapshot.id);
                  setActiveTab('proposals');
                }}
                onToast={pushToast}
              />
            )}

            {activeTab === 'roadmap' && activeSnapshot && (
              <StudentRoadmapView
                programId={selectedProgramId}
                programCode={activeSnapshot.programCode}
                programName={activeSnapshot.programName}
                snapshot={activeSnapshot}
                onToast={pushToast}
              />
            )}

            {activeTab === 'outcomes' && activeSnapshot && (
              <OutcomesMatrixView
                programId={selectedProgramId}
                courses={activeSnapshot.courses}
                onToast={pushToast}
              />
            )}

            {activeTab === 'impact' && activeSnapshot && (
              <ImpactSimulator
                snapshotId={activeSnapshot.id}
                courses={activeSnapshot.courses}
                edges={activeSnapshot.edges}
                analysis={activeSnapshot.analysis}
                onProposalCreated={() => {
                  void loadProgramWorkspace(
                    selectedProgramId,
                    activeSnapshot.id
                  );
                  setActiveTab('proposals');
                }}
                onToast={pushToast}
              />
            )}

            {activeTab === 'snapshots' && (
              <SnapshotDiffView
                snapshots={snapshots}
                onCreateDraft={() => void handleCreateDraft()}
                onSelectSnapshot={(id) => {
                  setSelectedSnapshotId(id);
                  void loadSnapshotDetail(id);
                  setActiveTab('overview');
                }}
                onVerifySnapshot={(id) => void handleVerifySnapshot(id)}
                onToast={pushToast}
              />
            )}

            {activeTab === 'proposals' && activeSnapshot && (
              <ProposalsView
                programId={selectedProgramId}
                currentUser={user}
                snapshots={snapshots}
                activeCourses={activeSnapshot.courses}
                proposals={proposals}
                onRefresh={() =>
                  void loadProgramWorkspace(
                    selectedProgramId,
                    selectedSnapshotId
                  )
                }
                onToast={pushToast}
              />
            )}

            {activeTab === 'audit' && (
              <AuditLogView
                programId={selectedProgramId}
                onToast={pushToast}
              />
            )}

            {activeTab === 'users' && user.role === 'ADMIN' && (
              <UsersAdminView onToast={pushToast} />
            )}
          </>
        )}
      </main>

      {/* New Program Modal */}
      {showNewProgram && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <form
            onSubmit={handleCreateProgram}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900">
                Create Degree Program
              </h2>
              <button
                type="button"
                onClick={() => setShowNewProgram(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700">Program Code</label>
                <input
                  required
                  placeholder="EE-BS"
                  value={newProgram.code}
                  onChange={(e) =>
                    setNewProgram((p) => ({ ...p, code: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono uppercase"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Program Name</label>
                <input
                  required
                  placeholder="B.S. Electrical Engineering"
                  value={newProgram.name}
                  onChange={(e) =>
                    setNewProgram((p) => ({ ...p, name: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700">Department</label>
                  <input
                    required
                    placeholder="Electrical Engineering"
                    value={newProgram.department}
                    onChange={(e) =>
                      setNewProgram((p) => ({ ...p, department: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">
                    Max Credits/Sem
                  </label>
                  <input
                    required
                    type="number"
                    min={6}
                    max={36}
                    value={newProgram.maxCreditsPerSemester}
                    onChange={(e) =>
                      setNewProgram((p) => ({
                        ...p,
                        maxCreditsPerSemester: Number(e.target.value),
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-700">
                  Admin Contact Email (optional)
                </label>
                <input
                  type="email"
                  placeholder="chair@institution.edu"
                  value={newProgram.adminEmail}
                  onChange={(e) =>
                    setNewProgram((p) => ({ ...p, adminEmail: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Description</label>
                <textarea
                  rows={2}
                  value={newProgram.description}
                  onChange={(e) =>
                    setNewProgram((p) => ({ ...p, description: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewProgram(false)}
                className="rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-blue-500 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-600"
              >
                Create Program
              </button>
            </div>
          </form>
        </div>
      )}

      <OnboardingGuideModal
        open={showGuideModal}
        onClose={dismissGuide}
        onSkip={dismissGuide}
        onJumpToTab={(tab) => setActiveTab(tab)}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        courses={activeSnapshot?.courses ?? []}
        faculty={faculty}
        onNavigate={(tab) => setActiveTab(tab as TabKey)}
      />

      <AssistantChatbot programId={selectedProgramId || undefined} />

      <ToastStack
        messages={toasts}
        onDismiss={(id) =>
          setToasts((prev) => prev.filter((t) => t.id !== id))
        }
      />
    </div>
  );
}
