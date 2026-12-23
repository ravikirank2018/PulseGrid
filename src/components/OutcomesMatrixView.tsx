import { useEffect, useMemo, useState } from 'react';
import { Award } from 'lucide-react';
import type { CourseNode } from '@shared/types';
import { hubApi, type OutcomeMappingDTO } from '../api/hubClient';

const PROGRAM_OUTCOMES = [
  { code: 'PO1', label: 'Engineering Knowledge' },
  { code: 'PO2', label: 'Problem Analysis' },
  { code: 'PO3', label: 'Design & Solutions' },
  { code: 'PO4', label: 'Investigation' },
  { code: 'PO5', label: 'Modern Tool Usage' },
  { code: 'PO6', label: 'Society & Ethics' },
  { code: 'PO9', label: 'Teamwork' },
  { code: 'PO10', label: 'Communication' },
  { code: 'PO11', label: 'Project Mgmt' },
  { code: 'PO12', label: 'Lifelong Learning' },
];

interface OutcomesMatrixViewProps {
  programId: string;
  courses: CourseNode[];
  onToast: (tone: 'success' | 'error' | 'warning', text: string) => void;
}

export function OutcomesMatrixView({
  programId,
  courses,
  onToast,
}: OutcomesMatrixViewProps) {
  const [mappings, setMappings] = useState<OutcomeMappingDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const res = await hubApi.listOutcomes(programId);
        setMappings(res.mappings);
      } catch (err) {
        onToast('error', err instanceof Error ? err.message : 'Failed to load outcomes.');
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [programId]);

  const mapByCourse = useMemo(
    () => new Map(mappings.map((m) => [m.courseCode, m])),
    [mappings]
  );

  async function toggleOutcome(courseCode: string, po: string) {
    const existing = mapByCourse.get(courseCode);
    const prev = existing?.outcomes ?? [];
    const next = prev.includes(po) ? prev.filter((x) => x !== po) : [...prev, po];
    try {
      const res = await hubApi.saveOutcome({
        programId,
        courseCode,
        outcomes: next,
        skills: existing?.skills ?? [],
      });
      setMappings((old) => {
        const rest = old.filter((m) => m.courseCode !== courseCode);
        return [...rest, res.mapping];
      });
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Update failed.');
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-extrabold uppercase tracking-tight text-slate-950">
          NBA / ABET Outcome Mapping Matrix
        </h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Click any cell to toggle Program Outcome (PO) coverage per course. Weak outcomes light up automatically.
        </p>
      </div>

      {/* PO coverage bar summary */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 lg:grid-cols-10">
        {PROGRAM_OUTCOMES.map((po) => {
          const count = mappings.filter((m) => m.outcomes.includes(po.code)).length;
          const weak = count === 0;
          return (
            <div
              key={po.code}
              className={`rounded-2xl p-3 text-center ${
                weak ? 'bg-[#fce2e6] text-rose-900' : 'bg-[#def2e6] text-emerald-950'
              }`}
            >
              <div className="font-mono text-xs font-extrabold">{po.code}</div>
              <div className="mt-0.5 text-lg font-extrabold">{count}</div>
              <div className="truncate text-[9px] opacity-75">{po.label}</div>
            </div>
          );
        })}
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-500">Loading matrix…</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="py-2.5 pr-4 font-bold uppercase text-slate-600">Course</th>
                  {PROGRAM_OUTCOMES.map((po) => (
                    <th
                      key={po.code}
                      title={po.label}
                      className="px-1.5 py-2.5 text-center font-mono text-[11px] font-bold text-slate-700"
                    >
                      {po.code}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {courses.map((c) => {
                  const row = mapByCourse.get(c.code);
                  return (
                    <tr key={c.code} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-4">
                        <div className="flex items-center gap-2">
                          <Award className="h-3.5 w-3.5 text-indigo-400" />
                          <span className="font-mono font-bold text-slate-900">{c.code}</span>
                          <span className="hidden truncate text-slate-600 sm:inline">{c.title}</span>
                        </div>
                      </td>
                      {PROGRAM_OUTCOMES.map((po) => {
                        const active = row?.outcomes.includes(po.code) ?? false;
                        return (
                          <td key={po.code} className="px-1 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => void toggleOutcome(c.code, po.code)}
                              className={`h-7 w-7 rounded-lg font-bold transition ${
                                active
                                  ? 'bg-slate-900 text-white'
                                  : 'bg-slate-100 text-slate-300 hover:bg-slate-200'
                              }`}
                              title={`${c.code} → ${po.code} (${po.label})`}
                            >
                              {active ? '✓' : '·'}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
