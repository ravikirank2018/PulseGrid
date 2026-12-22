import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  GitBranch,
  GitCompare,
  GitPullRequest,
  History,
  Lock,
  LogOut,
  Menu,
  Plus,
  Shield,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { SnapshotDetailDTO, SnapshotSummaryDTO } from '@shared/types';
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
import { ToastStack, type ToastMessage } from './components/Toast';

type TabKey =
  | 'overview'
  | 'courses'
  | 'impact'
  | 'snapshots'
  | 'proposals'
  | 'audit'
  | 'users';

export default function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [health, setHealth] = useState<HealthDTO | null>(null);

  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [selectedProgramId, setSelectedProgramId] = useState<string>('');
  const [snapshots, setSnapshots] = useState<SnapshotSummaryDTO[]>([]);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string>('');
  const [activeSnapshot, setActiveSnapshot] =
    useState<SnapshotDetailDTO | null>(null);
  const [proposals, setProposals] = useState<ProposalDTO[]>([]);

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [selectedCourse, setSelectedCourse] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [showNewProgram, setShowNewProgram] = useState(false);
  const [showGuide, setShowGuide] = useState(true);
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
  }, []);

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
            : 'Failed to load snapshot details.'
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
        const [snapRes, propRes] = await Promise.all([
          api.listSnapshots(programId),
          api.listProposals(programId),
        ]);
        setSnapshots(snapRes.snapshots);
        setProposals(propRes.proposals);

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
        const nextId =
          (preferredProgramId &&
            res.programs.find((p) => p.id === preferredProgramId)?.id) ||
          selectedProgramId ||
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
        `Created editable draft snapshot v${res.snapshot.versionNumber}.`
      );
      await loadProgramWorkspace(selectedProgramId, res.snapshot.id);
      setActiveTab('courses');
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Could not create draft.'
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
        `Snapshot v${res.snapshot.versionNumber} is now APPROVED & immutable (SHA-256 locked).`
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
          `SHA-256 integrity verified: ${res.verification.computedHash.slice(0, 16)}… matches stored hash.`
        );
      } else {
        pushToast(
          'error',
          'HASH MISMATCH: snapshot content does not match its recorded SHA-256 digest!'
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

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Initializing CURRICULUM OS…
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
  const navItems: Array<{
    key: TabKey;
    label: string;
    icon: typeof Activity;
    badge?: number;
  }> = [
    { key: 'overview', label: 'Overview & Graph', icon: GitBranch },
    { key: 'courses', label: 'Courses & Edges', icon: BookOpen },
    { key: 'impact', label: 'Impact Simulator', icon: Trash2 },
    { key: 'snapshots', label: 'Snapshots & Diff', icon: GitCompare },
    {
      key: 'proposals',
      label: 'Proposals',
      icon: GitPullRequest,
      badge: pendingCount || undefined,
    },
    { key: 'audit', label: 'Audit Log', icon: History },
    ...(user.role === 'ADMIN'
      ? [{ key: 'users' as TabKey, label: 'Users & Roles', icon: Shield }]
      : []),
  ];

  const activeProgram =
    programs.find((p) => p.id === selectedProgramId) ?? null;

  const selectedCourseObj =
    selectedCourse && activeSnapshot
      ? activeSnapshot.courses.find((c) => c.code === selectedCourse) ?? null
      : null;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Sidebar (desktop) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-slate-900 text-slate-100 transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
          <div>
            <div className="text-sm font-bold tracking-[0.12em] text-white">
              CURRICULUM OS
            </div>
            <div className="text-[11px] text-slate-400">
              {user.role.charAt(0) + user.role.slice(1).toLowerCase()} Workspace
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Program selector */}
        <div className="border-b border-slate-800 p-4">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Degree Program</span>
            <button
              type="button"
              onClick={() => setShowNewProgram(true)}
              className="inline-flex items-center gap-0.5 text-indigo-400 hover:text-indigo-300"
            >
              <Plus className="h-3 w-3" /> New
            </button>
          </div>
          <select
            value={selectedProgramId}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedProgramId(id);
              setSelectedCourse(null);
              void loadProgramWorkspace(id);
            }}
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-2 text-xs font-medium text-white outline-none focus:border-indigo-500"
          >
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Nav */}
        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveTab(item.key);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-indigo-500/20 text-indigo-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* User footer */}
        <div className="border-t border-slate-800 p-4">
          <div className="flex items-center justify-between">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-white">
                {user.name}
              </div>
              <div className="truncate text-[11px] text-slate-400">
                {user.role} · {user.email}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              title="Sign out"
              className="ml-2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
          {health && (
            <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-400">
              <span
                className={`h-2 w-2 rounded-full ${
                  health.database.connected ? 'bg-emerald-400' : 'bg-rose-400'
                }`}
              />
              <span>
                {health.database.mode === 'atlas'
                  ? 'MongoDB Atlas · Live'
                  : `MongoDB (${health.database.mode})`}
              </span>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex h-16 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-sm font-bold text-slate-900">
                {activeSnapshot
                  ? `${activeSnapshot.programCode} · ${activeSnapshot.label}`
                  : 'Select or create a program'}
              </h1>
              {activeSnapshot && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                      activeSnapshot.status === 'APPROVED'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {activeSnapshot.status === 'APPROVED' && (
                      <Lock className="h-2.5 w-2.5" />
                    )}
                    {activeSnapshot.status === 'APPROVED' ? 'Approved' : 'Draft'}
                  </span>
                  {activeProgram?.adminEmail && (
                    <a
                      href={`mailto:${activeProgram.adminEmail}`}
                      className="hidden text-indigo-600 hover:underline sm:inline"
                    >
                      Admin: {activeProgram.adminEmail}
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {snapshots.length > 0 && (
              <select
                value={selectedSnapshotId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedSnapshotId(id);
                  setSelectedCourse(null);
                  void loadSnapshotDetail(id);
                }}
                aria-label="Select snapshot version"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
              >
                {snapshots.map((s) => (
                  <option key={s.id} value={s.id}>
                    v{s.versionNumber} ({s.status}) — {s.label}
                  </option>
                ))}
              </select>
            )}

            {activeSnapshot && (
              <button
                type="button"
                onClick={() => void handleVerifySnapshot(activeSnapshot.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Approve &amp; Lock
                </button>
              )}

            {activeSnapshot?.status === 'APPROVED' && (
              <button
                type="button"
                onClick={() => void handleCreateDraft(activeSnapshot.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Fork Draft
              </button>
            )}
          </div>
        </header>

        {/* Main Workspace Body */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 lg:p-6">
          {loadingWorkspace && !activeSnapshot ? (
            <div className="py-20 text-center text-sm text-slate-500">
              Loading curriculum snapshot…
            </div>
          ) : !activeSnapshot && activeTab !== 'users' && activeTab !== 'audit' ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-20 text-center">
              <BookOpen className="h-10 w-10 text-slate-300" />
              <h2 className="mt-3 text-base font-semibold text-slate-800">
                No degree programs yet
              </h2>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                Create your first degree program to begin mapping courses,
                prerequisite rules, and approved curriculum baselines.
              </p>
              <button
                type="button"
                onClick={() => setShowNewProgram(true)}
                className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Create Degree Program
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && activeSnapshot && (
                <div className="space-y-5">
                  {/* Compact Quick Start Guide */}
                  {showGuide && (
                    <div className="rounded-xl border border-indigo-100 bg-white p-4 shadow-xs">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h2 className="text-sm font-semibold text-slate-900">
                            How to use CURRICULUM OS
                          </h2>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Follow these four steps to manage courses, check prerequisite impact, and approve official degree plans.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowGuide(false)}
                          className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          aria-label="Hide quick start guide"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                        {[
                          {
                            step: '1',
                            title: 'Explore the graph',
                            desc: 'Click any course below to see its prerequisites and dependent courses.',
                            tab: 'overview' as TabKey,
                          },
                          {
                            step: '2',
                            title: 'Add courses & images',
                            desc: 'Open Courses & Edges to add subjects, cover images, and prerequisite links.',
                            tab: 'courses' as TabKey,
                          },
                          {
                            step: '3',
                            title: 'Simulate removals',
                            desc: 'Check downstream impact before removing a course without altering live data.',
                            tab: 'impact' as TabKey,
                          },
                          {
                            step: '4',
                            title: 'Review & approve',
                            desc: 'Submit changes under Proposals for review and lock approved editions.',
                            tab: 'proposals' as TabKey,
                          },
                        ].map((item) => (
                          <button
                            key={item.step}
                            type="button"
                            onClick={() => setActiveTab(item.tab)}
                            className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40"
                          >
                            <div className="text-[11px] font-bold text-indigo-600">
                              STEP {item.step}
                            </div>
                            <div className="mt-0.5 text-xs font-semibold text-slate-900">
                              {item.title}
                            </div>
                            <div className="mt-0.5 text-[11px] leading-snug text-slate-600">
                              {item.desc}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Live Computed KPIs */}
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                      <div className="text-[11px] font-medium text-slate-500">
                        Health Score
                      </div>
                      <div className="mt-1 text-2xl font-bold text-slate-900">
                        {activeSnapshot.analysis.integrityScore}%
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {activeSnapshot.analysis.isDAG
                          ? 'No circular dependencies'
                          : 'Circular dependency found'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                      <div className="text-[11px] font-medium text-slate-500">
                        Courses
                      </div>
                      <div className="mt-1 text-2xl font-bold text-slate-900">
                        {activeSnapshot.analysis.nodeCount}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {activeSnapshot.analysis.totalCredits} total credits
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                      <div className="text-[11px] font-medium text-slate-500">
                        Dependency Edges
                      </div>
                      <div className="mt-1 text-2xl font-bold text-slate-900">
                        {activeSnapshot.analysis.edgeCount}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        Max depth: {activeSnapshot.analysis.maxDepth + 1} layers
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                      <div className="text-[11px] font-medium text-slate-500">
                        Critical Path
                      </div>
                      <div className="mt-1 text-2xl font-bold text-indigo-700">
                        {activeSnapshot.analysis.criticalPathLength}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-slate-500">
                        {activeSnapshot.analysis.criticalPath.join(' → ') || 'N/A'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                      <div className="text-[11px] font-medium text-slate-500">
                        Violations
                      </div>
                      <div className="mt-1 flex items-baseline gap-2">
                        <span className="text-2xl font-bold text-rose-700">
                          {activeSnapshot.analysis.errorCount}E
                        </span>
                        <span className="text-lg font-bold text-amber-600">
                          {activeSnapshot.analysis.warningCount}W
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {pendingCount} pending proposal(s)
                      </div>
                    </div>
                  </div>

                  {/* Graph + Inspector */}
                  <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                    <div className="xl:col-span-9">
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
                        <div className="overflow-hidden rounded-xl border border-indigo-200 bg-white shadow-xs">
                          {selectedCourseObj.imageUrl && (
                            <img
                              src={selectedCourseObj.imageUrl}
                              alt={selectedCourseObj.title}
                              className="h-32 w-full object-cover"
                            />
                          )}
                          <div className="p-4">
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-sm font-bold text-indigo-700">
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
                            <h3 className="mt-1 text-sm font-semibold text-slate-900">
                              {selectedCourseObj.title}
                            </h3>
                            <p className="mt-1.5 text-xs text-slate-600">
                              {selectedCourseObj.description ||
                                'No description provided.'}
                            </p>
                            <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                              <div className="rounded bg-slate-50 p-2">
                                <dt className="text-[10px] text-slate-500">
                                  Semester
                                </dt>
                                <dd className="font-mono font-semibold">
                                  S{selectedCourseObj.semester}
                                </dd>
                              </div>
                              <div className="rounded bg-slate-50 p-2">
                                <dt className="text-[10px] text-slate-500">
                                  Credits
                                </dt>
                                <dd className="font-mono font-semibold">
                                  {selectedCourseObj.credits}
                                </dd>
                              </div>
                            </dl>
                            <button
                              type="button"
                              onClick={() => setActiveTab('impact')}
                              className="mt-3 w-full rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                            >
                              Simulate Removing {selectedCourseObj.code}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500 shadow-xs">
                          Click any course node on the graph to highlight its
                          upstream prerequisites (sky) and transitive downstream
                          dependents (amber).
                        </div>
                      )}

                      {/* Active Violations panel */}
                      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                        <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                          <Activity className="h-3.5 w-3.5 text-indigo-600" />
                          Structural Diagnostics (
                          {activeSnapshot.analysis.violations.length})
                        </h3>
                        <div className="mt-3 space-y-2">
                          {activeSnapshot.analysis.violations.length === 0 ? (
                            <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                              <CheckCircle2 className="h-4 w-4 shrink-0" />
                              Zero structural or credit violations.
                            </div>
                          ) : (
                            activeSnapshot.analysis.violations.map((v) => (
                              <div
                                key={v.signature}
                                className={`rounded-lg border px-2.5 py-2 text-[11px] ${
                                  v.severity === 'ERROR'
                                    ? 'border-rose-200 bg-rose-50 text-rose-800'
                                    : 'border-amber-200 bg-amber-50 text-amber-800'
                                }`}
                              >
                                <div className="flex items-center gap-1 font-semibold">
                                  <AlertTriangle className="h-3 w-3 shrink-0" />
                                  {v.type}
                                </div>
                                <p className="mt-0.5 leading-snug">
                                  {v.message}
                                </p>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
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
      </div>

      {/* New Program Modal */}
      {showNewProgram && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreateProgram}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Create Degree Program
              </h2>
              <button
                type="button"
                onClick={() => setShowNewProgram(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="font-medium text-slate-700">Program Code</label>
                <input
                  required
                  placeholder="EE-BS"
                  value={newProgram.code}
                  onChange={(e) =>
                    setNewProgram((p) => ({ ...p, code: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono uppercase"
                />
              </div>
              <div>
                <label className="font-medium text-slate-700">Program Name</label>
                <input
                  required
                  placeholder="B.S. Electrical Engineering"
                  value={newProgram.name}
                  onChange={(e) =>
                    setNewProgram((p) => ({ ...p, name: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-medium text-slate-700">Department</label>
                  <input
                    required
                    placeholder="Electrical Engineering"
                    value={newProgram.department}
                    onChange={(e) =>
                      setNewProgram((p) => ({ ...p, department: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-medium text-slate-700">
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
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
              <div>
                <label className="font-medium text-slate-700">
                  Admin Contact Email (optional)
                </label>
                <input
                  type="email"
                  placeholder="chair@institution.edu"
                  value={newProgram.adminEmail}
                  onChange={(e) =>
                    setNewProgram((p) => ({ ...p, adminEmail: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-medium text-slate-700">Description</label>
                <textarea
                  rows={2}
                  value={newProgram.description}
                  onChange={(e) =>
                    setNewProgram((p) => ({ ...p, description: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewProgram(false)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Create Program
              </button>
            </div>
          </form>
        </div>
      )}

      <ToastStack
        messages={toasts}
        onDismiss={(id) =>
          setToasts((prev) => prev.filter((t) => t.id !== id))
        }
      />
    </div>
  );
}
