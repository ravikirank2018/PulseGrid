import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitPullRequest,
  Play,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  CourseNode,
  DependencyEdge,
  GraphAnalysisReport,
  GraphViolation,
  RemovalImpactReport,
} from '@shared/types';
import { api, ApiClientError } from '../api/client';
import { DependencyGraph } from './DependencyGraph';

interface ImpactSimulatorProps {
  snapshotId: string;
  courses: CourseNode[];
  edges: DependencyEdge[];
  analysis: GraphAnalysisReport;
  onProposalCreated: () => void;
  onToast: (tone: 'success' | 'error' | 'warning', text: string) => void;
}

function ViolationPill({ v }: { v: GraphViolation }) {
  const cls =
    v.severity === 'ERROR'
      ? 'bg-rose-100 text-rose-800 border-rose-200'
      : 'bg-amber-100 text-amber-800 border-amber-200';
  return (
    <div className={`rounded-lg border px-3 py-2 text-xs ${cls}`}>
      <div className="flex items-center justify-between gap-2 font-semibold">
        <span>{v.type}</span>
        <span className="font-mono text-[10px] opacity-80">{v.severity}</span>
      </div>
      <p className="mt-1 opacity-90">{v.message}</p>
      <div className="mt-1 font-mono text-[10px] opacity-70">
        sig: {v.signature}
      </div>
    </div>
  );
}

export function ImpactSimulator({
  snapshotId,
  courses,
  edges,
  analysis,
  onProposalCreated,
  onToast,
}: ImpactSimulatorProps) {
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [cascadeDeleteEdges, setCascadeDeleteEdges] = useState(false);
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<RemovalImpactReport | null>(null);
  const [creatingProposal, setCreatingProposal] = useState(false);
  const [search, setSearch] = useState('');

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...courses]
      .sort((a, b) => a.semester - b.semester || a.code.localeCompare(b.code))
      .filter(
        (c) =>
          !q ||
          c.code.toLowerCase().includes(q) ||
          c.title.toLowerCase().includes(q)
      );
  }, [courses, search]);

  function toggleCourse(code: string) {
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  }

  async function runSimulation() {
    if (selectedCodes.length === 0) {
      onToast('warning', 'Select at least one course to simulate removal.');
      return;
    }
    setRunning(true);
    try {
      const res = await api.simulateRemoval(
        snapshotId,
        selectedCodes,
        cascadeDeleteEdges
      );
      setReport(res.report);
    } catch (err) {
      onToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Simulation failed.'
      );
    } finally {
      setRunning(false);
    }
  }

  async function submitAsProposal() {
    if (!report || report.removedCourses.length === 0) return;
    setCreatingProposal(true);
    try {
      const ops = report.removedCourses.map((code) => ({
        kind: 'REMOVE_COURSE' as const,
        code,
      }));
      await api.createProposal({
        baseSnapshotId: snapshotId,
        title: `Remove ${report.removedCourses.join(', ')}`,
        rationale: `Submitted from Impact Simulator. Affects ${report.allAffectedCourses.length} downstream course(s) and introduces ${report.violationDelta.introduced.length} violation(s).`,
        operations: ops,
        submitForReview: true,
      });
      onToast(
        'success',
        `Change proposal created for removing ${report.removedCourses.join(', ')}.`
      );
      onProposalCreated();
    } catch (err) {
      onToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Failed to create proposal.'
      );
    } finally {
      setCreatingProposal(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Selector Column */}
      <div className="space-y-4 xl:col-span-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Select courses to remove
            </h3>
            {selectedCodes.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCodes([]);
                  setReport(null);
                }}
                className="text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                Clear ({selectedCodes.length})
              </button>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Runs server-side transitive BFS dependency analysis and strictly
            separates pre-existing violations from newly introduced ones.
          </p>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by course code or title…"
            className="mt-3 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-indigo-500 focus:bg-white"
          />

          <div className="mt-3 max-h-72 space-y-1.5 overflow-y-auto pr-1">
            {filteredCourses.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                No matching courses.
              </div>
            ) : (
              filteredCourses.map((c) => {
                const active = selectedCodes.includes(c.code);
                return (
                  <label
                    key={c.code}
                    className={`flex cursor-pointer items-center justify-between rounded-lg border px-2.5 py-2 text-xs transition ${
                      active
                        ? 'border-rose-300 bg-rose-50 text-rose-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 overflow-hidden">
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => toggleCourse(c.code)}
                        className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                      />
                      <div className="truncate">
                        <span className="font-mono font-semibold">{c.code}</span>
                        <span className="ml-1.5 text-slate-500">{c.title}</span>
                      </div>
                    </div>
                    <span className="ml-2 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                      S{c.semester}
                    </span>
                  </label>
                );
              })
            )}
          </div>

          <label className="mt-4 flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={cascadeDeleteEdges}
              onChange={(e) => setCascadeDeleteEdges(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-indigo-600"
            />
            <span>
              <strong className="text-slate-800">Cascade delete broken edges</strong>
              <br />
              Leave unchecked to expose dangling prerequisite errors honestly on
              surviving downstream courses.
            </span>
          </label>

          <button
            type="button"
            onClick={runSimulation}
            disabled={running || selectedCodes.length === 0}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? 'Analyzing downstream graph…' : 'Simulate Removal Impact'}
          </button>
        </div>
      </div>

      {/* Results Column */}
      <div className="space-y-4 xl:col-span-8">
        {!report ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-20 text-center">
            <Trash2 className="h-10 w-10 text-slate-300" />
            <h3 className="mt-3 text-sm font-semibold text-slate-800">
              No simulation executed yet
            </h3>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Choose one or more courses (for example <code className="font-mono">CS201</code>)
              and click <strong>Simulate Removal Impact</strong> to inspect all
              direct and transitive downstream dependencies plus delta violation
              attribution.
            </p>
          </div>
        ) : (
          <>
            {/* KPI strip */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5">
                <div className="text-[11px] font-medium text-rose-700">
                  Removed
                </div>
                <div className="mt-1 text-2xl font-bold text-rose-900">
                  {report.removedCourses.length}
                </div>
                <div className="text-[11px] text-rose-700/80">
                  {report.removedCredits} credits
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                <div className="text-[11px] font-medium text-amber-700">
                  Affected Downstream
                </div>
                <div className="mt-1 text-2xl font-bold text-amber-900">
                  {report.allAffectedCourses.length}
                </div>
                <div className="text-[11px] text-amber-700/80">
                  {report.directDependents.length} direct · {report.affectedCredits} cr
                </div>
              </div>
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3.5">
                <div className="text-[11px] font-medium text-indigo-700">
                  New Violations
                </div>
                <div className="mt-1 text-2xl font-bold text-indigo-900">
                  {report.violationDelta.introduced.length}
                </div>
                <div className="text-[11px] text-indigo-700/80">
                  Attributed to change
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="text-[11px] font-medium text-slate-500">
                  Pre-Existing
                </div>
                <div className="mt-1 text-2xl font-bold text-slate-900">
                  {report.violationDelta.preExisting.length}
                </div>
                <div className="text-[11px] text-slate-500">
                  Not caused by removal
                </div>
              </div>
            </div>

            {/* Action bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="text-xs text-slate-600">
                Affected semesters:{' '}
                <strong className="font-mono text-slate-900">
                  {report.affectedSemesters.length > 0
                    ? report.affectedSemesters.map((s) => `S${s}`).join(', ')
                    : 'None'}
                </strong>
                {report.affectedCapstones.length > 0 && (
                  <span className="ml-3 rounded bg-purple-100 px-2 py-0.5 font-semibold text-purple-800">
                    Capstone impacted: {report.affectedCapstones.join(', ')}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={submitAsProposal}
                disabled={creatingProposal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                <GitPullRequest className="h-3.5 w-3.5" />
                {creatingProposal
                  ? 'Creating proposal…'
                  : 'Create Change Proposal'}
              </button>
            </div>

            {/* Graph Highlight */}
            <DependencyGraph
              courses={courses}
              edges={edges}
              analysis={analysis}
              selectedCourse={null}
              onSelectCourse={() => undefined}
              highlightedRemoved={report.removedCourses}
              highlightedAffected={report.allAffectedCourses}
            />

            {/* Transitive dependents table */}
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h4 className="text-sm font-semibold text-slate-900">
                All Genuinely Affected Downstream Courses (
                {report.transitiveDependents.length})
              </h4>
              {report.transitiveDependents.length === 0 ? (
                <div className="mt-3 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" />
                  No downstream courses depend on {report.removedCourses.join(', ')}.
                </div>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
                        <th className="py-2 pr-3">Course</th>
                        <th className="py-2 pr-3">Sem</th>
                        <th className="py-2 pr-3">Cr</th>
                        <th className="py-2 pr-3">Relation</th>
                        <th className="py-2">Dependency Chain</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.transitiveDependents.map((dep) => (
                        <tr key={dep.code}>
                          <td className="py-2 pr-3">
                            <span className="font-mono font-semibold text-slate-900">
                              {dep.code}
                            </span>
                            <span className="ml-2 text-slate-600">{dep.title}</span>
                          </td>
                          <td className="py-2 pr-3 font-mono text-slate-700">
                            S{dep.semester}
                          </td>
                          <td className="py-2 pr-3 font-mono text-slate-700">
                            {dep.credits}
                          </td>
                          <td className="py-2 pr-3">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                dep.isDirect
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {dep.isDirect ? 'DIRECT (d=1)' : `TRANSITIVE (d=${dep.depth})`}
                            </span>
                          </td>
                          <td className="py-2 font-mono text-[11px] text-slate-600">
                            <div className="flex flex-wrap items-center gap-1">
                              {dep.viaPath.map((node, i) => (
                                <span
                                  key={`${dep.code}-${i}`}
                                  className="inline-flex items-center gap-1"
                                >
                                  {i > 0 && (
                                    <ArrowRight className="h-3 w-3 text-slate-400" />
                                  )}
                                  <span
                                    className={
                                      report.removedCourses.includes(node)
                                        ? 'font-semibold text-rose-700'
                                        : ''
                                    }
                                  >
                                    {node}
                                  </span>
                                </span>
                              ))}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Violation Delta Separation */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-xl border border-rose-200 bg-white p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-rose-800">
                  <ShieldAlert className="h-4 w-4" />
                  Introduced ({report.violationDelta.introduced.length})
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  New issues strictly caused by this removal.
                </p>
                <div className="mt-3 space-y-2">
                  {report.violationDelta.introduced.length === 0 ? (
                    <div className="text-xs text-slate-400">None introduced.</div>
                  ) : (
                    report.violationDelta.introduced.map((v) => (
                      <ViolationPill key={v.signature} v={v} />
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  Pre-Existing ({report.violationDelta.preExisting.length})
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Already present before removal — NOT attributed to this change.
                </p>
                <div className="mt-3 space-y-2">
                  {report.violationDelta.preExisting.length === 0 ? (
                    <div className="text-xs text-slate-400">None pre-existing.</div>
                  ) : (
                    report.violationDelta.preExisting.map((v) => (
                      <ViolationPill key={v.signature} v={v} />
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-white p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                  <Sparkles className="h-4 w-4" />
                  Resolved ({report.violationDelta.resolved.length})
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Issues that would be eliminated by this removal.
                </p>
                <div className="mt-3 space-y-2">
                  {report.violationDelta.resolved.length === 0 ? (
                    <div className="text-xs text-slate-400">None resolved.</div>
                  ) : (
                    report.violationDelta.resolved.map((v) => (
                      <ViolationPill key={v.signature} v={v} />
                    ))
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
