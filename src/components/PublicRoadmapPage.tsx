import { useEffect, useState } from 'react';
import { BookOpen, CalendarDays, Users, ArrowLeft } from 'lucide-react';
import { hubApi, type PublicRoadmapDTO } from '../api/hubClient';

export function PublicRoadmapPage({ programCode }: { programCode: string }) {
  const [data, setData] = useState<PublicRoadmapDTO | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await hubApi.publicRoadmap(programCode);
        setData(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Roadmap not found.');
      }
    })();
  }, [programCode]);

  if (error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <h1 className="text-xl font-bold text-slate-900">Roadmap unavailable</h1>
        <p className="mt-2 text-sm text-slate-500">{error}</p>
        <a href="/" className="mt-4 rounded-full bg-slate-900 px-5 py-2 text-xs font-semibold text-white">
          Go to CURRICULUM OS
        </a>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white text-sm text-slate-500">
        Loading public student roadmap…
      </div>
    );
  }

  const semesters = [...new Set(data.courses.map((c) => c.semester))].sort((a, b) => a - b);

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="mx-auto max-w-6xl px-6 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-[#d8e4c5] px-6 py-3">
          <div className="text-sm font-black tracking-wide">
            CURRICULUM OS · PUBLIC ROADMAP
          </div>
          <a
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Portal Sign In
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        <div>
          <span className="rounded-full bg-[#d8ccf8] px-3 py-1 text-[11px] font-bold">
            {data.program.code} · {data.program.degreeLevel}
          </span>
          <h1 className="mt-3 text-3xl font-extrabold uppercase tracking-tight text-slate-950">
            {data.program.name}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">{data.program.description}</p>
        </div>

        <section className="space-y-4">
          <h2 className="flex items-center gap-2 text-lg font-extrabold uppercase">
            <BookOpen className="h-5 w-5 text-indigo-600" />
            Semester-by-Semester Subjects
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {semesters.map((sem) => (
              <div key={sem} className="rounded-3xl bg-[#f6f8fa] p-5">
                <div className="mb-3 text-sm font-extrabold uppercase text-slate-900">
                  Semester {sem}
                </div>
                <div className="space-y-2">
                  {data.courses
                    .filter((c) => c.semester === sem)
                    .map((c) => (
                      <div key={c.code} className="flex items-center gap-3 rounded-2xl bg-white p-3">
                        {c.imageUrl && (
                          <img src={c.imageUrl} alt={c.title} className="h-10 w-14 rounded-lg object-cover" />
                        )}
                        <div>
                          <div className="font-mono text-xs font-bold text-slate-900">
                            {c.code} · {c.credits} cr
                          </div>
                          <div className="text-xs text-slate-700">{c.title}</div>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-extrabold uppercase">
            <Users className="h-5 w-5 text-amber-600" />
            Faculty Directory ({data.faculty.length})
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {data.faculty.map((f) => (
              <div key={f.name} className="rounded-2xl bg-[#f1f4f6] p-4">
                <div className="text-sm font-bold text-slate-900">{f.name}</div>
                <div className="text-xs text-slate-500">{f.designation}</div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {f.subjects.map((s) => (
                    <span key={s} className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-semibold">
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {data.timetables.length > 0 && (
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-lg font-extrabold uppercase">
              <CalendarDays className="h-5 w-5 text-emerald-600" />
              Weekly Timetables
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {data.timetables.map((tt) => (
                <div key={tt.semester} className="rounded-2xl border border-slate-200 bg-white p-4 text-xs">
                  <div className="font-extrabold text-slate-900">{tt.title}</div>
                  <div className="mt-1 text-slate-500">{tt.entries.length} classes scheduled</div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
