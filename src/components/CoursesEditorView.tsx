import { useState, type FormEvent } from 'react';
import {
  Lock,
  Plus,
  Trash2,
  Save,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import type {
  CourseNode,
  DependencyEdge,
  SnapshotDetailDTO,
} from '@shared/types';
import { api, ApiClientError } from '../api/client';

interface CoursesEditorViewProps {
  snapshot: SnapshotDetailDTO;
  onSnapshotUpdated: (snap: SnapshotDetailDTO) => void;
  onCreateDraftFromSnapshot: () => void;
  onReloadSnapshot: () => void;
  onToast: (tone: 'success' | 'error' | 'warning', text: string) => void;
}

export function CoursesEditorView({
  snapshot,
  onSnapshotUpdated,
  onCreateDraftFromSnapshot,
  onReloadSnapshot,
  onToast,
}: CoursesEditorViewProps) {
  const isLocked = snapshot.status !== 'DRAFT';

  const [newCourse, setNewCourse] = useState<CourseNode>({
    code: '',
    title: '',
    credits: 3,
    semester: 1,
    category: 'CORE',
    department: 'Computer Science',
    description: '',
  });
  const [newEdge, setNewEdge] = useState<DependencyEdge>({
    prerequisiteCode: '',
    courseCode: '',
    type: 'PREREQUISITE',
  });
  const [saving, setSaving] = useState(false);
  const [conflictDetected, setConflictDetected] = useState(false);
  const [search, setSearch] = useState('');

  async function saveChanges(
    nextCourses: CourseNode[],
    nextEdges: DependencyEdge[],
    successMsg: string
  ) {
    setSaving(true);
    setConflictDetected(false);
    try {
      const res = await api.updateDraftSnapshot(snapshot.id, {
        expectedRevision: snapshot.revision,
        courses: nextCourses,
        edges: nextEdges,
      });
      onSnapshotUpdated(res.snapshot);
      onToast('success', successMsg);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'CONCURRENT_MODIFICATION') {
        setConflictDetected(true);
      }
      onToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Failed to save changes.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleAddCourse(e: FormEvent) {
    e.preventDefault();
    const code = newCourse.code.trim().toUpperCase();
    if (snapshot.courses.some((c) => c.code === code)) {
      onToast('warning', `Course ${code} already exists in this snapshot.`);
      return;
    }
    const nextCourses = [...snapshot.courses, { ...newCourse, code }];
    await saveChanges(nextCourses, snapshot.edges, `Added course ${code}.`);
    setNewCourse((prev) => ({ ...prev, code: '', title: '', description: '' }));
  }

  async function handleRemoveCourse(code: string) {
    const nextCourses = snapshot.courses.filter((c) => c.code !== code);
    const nextEdges = snapshot.edges.filter(
      (e) => e.prerequisiteCode !== code && e.courseCode !== code
    );
    await saveChanges(
      nextCourses,
      nextEdges,
      `Removed ${code} and its incident edges from draft.`
    );
  }

  async function handleAddEdge(e: FormEvent) {
    e.preventDefault();
    if (!newEdge.prerequisiteCode || !newEdge.courseCode) return;
    const exists = snapshot.edges.some(
      (edge) =>
        edge.prerequisiteCode === newEdge.prerequisiteCode &&
        edge.courseCode === newEdge.courseCode &&
        edge.type === newEdge.type
    );
    if (exists) {
      onToast('warning', 'That dependency edge already exists.');
      return;
    }
    await saveChanges(
      snapshot.courses,
      [...snapshot.edges, { ...newEdge }],
      `Linked ${newEdge.prerequisiteCode} -> ${newEdge.courseCode}.`
    );
    setNewEdge({ prerequisiteCode: '', courseCode: '', type: 'PREREQUISITE' });
  }

  async function handleRemoveEdge(edge: DependencyEdge) {
    const nextEdges = snapshot.edges.filter(
      (e) =>
        !(
          e.prerequisiteCode === edge.prerequisiteCode &&
          e.courseCode === edge.courseCode &&
          e.type === edge.type
        )
    );
    await saveChanges(
      snapshot.courses,
      nextEdges,
      `Removed link ${edge.prerequisiteCode} -> ${edge.courseCode}.`
    );
  }

  const filteredCourses = snapshot.courses
    .filter((c) => {
      const q = search.trim().toLowerCase();
      return (
        !q ||
        c.code.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.department.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => a.semester - b.semester || a.code.localeCompare(b.code));

  return (
    <div className="space-y-5">
      {isLocked && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-emerald-700" />
            <span>
              <strong>Immutable Snapshot:</strong> v{snapshot.versionNumber} is{' '}
              {snapshot.status} and protected at both API and database layers.
              Clone it to a new working draft to edit.
            </span>
          </div>
          <button
            type="button"
            onClick={onCreateDraftFromSnapshot}
            className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800"
          >
            Create Working Draft
          </button>
        </div>
      )}

      {conflictDetected && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <span>
              <strong>Concurrent modification detected:</strong> someone else
              updated this draft snapshot. Reload to fetch the latest revision.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setConflictDetected(false);
              onReloadSnapshot();
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reload Draft
          </button>
        </div>
      )}

      {!isLocked && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Add Course Form */}
          <form
            onSubmit={handleAddCourse}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <Plus className="h-4 w-4 text-indigo-600" />
                Add Course to Draft v{snapshot.versionNumber}
              </h3>
              <span className="font-mono text-[10px] text-slate-400">
                rev {snapshot.revision}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600">
                  Course Code
                </span>
                <input
                  required
                  placeholder="e.g. CS415"
                  value={newCourse.code}
                  onChange={(e) =>
                    setNewCourse((p) => ({ ...p, code: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono uppercase"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600">
                  Course Title
                </span>
                <input
                  required
                  placeholder="e.g. Systems Security"
                  value={newCourse.title}
                  onChange={(e) =>
                    setNewCourse((p) => ({ ...p, title: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600">
                  Credits
                </span>
                <input
                  required
                  type="number"
                  min={0}
                  max={20}
                  value={newCourse.credits}
                  onChange={(e) =>
                    setNewCourse((p) => ({ ...p, credits: Number(e.target.value) }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600">
                  Semester
                </span>
                <input
                  required
                  type="number"
                  min={1}
                  max={12}
                  value={newCourse.semester}
                  onChange={(e) =>
                    setNewCourse((p) => ({ ...p, semester: Number(e.target.value) }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600">
                  Category
                </span>
                <select
                  value={newCourse.category}
                  onChange={(e) =>
                    setNewCourse((p) => ({
                      ...p,
                      category: e.target.value as CourseNode['category'],
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                >
                  <option value="CORE">CORE</option>
                  <option value="FOUNDATION">FOUNDATION</option>
                  <option value="ELECTIVE">ELECTIVE</option>
                  <option value="CAPSTONE">CAPSTONE</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600">
                  Department
                </span>
                <input
                  required
                  placeholder="Computer Science"
                  value={newCourse.department}
                  onChange={(e) =>
                    setNewCourse((p) => ({ ...p, department: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving…' : 'Add Course'}
            </button>
          </form>

          {/* Add Dependency Edge Form */}
          <form
            onSubmit={handleAddEdge}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Plus className="h-4 w-4 text-sky-600" />
              Add Dependency Edge
            </h3>
            <p className="mt-1 text-[11px] text-slate-500">
              Adding an edge that creates a cycle or violates semester order is
              immediately flagged by the graph engine.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-3">
              <select
                required
                value={newEdge.prerequisiteCode}
                onChange={(e) =>
                  setNewEdge((p) => ({ ...p, prerequisiteCode: e.target.value }))
                }
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono"
              >
                <option value="">Prerequisite…</option>
                {snapshot.courses.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} (S{c.semester})
                  </option>
                ))}
              </select>
              <select
                required
                value={newEdge.courseCode}
                onChange={(e) =>
                  setNewEdge((p) => ({ ...p, courseCode: e.target.value }))
                }
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono"
              >
                <option value="">Dependent…</option>
                {snapshot.courses.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} (S{c.semester})
                  </option>
                ))}
              </select>
              <select
                value={newEdge.type}
                onChange={(e) =>
                  setNewEdge((p) => ({
                    ...p,
                    type: e.target.value as DependencyEdge['type'],
                  }))
                }
                className="rounded-lg border border-slate-300 px-2.5 py-1.5"
              >
                <option value="PREREQUISITE">PREREQUISITE</option>
                <option value="COREQUISITE">COREQUISITE</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={saving || snapshot.courses.length === 0}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving…' : 'Link Courses'}
            </button>
          </form>
        </div>
      )}

      {/* Courses Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Courses ({snapshot.courses.length})
          </h3>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search courses…"
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-indigo-500 focus:bg-white"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2">Code</th>
                <th className="px-4 py-2">Title</th>
                <th className="px-4 py-2">Semester</th>
                <th className="px-4 py-2">Credits</th>
                <th className="px-4 py-2">Category</th>
                <th className="px-4 py-2">Department</th>
                {!isLocked && <th className="px-4 py-2 text-right">Remove</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCourses.map((c) => (
                <tr key={c.code} className="hover:bg-slate-50/60">
                  <td className="px-4 py-2 font-mono font-semibold text-slate-900">
                    {c.code}
                  </td>
                  <td className="px-4 py-2 text-slate-800">{c.title}</td>
                  <td className="px-4 py-2 font-mono text-slate-600">
                    S{c.semester}
                  </td>
                  <td className="px-4 py-2 font-mono text-slate-600">
                    {c.credits}
                  </td>
                  <td className="px-4 py-2">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                      {c.category}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-slate-600">{c.department}</td>
                  {!isLocked && (
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleRemoveCourse(c.code)}
                        className="rounded p-1 text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                        title={`Remove ${c.code}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {filteredCourses.length === 0 && (
                <tr>
                  <td
                    colSpan={isLocked ? 6 : 7}
                    className="px-4 py-8 text-center text-slate-400"
                  >
                    No courses match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edges Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Dependency Edges ({snapshot.edges.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2">Prerequisite</th>
                <th className="px-4 py-2">Dependent Course</th>
                <th className="px-4 py-2">Type</th>
                {!isLocked && <th className="px-4 py-2 text-right">Remove</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {snapshot.edges.map((edge, idx) => (
                <tr key={`${edge.prerequisiteCode}-${edge.courseCode}-${idx}`}>
                  <td className="px-4 py-2 font-mono font-semibold text-slate-900">
                    {edge.prerequisiteCode}
                  </td>
                  <td className="px-4 py-2 font-mono font-semibold text-indigo-700">
                    {edge.courseCode}
                  </td>
                  <td className="px-4 py-2">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {edge.type}
                    </span>
                  </td>
                  {!isLocked && (
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleRemoveEdge(edge)}
                        className="rounded p-1 text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                        title="Remove dependency edge"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {snapshot.edges.length === 0 && (
                <tr>
                  <td
                    colSpan={isLocked ? 3 : 4}
                    className="px-4 py-8 text-center text-slate-400"
                  >
                    No dependency edges defined yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
