import { useMemo, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Plus,
  Search,
  Trash2,
  Users,
  BookOpen,
  Clock,
  X,
} from 'lucide-react';
import type { CourseNode, FacultyDTO, Weekday } from '@shared/types';
import { DEFAULT_TIME_SLOTS } from '@shared/timetable';
import { api, ApiClientError } from '../api/client';
import { hubApi } from '../api/hubClient';
import type { SubstituteCandidate } from '@shared/timetable';

interface FacultyViewProps {
  programId: string;
  courses: CourseNode[];
  faculty: FacultyDTO[];
  onRefresh: () => void;
  onToast: (tone: 'success' | 'error' | 'warning', text: string) => void;
}

const ALL_DAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const PASTEL_COLORS = ['#d8ccf8', '#fde68a', '#f9c6cf', '#cde7d8', '#bfdbfe'];

export function FacultyView({
  programId,
  courses,
  faculty,
  onRefresh,
  onToast,
}: FacultyViewProps) {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<FacultyDTO | null>(null);
  const [saving, setSaving] = useState(false);

  const [subCourse, setSubCourse] = useState(courses[0]?.code ?? '');
  const [subDay, setSubDay] = useState<Weekday>('MON');
  const [subSlot, setSubSlot] = useState('S1');
  const [substitutes, setSubstitutes] = useState<SubstituteCandidate[] | null>(null);
  const [findingSub, setFindingSub] = useState(false);

  const [form, setForm] = useState({
    employeeId: '',
    name: '',
    email: '',
    department: '',
    designation: 'Assistant Professor',
    maxHoursPerWeek: 16,
    subjects: [] as string[],
    availability: ['MON', 'TUE', 'WED', 'THU', 'FRI'] as Weekday[],
  });

  const departments = useMemo(
    () => [...new Set(faculty.map((f) => f.department))].sort(),
    [faculty]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return faculty.filter((f) => {
      if (deptFilter && f.department !== deptFilter) return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.employeeId.toLowerCase().includes(q) ||
        f.department.toLowerCase().includes(q) ||
        f.subjects.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [faculty, search, deptFilter]);

  const totalWeeklyCapacity = faculty.reduce(
    (sum, f) => sum + f.maxHoursPerWeek,
    0
  );
  const assignedSubjectsSet = new Set(faculty.flatMap((f) => f.subjects));

  function openAdd() {
    setEditing(null);
    setForm({
      employeeId: `FAC-${String(faculty.length + 1).padStart(2, '0')}`,
      name: '',
      email: '',
      department: courses[0]?.department || 'Computer Science',
      designation: 'Assistant Professor',
      maxHoursPerWeek: 16,
      subjects: [],
      availability: ['MON', 'TUE', 'WED', 'THU', 'FRI'],
    });
    setShowAdd(true);
  }

  function openEdit(member: FacultyDTO) {
    setEditing(member);
    setForm({
      employeeId: member.employeeId,
      name: member.name,
      email: member.email,
      department: member.department,
      designation: member.designation,
      maxHoursPerWeek: member.maxHoursPerWeek,
      subjects: [...member.subjects],
      availability: [...member.availability],
    });
    setShowAdd(true);
  }

  function toggleSubject(code: string) {
    setForm((prev) => ({
      ...prev,
      subjects: prev.subjects.includes(code)
        ? prev.subjects.filter((s) => s !== code)
        : [...prev.subjects, code],
    }));
  }

  function toggleDay(day: Weekday) {
    setForm((prev) => ({
      ...prev,
      availability: prev.availability.includes(day)
        ? prev.availability.filter((d) => d !== day)
        : [...prev.availability, day],
    }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (form.availability.length === 0) {
      onToast('warning', 'Select at least one available day.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api.updateFaculty(editing.id, {
          name: form.name.trim(),
          email: form.email.trim(),
          department: form.department.trim(),
          designation: form.designation.trim(),
          subjects: form.subjects,
          maxHoursPerWeek: Number(form.maxHoursPerWeek),
          availability: form.availability,
        });
        onToast('success', `Updated ${form.name.trim()}.`);
      } else {
        await api.createFaculty({
          programId,
          employeeId: form.employeeId.trim().toUpperCase(),
          name: form.name.trim(),
          email: form.email.trim(),
          department: form.department.trim(),
          designation: form.designation.trim(),
          subjects: form.subjects,
          maxHoursPerWeek: Number(form.maxHoursPerWeek),
          availability: form.availability,
          avatarColor: PASTEL_COLORS[faculty.length % PASTEL_COLORS.length],
        });
        onToast('success', `Added faculty member ${form.name.trim()}.`);
      }
      setShowAdd(false);
      onRefresh();
    } catch (err) {
      onToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Failed to save faculty.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(member: FacultyDTO) {
    try {
      await api.deleteFaculty(member.id);
      onToast('success', `Removed ${member.name}.`);
      onRefresh();
    } catch (err) {
      onToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Failed to remove faculty.'
      );
    }
  }

  async function runSubstituteFinder() {
    if (!subCourse) return;
    setFindingSub(true);
    try {
      const res = await hubApi.findSubstitutes({
        programId,
        courseCode: subCourse,
        day: subDay,
        slotId: subSlot,
      });
      setSubstitutes(res.candidates);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Substitute lookup failed.');
    } finally {
      setFindingSub(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Page title + bright blue pill CTA matching reference UI */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold uppercase tracking-tight text-slate-900">
            Faculty Directory
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Add professors, assign subjects, and set weekly availability before generating timetables.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 rounded-full bg-blue-500 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-600"
        >
          <Plus className="h-4 w-4" />
          Add Faculty
        </button>
      </div>

      {/* 3 pastel KPI cards matching reference layout */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="flex items-center gap-4 rounded-3xl bg-[#f1f4f6] px-6 py-5">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#d8ccf8] text-slate-900">
            <Users className="h-6 w-6" />
          </div>
          <div>
            <div className="text-2xl font-extrabold uppercase tracking-tight text-slate-900">
              {faculty.length} Faculty
            </div>
            <div className="text-sm text-slate-500">Active instructors</div>
          </div>
        </div>
        <div className="flex items-center gap-4 rounded-3xl bg-[#f1f4f6] px-6 py-5">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#fde68a] text-slate-900">
            <BookOpen className="h-6 w-6" />
          </div>
          <div>
            <div className="text-2xl font-extrabold uppercase tracking-tight text-slate-900">
              {assignedSubjectsSet.size} / {courses.length}
            </div>
            <div className="text-sm text-slate-500">Subjects covered</div>
          </div>
        </div>
        <div className="flex items-center gap-4 rounded-3xl bg-[#f1f4f6] px-6 py-5">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#f9c6cf] text-slate-900">
            <Clock className="h-6 w-6" />
          </div>
          <div>
            <div className="text-2xl font-extrabold uppercase tracking-tight text-slate-900">
              {totalWeeklyCapacity} Hours
            </div>
            <div className="text-sm text-slate-500">Weekly teaching capacity</div>
          </div>
        </div>
      </div>

      {/* Rounded search + filter container + accordion list rows */}
      <div className="rounded-3xl bg-[#f6f8fa] p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search faculty or subject code…"
                className="w-full rounded-full border border-slate-200 bg-white py-2 pl-10 pr-4 text-sm outline-none focus:border-blue-400"
              />
            </div>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 outline-none focus:border-blue-400"
            >
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <span className="text-xs font-medium text-slate-500">
            {filtered.length} result(s)
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
            <Users className="mx-auto h-9 w-9 text-slate-300" />
            <h3 className="mt-3 text-sm font-semibold text-slate-800">
              No faculty members added yet
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Click <strong>Add Faculty</strong> to assign instructors and subjects for automated timetable generation.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((member) => {
              const isOpen = expandedId === member.id;
              return (
                <div
                  key={member.id}
                  className="overflow-hidden rounded-2xl border border-slate-200/70 bg-white transition hover:border-slate-300"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : member.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500">
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </span>
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold text-slate-900"
                        style={{ backgroundColor: member.avatarColor || '#d8ccf8' }}
                      >
                        {member.name
                          .split(' ')
                          .filter(Boolean)
                          .slice(0, 2)
                          .map((p) => p[0]?.toUpperCase())
                          .join('')}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-extrabold uppercase tracking-tight text-slate-900">
                          {member.name}
                        </div>
                        <div className="truncate text-xs text-slate-500">
                          {member.designation} · {member.department} · Max {member.maxHoursPerWeek} hrs/wk
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-2">
                      <span className="hidden rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 sm:inline">
                        {member.subjects.length} subject(s)
                      </span>
                      <button
                        type="button"
                        onClick={() => openEdit(member)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#f8df72] px-4 py-2 text-xs font-bold text-slate-900 transition hover:bg-[#f5d54d]"
                      >
                        Edit faculty
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(member)}
                        className="rounded-full p-2 text-rose-500 transition hover:bg-rose-50"
                        title={`Remove ${member.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="grid grid-cols-1 gap-4 border-t border-slate-100 bg-slate-50/70 px-5 py-4 text-xs sm:grid-cols-3">
                      <div>
                        <div className="font-semibold text-slate-500">Contact & ID</div>
                        <div className="mt-1 font-mono text-slate-800">{member.employeeId}</div>
                        <div className="text-slate-600">{member.email}</div>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-500">Assigned Subjects</div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {member.subjects.length === 0 ? (
                            <span className="text-slate-400">None assigned</span>
                          ) : (
                            member.subjects.map((code) => (
                              <span
                                key={code}
                                className="rounded-full bg-[#d8ccf8]/60 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-900"
                              >
                                {code}
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-500">Available Days</div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {member.availability.map((d) => (
                            <span
                              key={d}
                              className="rounded-full bg-[#cde7d8] px-2.5 py-0.5 text-[10px] font-bold text-slate-900"
                            >
                              {d}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Substitute Faculty Finder */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
              Substitute Faculty Finder
            </h3>
            <p className="text-xs text-slate-500">
              When a professor is on leave, instantly rank best available substitutes by subject match and free timetable slots.
            </p>
          </div>
          <button
            type="button"
            disabled={findingSub || !subCourse}
            onClick={() => void runSubstituteFinder()}
            className="rounded-full bg-[#f8df72] px-4 py-2 text-xs font-bold text-slate-900 hover:bg-[#f5d54d] disabled:opacity-50"
          >
            {findingSub ? 'Checking…' : 'Find Best Substitute'}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <select value={subCourse} onChange={(e) => setSubCourse(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 font-mono">
            {courses.map((c) => (
              <option key={c.code} value={c.code}>{c.code} — {c.title}</option>
            ))}
          </select>
          <select value={subDay} onChange={(e) => setSubDay(e.target.value as Weekday)} className="rounded-xl border border-slate-300 px-3 py-2">
            {ALL_DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <select value={subSlot} onChange={(e) => setSubSlot(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 font-mono">
            {DEFAULT_TIME_SLOTS.map((s) => <option key={s.id} value={s.id}>{s.id} · {s.label}</option>)}
          </select>
        </div>

        {substitutes && (
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {substitutes.slice(0, 6).map((c, idx) => (
              <div
                key={c.facultyId}
                className={`rounded-2xl border p-3 text-xs ${
                  idx === 0 && c.isFreeAtSlot
                    ? 'border-emerald-300 bg-[#def2e6]'
                    : 'border-slate-200 bg-[#f6f8fa]'
                }`}
              >
                <div className="flex items-center justify-between font-bold text-slate-900">
                  <span>{c.name}</span>
                  <span className="font-mono text-[10px]">Score {c.score}</span>
                </div>
                <div className="mt-1 text-[11px] text-slate-600">{c.reasons.join(' · ')}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add / Edit Faculty Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <form
            onSubmit={handleSubmit}
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                {editing ? `Edit ${editing.name}` : 'Add Faculty Member'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-700">Employee ID</span>
                <input
                  required
                  disabled={Boolean(editing)}
                  value={form.employeeId}
                  onChange={(e) => setForm((p) => ({ ...p, employeeId: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono uppercase disabled:bg-slate-100"
                />
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-700">Full Name</span>
                <input
                  required
                  placeholder="Dr. Aarav Sharma"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-700">Email</span>
                <input
                  required
                  type="email"
                  placeholder="name@college.edu"
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-700">Department</span>
                <input
                  required
                  value={form.department}
                  onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-700">Designation</span>
                <select
                  value={form.designation}
                  onChange={(e) => setForm((p) => ({ ...p, designation: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                >
                  <option>Professor</option>
                  <option>Associate Professor</option>
                  <option>Assistant Professor</option>
                  <option>Lecturer</option>
                  <option>Lab Instructor</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold text-slate-700">Max Hours / Week</span>
                <input
                  required
                  type="number"
                  min={1}
                  max={40}
                  value={form.maxHoursPerWeek}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, maxHoursPerWeek: Number(e.target.value) }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
            </div>

            <div className="mt-4">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                Available Days
              </span>
              <div className="flex flex-wrap gap-1.5">
                {ALL_DAYS.map((day) => {
                  const active = form.availability.includes(day);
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

            <div className="mt-4">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                Assign Subjects from Curriculum ({form.subjects.length} selected)
              </span>
              <div className="grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-2.5 sm:grid-cols-2">
                {courses.length === 0 ? (
                  <div className="col-span-2 py-3 text-center text-xs text-slate-400">
                    Add courses first under Courses &amp; Subjects.
                  </div>
                ) : (
                  courses.map((c) => {
                    const checked = form.subjects.includes(c.code);
                    return (
                      <label
                        key={c.code}
                        className={`flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs ${
                          checked
                            ? 'border-blue-300 bg-blue-50 text-slate-900'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSubject(c.code)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <span className="truncate">
                          <strong className="font-mono">{c.code}</strong> · {c.title}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-blue-500 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-50"
              >
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Add Faculty'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
