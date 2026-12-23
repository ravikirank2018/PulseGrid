import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  GraduationCap,
  Sparkles,
} from 'lucide-react';
import type { CourseNode, SnapshotDetailDTO } from '@shared/types';
import { computeGraduationPlan } from '@shared/graph';

interface StudentRoadmapViewProps {
  programId: string;
  programCode: string;
  programName: string;
  snapshot: SnapshotDetailDTO;
  onToast: (tone: 'success' | 'error' | 'warning', text: string) => void;
}

export function StudentRoadmapView({
  programCode,
  programName,
  snapshot,
  onToast,
}: StudentRoadmapViewProps) {
  const [passedCodes, setPassedCodes] = useState<string[]>([]);
  const [maxCreditsPerTerm, setMaxCreditsPerTerm] = useState(16);

  const shareUrl = `${window.location.origin}/?roadmap=${encodeURIComponent(programCode)}`;

  const plan = useMemo(
    () =>
      computeGraduationPlan(
        {
          courses: snapshot.courses,
          edges: snapshot.edges,
          maxCreditsPerSemester: snapshot.maxCreditsPerSemester,
        },
        passedCodes,
        maxCreditsPerTerm
      ),
    [snapshot, passedCodes, maxCreditsPerTerm]
  );

  function toggleCourse(code: string) {
    setPassedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  }

  function copyShareLink() {
    void navigator.clipboard?.writeText(shareUrl);
    onToast('success', 'Public student roadmap link copied!');
  }

  const bySemester = useMemo(() => {
    const m = new Map<number, CourseNode[]>();
    for (const c of snapshot.courses) {
      const list = m.get(c.semester) ?? [];
      list.push(c);
      m.set(c.semester, list);
    }
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [snapshot.courses]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold uppercase tracking-tight text-slate-950">
            Student Roadmap &amp; Graduation Planner
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Share a public read-only link with students/parents, or check off passed courses to compute the shortest path to graduate.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={copyShareLink}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#f8df72] px-4 py-2 text-xs font-bold text-slate-900 hover:bg-[#f5d54d]"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy Public Link
          </button>
          <a
            href={shareUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full bg-blue-500 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-600"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Preview Public Page
          </a>
        </div>
      </div>

      {/* Share box */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-[#d8e4c5]/60 px-5 py-4 text-xs">
        <div>
          <div className="font-bold text-slate-900">
            Public Student Roadmap for {programName}
          </div>
          <div className="mt-0.5 font-mono text-slate-700">{shareUrl}</div>
        </div>
        <span className="rounded-full bg-white px-3 py-1 font-semibold text-slate-700">
          No login required · Zero PII exposed
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Check off passed courses */}
        <div className="rounded-3xl bg-[#f6f8fa] p-5 xl:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
              1. Check Completed Courses
            </h3>
            {passedCodes.length > 0 && (
              <button
                type="button"
                onClick={() => setPassedCodes([])}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                Reset
              </button>
            )}
          </div>
          <label className="mt-3 flex items-center justify-between rounded-2xl bg-white px-3.5 py-2.5 text-xs">
            <span className="font-medium text-slate-700">Max credits per term</span>
            <input
              type="number"
              min={6}
              max={30}
              value={maxCreditsPerTerm}
              onChange={(e) => setMaxCreditsPerTerm(Number(e.target.value) || 16)}
              className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center font-mono font-bold"
            />
          </label>

          <div className="mt-4 max-h-96 space-y-3 overflow-y-auto pr-1">
            {bySemester.map(([sem, list]) => (
              <div key={sem}>
                <div className="mb-1.5 text-[11px] font-bold uppercase text-slate-500">
                  Semester {sem}
                </div>
                <div className="space-y-1.5">
                  {list.map((c) => {
                    const checked = passedCodes.includes(c.code);
                    return (
                      <label
                        key={c.code}
                        className={`flex cursor-pointer items-center justify-between rounded-2xl border px-3 py-2 text-xs transition ${
                          checked
                            ? 'border-emerald-300 bg-[#def2e6] text-emerald-950'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCourse(c.code)}
                            className="rounded border-slate-300 text-emerald-600"
                          />
                          <strong className="font-mono">{c.code}</strong>
                          <span className="truncate">{c.title}</span>
                        </span>
                        <span className="ml-2 shrink-0 font-mono text-[10px]">
                          {c.credits} cr
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Computed shortest graduation path */}
        <div className="space-y-4 xl:col-span-7">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-3xl bg-[#d8ccf8]/60 p-4">
              <div className="text-[11px] font-semibold text-slate-700">Completed</div>
              <div className="mt-1 text-2xl font-extrabold text-slate-950">
                {plan.completedCourses.length} / {snapshot.courses.length}
              </div>
            </div>
            <div className="rounded-3xl bg-[#fde68a]/80 p-4">
              <div className="text-[11px] font-semibold text-slate-700">Remaining Credits</div>
              <div className="mt-1 text-2xl font-extrabold text-slate-950">
                {plan.totalRemainingCredits}
              </div>
            </div>
            <div className="rounded-3xl bg-[#def2e6] p-4">
              <div className="text-[11px] font-semibold text-slate-700">Terms to Graduate</div>
              <div className="mt-1 text-2xl font-extrabold text-slate-950">
                {plan.estimatedTermsToGraduate} Term(s)
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-5">
            <h3 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-slate-900">
              <GraduationCap className="h-4 w-4 text-blue-600" />
              Recommended Shortest Graduation Path
            </h3>

            {plan.remainingSemesters.length === 0 ? (
              <div className="mt-4 flex items-center gap-2 rounded-2xl bg-[#def2e6] px-4 py-4 text-sm font-semibold text-emerald-900">
                <CheckCircle2 className="h-5 w-5" />
                Congratulations — all degree requirements are completed!
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {plan.remainingSemesters.map((term) => (
                  <div
                    key={term.termIndex}
                    className="rounded-2xl border border-slate-200 bg-[#f6f8fa] p-4"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase text-slate-900">
                        <Sparkles className="h-3.5 w-3.5 text-blue-500" />
                        Upcoming Term {term.termIndex}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                        {term.totalCredits} credits
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {term.courses.map((c) => (
                        <div
                          key={c.code}
                          className="rounded-xl bg-white px-3 py-2 text-xs shadow-xs ring-1 ring-slate-200"
                        >
                          <strong className="font-mono text-slate-900">{c.code}</strong>{' '}
                          <span className="text-slate-600">{c.title}</span>
                          <span className="ml-1.5 text-[10px] text-slate-400">
                            ({c.credits} cr)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
