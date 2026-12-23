import { useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Printer,
  Sparkles,
  Trash2,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import type {
  CourseNode,
  FacultyDTO,
  TimetableDTO,
  Weekday,
} from '@shared/types';
import { DEFAULT_ROOMS, DEFAULT_WEEKDAYS } from '@shared/timetable';
import { api, ApiClientError } from '../api/client';

interface TimetableViewProps {
  programId: string;
  snapshotId: string;
  courses: CourseNode[];
  faculty: FacultyDTO[];
  timetables: TimetableDTO[];
  onRefresh: () => void;
  onToast: (tone: 'success' | 'error' | 'warning', text: string) => void;
}

const CELL_COLORS = [
  'bg-[#e9e3fb] border-[#d8ccf8]',
  'bg-[#fef3c7] border-[#fde68a]',
  'bg-[#fce2e6] border-[#f9c6cf]',
  'bg-[#def2e6] border-[#cde7d8]',
  'bg-[#dbeafe] border-[#bfdbfe]',
  'bg-[#e4edd5] border-[#d8e4c5]',
];

const ALL_DAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export function TimetableView({
  programId,
  snapshotId,
  courses,
  faculty,
  timetables,
  onRefresh,
  onToast,
}: TimetableViewProps) {
  const semesters = useMemo(
    () => [...new Set(courses.map((c) => c.semester))].sort((a, b) => a - b),
    [courses]
  );

  const [selectedSem, setSelectedSem] = useState<number>(semesters[0] ?? 1);
  const [selectedDays, setSelectedDays] = useState<Weekday[]>(DEFAULT_WEEKDAYS);
  const [roomsInput, setRoomsInput] = useState(DEFAULT_ROOMS.join(', '));
  const [respectOtherSemesters, setRespectOtherSemesters] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [activeId, setActiveId] = useState<string>(timetables[0]?.id ?? '');

  const activeTimetable =
    timetables.find((t) => t.id === activeId) ?? timetables[0] ?? null;

  const colorMap = useMemo(() => {
    const map = new Map<string, string>();
    const codes = [
      ...new Set((activeTimetable?.entries ?? []).map((e) => e.courseCode)),
    ].sort();
    codes.forEach((code, idx) => {
      map.set(code, CELL_COLORS[idx % CELL_COLORS.length]);
    });
    return map;
  }, [activeTimetable]);

  function toggleDay(day: Weekday) {
    setSelectedDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  }

  async function handleGenerate() {
    const rooms = roomsInput
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean);
    if (selectedDays.length === 0) {
      onToast('warning', 'Select at least one weekday.');
      return;
    }
    if (rooms.length === 0) {
      onToast('warning', 'Enter at least one room or lab.');
      return;
    }

    setGenerating(true);
    try {
      const res = await api.generateTimetable({
        programId,
        snapshotId,
        semester: selectedSem,
        days: selectedDays,
        rooms,
        respectOtherSemesters,
      });
      setActiveId(res.timetable.id);
      onToast(
        res.timetable.hasConflicts ? 'warning' : 'success',
        res.timetable.hasConflicts
          ? `Timetable generated with ${res.timetable.unplaced.length} unplaced session(s).`
          : `Conflict-free timetable generated for Semester ${selectedSem}!`
      );
      onRefresh();
    } catch (err) {
      onToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Generation failed.'
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleDelete(tt: TimetableDTO) {
    try {
      await api.deleteTimetable(tt.id);
      onToast('success', `Deleted ${tt.title}.`);
      if (activeId === tt.id) setActiveId('');
      onRefresh();
    } catch (err) {
      onToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Delete failed.'
      );
    }
  }

  function exportCsv() {
    if (!activeTimetable) return;
    const header = ['Day', 'Time', 'Course Code', 'Course Title', 'Faculty', 'Room', 'Type'];
    const slotMap = new Map(activeTimetable.slots.map((s) => [s.id, s.label]));
    const rows = activeTimetable.entries.map((e) => [
      e.day,
      slotMap.get(e.slotId) ?? e.slotId,
      e.courseCode,
      `"${e.courseTitle.replace(/"/g, '""')}"`,
      `"${e.facultyName.replace(/"/g, '""')}"`,
      e.room,
      e.sessionType,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeTimetable.title.replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const facultyNameMap = useMemo(
    () => new Map(faculty.map((f) => [f.id, f.name])),
    [faculty]
  );

  const totalPlacedAll = timetables.reduce(
    (sum, t) => sum + t.totalSessionsPlaced,
    0
  );
  const conflictCount = timetables.filter((t) => t.hasConflicts).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold uppercase tracking-tight text-slate-900">
            Timetable Generator
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Auto-build conflict-free weekly class schedules respecting faculty availability, hour caps, and labs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleGenerate()}
          disabled={generating || semesters.length === 0}
          className="inline-flex items-center gap-1.5 rounded-full bg-blue-500 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-600 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          {generating ? 'Generating…' : 'Generate Timetable'}
        </button>
      </div>

      {/* 3 pastel KPI cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="flex items-center gap-4 rounded-3xl bg-[#f1f4f6] px-6 py-5">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#d8ccf8] text-slate-900">
            <CalendarDays className="h-6 w-6" />
          </div>
          <div>
            <div className="text-2xl font-extrabold uppercase tracking-tight text-slate-900">
              {timetables.length} Saved
            </div>
            <div className="text-sm text-slate-500">Generated schedules</div>
          </div>
        </div>
        <div className="flex items-center gap-4 rounded-3xl bg-[#f1f4f6] px-6 py-5">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#fde68a] text-slate-900">
            <Clock className="h-6 w-6" />
          </div>
          <div>
            <div className="text-2xl font-extrabold uppercase tracking-tight text-slate-900">
              {totalPlacedAll} Classes
            </div>
            <div className="text-sm text-slate-500">Weekly slots scheduled</div>
          </div>
        </div>
        <div className="flex items-center gap-4 rounded-3xl bg-[#f1f4f6] px-6 py-5">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#f9c6cf] text-slate-900">
            {conflictCount === 0 ? (
              <CheckCircle2 className="h-6 w-6" />
            ) : (
              <AlertTriangle className="h-6 w-6" />
            )}
          </div>
          <div>
            <div className="text-2xl font-extrabold uppercase tracking-tight text-slate-900">
              {conflictCount === 0 ? 'Conflict Free' : `${conflictCount} Issues`}
            </div>
            <div className="text-sm text-slate-500">Cross-semester check</div>
          </div>
        </div>
      </div>

      {/* Generator Controls */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
        <h3 className="text-sm font-bold uppercase tracking-wide text-slate-800">
          Schedule Settings
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-3">
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
              Semester
            </label>
            <select
              value={selectedSem}
              onChange={(e) => setSelectedSem(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            >
              {semesters.length === 0 ? (
                <option value={1}>No courses available</option>
              ) : (
                semesters.map((s) => (
                  <option key={s} value={s}>
                    Semester {s} ({courses.filter((c) => c.semester === s).length} subjects)
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="md:col-span-4">
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
              Rooms &amp; Labs (comma-separated)
            </label>
            <input
              type="text"
              value={roomsInput}
              onChange={(e) => setRoomsInput(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="md:col-span-5">
            <span className="mb-1.5 block text-xs font-semibold text-slate-600">
              Teaching Days
            </span>
            <div className="flex flex-wrap gap-1.5">
              {ALL_DAYS.map((day) => {
                const active = selectedDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <label className="mt-4 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
          <input
            type="checkbox"
            checked={respectOtherSemesters}
            onChange={(e) => setRespectOtherSemesters(e.target.checked)}
            className="rounded border-slate-300 text-blue-600"
          />
          Prevent faculty &amp; room clashes with already generated semesters
        </label>
      </div>

      {/* Saved Timetables List (accordion-style rows matching screenshot) */}
      {timetables.length > 0 && (
        <div className="rounded-3xl bg-[#f6f8fa] p-4 sm:p-5">
          <div className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
            Saved Timetables
          </div>
          <div className="space-y-2.5">
            {timetables.map((tt) => {
              const selected = activeTimetable?.id === tt.id;
              return (
                <div
                  key={tt.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white px-4 py-3 transition ${
                    selected ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-slate-500">
                      <ChevronDown className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-sm font-extrabold uppercase tracking-tight text-slate-900">
                        {tt.title}
                      </div>
                      <div className="text-xs text-slate-500">
                        Semester {tt.semester} · {tt.totalSessionsPlaced}/{tt.totalSessionsRequested} sessions placed
                        {tt.hasConflicts ? ` · ${tt.unplaced.length} unplaced` : ' · Zero clashes'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveId(tt.id)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#f8df72] px-4 py-2 text-xs font-bold text-slate-900 transition hover:bg-[#f5d54d]"
                    >
                      {selected ? 'Viewing schedule' : 'Open timetable'}
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(tt)}
                      className="rounded-full p-2 text-rose-500 hover:bg-rose-50"
                      title="Delete timetable"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Weekly Grid */}
      {activeTimetable ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-extrabold uppercase tracking-tight text-slate-900">
                {activeTimetable.title}
              </h3>
              <p className="text-xs text-slate-500">
                Generated {new Date(activeTimetable.generatedAt).toLocaleString()}
                {activeTimetable.generatedBy ? ` · by ${activeTimetable.generatedBy.name}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Printer className="h-3.5 w-3.5" />
                Print
              </button>
            </div>
          </div>

          {activeTimetable.unplaced.length > 0 && (
            <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <div className="font-bold">Unplaced sessions ({activeTimetable.unplaced.length}):</div>
              <ul className="mt-1 list-disc pl-4">
                {activeTimetable.unplaced.map((u, i) => (
                  <li key={`${u.courseCode}-${i}`}>
                    <strong className="font-mono">{u.courseCode}</strong> — {u.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] table-fixed border-separate border-spacing-2 text-left text-xs">
              <thead>
                <tr>
                  <th className="w-28 rounded-xl bg-[#d8e4c5] px-3 py-2.5 text-xs font-bold uppercase text-slate-900">
                    Time
                  </th>
                  {activeTimetable.days.map((day) => (
                    <th
                      key={day}
                      className="rounded-xl bg-[#d8e4c5] px-3 py-2.5 text-center text-xs font-bold uppercase text-slate-900"
                    >
                      {day}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {activeTimetable.slots.map((slot, sIdx) => (
                  <tr key={slot.id}>
                    <td className="rounded-xl bg-[#f1f4f6] px-3 py-3 text-center font-mono text-[11px] font-semibold text-slate-700">
                      <div>{slot.label}</div>
                      {sIdx === 2 && (
                        <div className="mt-0.5 text-[9px] uppercase text-slate-400">
                          Break after
                        </div>
                      )}
                    </td>
                    {activeTimetable.days.map((day) => {
                      const entry = activeTimetable.entries.find(
                        (e) => e.day === day && e.slotId === slot.id
                      );
                      if (!entry) {
                        return (
                          <td
                            key={`${day}-${slot.id}`}
                            className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-2 text-center text-[11px] text-slate-300"
                          >
                            Free
                          </td>
                        );
                      }
                      const tone =
                        colorMap.get(entry.courseCode) ??
                        'bg-slate-100 border-slate-200';
                      return (
                        <td
                          key={`${day}-${slot.id}`}
                          className={`rounded-xl border p-2.5 align-top ${tone}`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono text-[11px] font-bold text-slate-900">
                              {entry.courseCode}
                            </span>
                            <span className="rounded-full bg-white/80 px-1.5 py-0.5 text-[9px] font-bold text-slate-700">
                              {entry.sessionType}
                            </span>
                          </div>
                          <div className="mt-0.5 line-clamp-1 text-[11px] font-semibold text-slate-800">
                            {entry.courseTitle}
                          </div>
                          <div className="mt-1 text-[10px] text-slate-600">
                            {entry.facultyName}
                          </div>
                          <div className="font-mono text-[10px] font-medium text-slate-500">
                            {entry.room}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Faculty workload summary */}
          {Object.keys(activeTimetable.facultyHours ?? {}).length > 0 && (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Faculty Hours Across Scheduled Cohorts
              </div>
              <div className="flex flex-wrap gap-2">
                {Object.entries(activeTimetable.facultyHours)
                  .filter(([, hrs]) => hrs > 0)
                  .map(([fid, hrs]) => (
                    <span
                      key={fid}
                      className="rounded-full bg-[#f1f4f6] px-3 py-1 text-xs font-medium text-slate-700"
                    >
                      <strong>{facultyNameMap.get(fid) ?? 'Faculty'}</strong>: {hrs} hrs
                    </span>
                  ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <CalendarDays className="mx-auto h-10 w-10 text-slate-300" />
          <h3 className="mt-3 text-sm font-semibold text-slate-800">
            No timetable generated yet
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Pick a semester above and click <strong>Generate Timetable</strong> to build a conflict-free weekly schedule.
          </p>
        </div>
      )}
    </div>
  );
}
