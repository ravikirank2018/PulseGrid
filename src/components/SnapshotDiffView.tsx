import { useEffect, useState } from 'react';
import {
  GitCompare,
  Lock,
  ShieldCheck,
  Plus,
  Minus,
  AlertTriangle,
} from 'lucide-react';
import type { CurriculumDiff, SnapshotSummaryDTO } from '@shared/types';
import { api, ApiClientError } from '../api/client';

interface SnapshotDiffViewProps {
  snapshots: SnapshotSummaryDTO[];
  onCreateDraft: () => void;
  onSelectSnapshot: (id: string) => void;
  onVerifySnapshot: (id: string) => void;
  onToast: (tone: 'success' | 'error' | 'warning', text: string) => void;
}

export function SnapshotDiffView({
  snapshots,
  onCreateDraft,
  onSelectSnapshot,
  onVerifySnapshot,
  onToast,
}: SnapshotDiffViewProps) {
  const [baseId, setBaseId] = useState(
    snapshots[snapshots.length - 1]?.id ?? ''
  );
  const [targetId, setTargetId] = useState(snapshots[0]?.id ?? '');
  const [diff, setDiff] = useState<CurriculumDiff | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (snapshots.length >= 2) {
      setBaseId(snapshots[snapshots.length - 1].id);
      setTargetId(snapshots[0].id);
    } else if (snapshots.length === 1) {
      setBaseId(snapshots[0].id);
      setTargetId(snapshots[0].id);
    }
  }, [snapshots]);

  async function runCompare() {
    if (!baseId || !targetId) return;
    setLoading(true);
    try {
      const res = await api.diffSnapshots(baseId, targetId);
      setDiff(res.diff);
    } catch (err) {
      onToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Diff comparison failed.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Snapshot table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Curriculum Snapshots ({snapshots.length})
            </h3>
            <p className="text-xs text-slate-500">
              APPROVED snapshots are immutable and sealed with a SHA-256 hash.
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateDraft}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            New Draft Edition
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2.5">Version</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Courses / Edges</th>
                <th className="px-4 py-2.5">Health</th>
                <th className="px-4 py-2.5">SHA-256 Hash</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {snapshots.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5">
                    <div className="font-semibold text-slate-900">
                      v{s.versionNumber} · {s.label}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">
                      rev {s.revision} · by {s.createdBy.name}
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        s.status === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : s.status === 'ARCHIVED'
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {s.status === 'APPROVED' && <Lock className="h-2.5 w-2.5" />}
                      {s.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-700">
                    {s.courseCount} / {s.edgeCount} ({s.totalCredits} cr)
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="font-semibold text-slate-900">
                      {s.integrityScore}%
                    </span>
                    <span className="ml-2 text-[11px] text-slate-500">
                      {s.errorCount}E · {s.warningCount}W
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                    {s.contentHash.slice(0, 14)}…
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => onVerifySnapshot(s.id)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <ShieldCheck className="h-3 w-3 text-emerald-600" />
                        Verify
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectSnapshot(s.id)}
                        className="rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        Open
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Diff Comparator */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <GitCompare className="h-4 w-4 text-indigo-600" />
          Compare Two Snapshots
        </h3>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-5">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-medium text-slate-500">
              Baseline Snapshot
            </label>
            <select
              value={baseId}
              onChange={(e) => setBaseId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              {snapshots.map((s) => (
                <option key={s.id} value={s.id}>
                  v{s.versionNumber} — {s.label} ({s.status})
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] font-medium text-slate-500">
              Target / Proposed Snapshot
            </label>
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              {snapshots.map((s) => (
                <option key={s.id} value={s.id}>
                  v{s.versionNumber} — {s.label} ({s.status})
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={runCompare}
              disabled={loading || !baseId || !targetId}
              className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading ? 'Comparing…' : 'Compare'}
            </button>
          </div>
        </div>

        {diff && (
          <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 p-3.5 text-xs">
              <div className="font-semibold text-slate-900">Structural Changes</div>
              <div className="mt-2 space-y-1.5">
                {diff.addedCourses.map((c) => (
                  <div
                    key={`add-${c.code}`}
                    className="flex items-center gap-1.5 rounded bg-emerald-50 px-2 py-1 font-mono text-[11px] text-emerald-800"
                  >
                    <Plus className="h-3 w-3" /> {c.code} — {c.title}
                  </div>
                ))}
                {diff.removedCourses.map((c) => (
                  <div
                    key={`rem-${c.code}`}
                    className="flex items-center gap-1.5 rounded bg-rose-50 px-2 py-1 font-mono text-[11px] text-rose-800"
                  >
                    <Minus className="h-3 w-3" /> {c.code} — {c.title}
                  </div>
                ))}
                {diff.modifiedCourses.map((m) => (
                  <div
                    key={`mod-${m.code}`}
                    className="rounded bg-amber-50 px-2 py-1 font-mono text-[11px] text-amber-800"
                  >
                    ~ {m.code} (changed: {m.changedFields.join(', ')})
                  </div>
                ))}
                {diff.addedEdges.map((e, i) => (
                  <div
                    key={`ae-${i}`}
                    className="rounded bg-sky-50 px-2 py-1 font-mono text-[11px] text-sky-800"
                  >
                    + EDGE {e.prerequisiteCode} -&gt; {e.courseCode}
                  </div>
                ))}
                {diff.removedEdges.map((e, i) => (
                  <div
                    key={`re-${i}`}
                    className="rounded bg-rose-50/70 px-2 py-1 font-mono text-[11px] text-rose-700"
                  >
                    - EDGE {e.prerequisiteCode} -&gt; {e.courseCode}
                  </div>
                ))}
                {diff.addedCourses.length === 0 &&
                  diff.removedCourses.length === 0 &&
                  diff.modifiedCourses.length === 0 &&
                  diff.addedEdges.length === 0 &&
                  diff.removedEdges.length === 0 && (
                    <div className="text-slate-400">
                      Identical structure — zero structural differences.
                    </div>
                  )}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5 text-xs">
              <div className="font-semibold text-slate-900">
                Violation Delta Attribution
              </div>
              <div className="mt-2 space-y-2">
                <div className="font-medium text-rose-700">
                  Introduced ({diff.violationDelta.introduced.length})
                </div>
                {diff.violationDelta.introduced.map((v) => (
                  <div
                    key={v.signature}
                    className="flex items-start gap-1.5 rounded bg-rose-50 px-2 py-1.5 text-[11px] text-rose-800"
                  >
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>{v.message}</span>
                  </div>
                ))}
                <div className="pt-1 font-medium text-slate-600">
                  Pre-Existing ({diff.violationDelta.preExisting.length})
                </div>
                {diff.violationDelta.preExisting.map((v) => (
                  <div
                    key={v.signature}
                    className="rounded bg-slate-100 px-2 py-1.5 text-[11px] text-slate-700"
                  >
                    {v.message}
                  </div>
                ))}
                <div className="pt-1 font-medium text-emerald-700">
                  Resolved ({diff.violationDelta.resolved.length})
                </div>
                {diff.violationDelta.resolved.map((v) => (
                  <div
                    key={v.signature}
                    className="rounded bg-emerald-50 px-2 py-1.5 text-[11px] text-emerald-800"
                  >
                    {v.message}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
