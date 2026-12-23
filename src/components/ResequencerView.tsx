import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  GitPullRequest,
  RotateCcw,
  GripVertical,
} from 'lucide-react';
import type { CourseNode, SnapshotDetailDTO } from '@shared/types';
import { analyzeCurriculum, diffCurricula } from '@shared/graph';
import { api, ApiClientError } from '../api/client';

interface ResequencerViewProps {
  snapshot: SnapshotDetailDTO;
  onProposalCreated: () => void;
  onToast: (tone: 'success' | 'error' | 'warning', text: string) => void;
}

export function ResequencerView({
  snapshot,
  onProposalCreated,
  onToast,
}: ResequencerViewProps) {
  const [courses, setCourses] = useState<CourseNode[]>(() =>
    snapshot.courses.map((c) => ({ ...c }))
  );
  const [draggingCode, setDraggingCode] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const maxSem = useMemo(
    () => Math.max(4, ...courses.map((c) => c.semester)),
    [courses]
  );
  const semesters = useMemo(
    () => Array.from({ length: maxSem + 1 }, (_, i) => i + 1),
    [maxSem]
  );

  const baselineAnalysis = useMemo(
    () =>
      analyzeCurriculum({
        courses: snapshot.courses,
        edges: snapshot.edges,
        maxCreditsPerSemester: snapshot.maxCreditsPerSemester,
      }),
    [snapshot]
  );

  const liveAnalysis = useMemo(
    () =>
      analyzeCurriculum({
        courses,
        edges: snapshot.edges,
        maxCreditsPerSemester: snapshot.maxCreditsPerSemester,
      }),
    [courses, snapshot.edges, snapshot.maxCreditsPerSemester]
  );

  const diff = useMemo(
    () =>
      diffCurricula(
        { courses: snapshot.courses, edges: snapshot.edges, maxCreditsPerSemester: snapshot.maxCreditsPerSemester },
        { courses, edges: snapshot.edges, maxCreditsPerSemester: snapshot.maxCreditsPerSemester }
      ),
    [courses, snapshot]
  );

  const movedCourses = diff.modifiedCourses.filter((m) =>
    m.changedFields.includes('semester')
  );

  function moveCourseToSemester(code: string, targetSem: number) {
    setCourses((prev) =>
      prev.map((c) => (c.code === code ? { ...c, semester: targetSem } : c))
    );
  }

  async function submitAsProposal() {
    if (movedCourses.length === 0) return;
    setSubmitting(true);
    try {
      await api.createProposal({
        baseSnapshotId: snapshot.id,
        title: `Re-sequence ${movedCourses.map((m) => m.code).join(', ')}`,
        rationale: `What-If Re-Sequencer move: ${movedCourses
          .map((m) => `${m.code} S${m.before.semester} -> S${m.after.semester}`)
          .join(', ')}. Introduced issues: ${diff.violationDelta.introduced.length}.`,
        operations: movedCourses.map((m) => ({
          kind: 'UPDATE_COURSE' as const,
          code: m.code,
          patch: { semester: m.after.semester },
        })),
        submitForReview: true,
      });
      onToast('success', 'Re-sequencing proposal submitted for review!');
      onProposalCreated();
    } catch (err) {
      onToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Proposal failed.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold uppercase tracking-tight text-slate-950">
            What-If Semester Re-Sequencer
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Drag and drop any course between semesters to test prerequisite impact, credit balance, and critical path in real time.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCourses(snapshot.courses.map((c) => ({ ...c })))}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            disabled={movedCourses.length === 0 || submitting}
            onClick={() => void submitAsProposal()}
            className="inline-flex items-center gap-1.5 rounded-full bg-blue-500 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-40"
          >
            <GitPullRequest className="h-3.5 w-3.5" />
            Submit {movedCourses.length > 0 ? `(${movedCourses.length})` : ''} as Proposal
          </button>
        </div>
      </div>

      {/* Live Feedback Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-3xl bg-[#f1f4f6] px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Moved Courses</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-950">
            {movedCourses.length}
          </div>
          <div className="text-[11px] text-slate-500">
            {movedCourses.map((m) => `${m.code} → S${m.after.semester}`).join(', ') || 'Drag a card to test'}
          </div>
        </div>
        <div className="rounded-3xl bg-[#f1f4f6] px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Critical Path</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-950">
            {baselineAnalysis.criticalPathLength} → {liveAnalysis.criticalPathLength}
          </div>
          <div className="text-[11px] text-slate-500">Longest prerequisite chain</div>
        </div>
        <div
          className={`rounded-3xl px-5 py-4 ${
            diff.violationDelta.introduced.length > 0
              ? 'bg-[#fce2e6] text-rose-950'
              : 'bg-[#def2e6] text-emerald-950'
          }`}
        >
          <div className="text-xs font-medium opacity-80">New Issues Introduced</div>
          <div className="mt-1 flex items-center gap-2 text-2xl font-extrabold">
            {diff.violationDelta.introduced.length > 0 ? (
              <AlertTriangle className="h-5 w-5" />
            ) : (
              <CheckCircle2 className="h-5 w-5" />
            )}
            {diff.violationDelta.introduced.length}
          </div>
          <div className="text-[11px] opacity-80">
            Pre-existing: {diff.violationDelta.preExisting.length} (not blamed)
          </div>
        </div>
      </div>

      {diff.violationDelta.introduced.length > 0 && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
          <div className="font-bold">Issues caused by your move:</div>
          <ul className="mt-1 list-disc pl-4 space-y-0.5">
            {diff.violationDelta.introduced.map((v) => (
              <li key={v.signature}>{v.message}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Semester Columns */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {semesters.map((sem) => {
          const semCourses = courses
            .filter((c) => c.semester === sem)
            .sort((a, b) => a.code.localeCompare(b.code));
          const semCredits = semCourses.reduce((s, c) => s + c.credits, 0);
          const overloaded = semCredits > snapshot.maxCreditsPerSemester;

          return (
            <div
              key={sem}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggingCode) {
                  moveCourseToSemester(draggingCode, sem);
                  setDraggingCode(null);
                }
              }}
              className={`min-h-[220px] rounded-3xl border-2 border-dashed p-3.5 transition ${
                draggingCode
                  ? 'border-blue-300 bg-blue-50/40'
                  : 'border-slate-200 bg-[#f6f8fa]'
              }`}
            >
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase text-slate-800">
                  Semester {sem}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                    overloaded
                      ? 'bg-amber-200 text-amber-900'
                      : 'bg-white text-slate-600'
                  }`}
                >
                  {semCredits} cr
                </span>
              </div>

              <div className="space-y-2">
                {semCourses.map((c) => {
                  const wasMoved = movedCourses.some((m) => m.code === c.code);
                  return (
                    <div
                      key={c.code}
                      draggable
                      onDragStart={() => setDraggingCode(c.code)}
                      onDragEnd={() => setDraggingCode(null)}
                      className={`cursor-grab rounded-2xl border bg-white p-3 shadow-xs transition active:cursor-grabbing ${
                        wasMoved
                          ? 'border-blue-400 ring-1 ring-blue-300'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start gap-1.5">
                        <GripVertical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-300" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-xs font-bold text-slate-900">
                              {c.code}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {c.credits} cr
                            </span>
                          </div>
                          <div className="mt-0.5 line-clamp-1 text-[11px] text-slate-600">
                            {c.title}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {semCourses.length === 0 && (
                  <div className="py-10 text-center text-[11px] text-slate-400">
                    Drop course here
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
