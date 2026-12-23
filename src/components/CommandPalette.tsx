import { useEffect, useMemo, useState } from 'react';
import { Search, ArrowRight, X } from 'lucide-react';
import type { CourseNode, FacultyDTO } from '@shared/types';

export interface PaletteItem {
  label: string;
  subtitle: string;
  group: string;
  action: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  courses: CourseNode[];
  faculty: FacultyDTO[];
  onNavigate: (tab: string) => void;
}

export function CommandPalette({
  open,
  onClose,
  courses,
  faculty,
  onNavigate,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const pages: PaletteItem[] = [
      { label: 'Overview Dashboard', subtitle: 'Grid feature launcher & KPIs', group: 'Pages', action: () => onNavigate('overview') },
      { label: 'Courses & Subjects', subtitle: 'Add subjects, images & prerequisites', group: 'Pages', action: () => onNavigate('courses') },
      { label: 'Faculty Directory', subtitle: 'Manage load & substitute finder', group: 'Pages', action: () => onNavigate('faculty') },
      { label: 'Timetable & Exams', subtitle: 'Weekly grid, swap & exam scheduler', group: 'Pages', action: () => onNavigate('timetable') },
      { label: 'Semester Re-Sequencer', subtitle: 'Drag & drop what-if planner', group: 'Pages', action: () => onNavigate('resequencer') },
      { label: 'Student Roadmap & Graduation', subtitle: 'Shareable link & shortest path', group: 'Pages', action: () => onNavigate('roadmap') },
      { label: 'Outcomes PO/ABET Matrix', subtitle: 'Accreditation heatmap', group: 'Pages', action: () => onNavigate('outcomes') },
      { label: 'Careers, Placements & Hackathons', subtitle: 'Skill tests, OSS, startups, higher ed', group: 'Pages', action: () => onNavigate('careers') },
      { label: 'Research & Question Bank', subtitle: 'Publications & exam paper builder', group: 'Pages', action: () => onNavigate('research') },
      { label: 'Impact Simulator', subtitle: 'Course removal dependency analysis', group: 'Pages', action: () => onNavigate('impact') },
      { label: 'Snapshots & Diff', subtitle: 'Compare & verify baselines', group: 'Pages', action: () => onNavigate('snapshots') },
      { label: 'Proposals', subtitle: 'Governance approval queue', group: 'Pages', action: () => onNavigate('proposals') },
      { label: 'Audit Log', subtitle: 'Permanent activity history', group: 'Pages', action: () => onNavigate('audit') },
    ];
    const courseItems: PaletteItem[] = courses.map((c) => ({
      label: `${c.code} · ${c.title}`,
      subtitle: `Semester ${c.semester} · ${c.credits} cr`,
      group: 'Courses',
      action: () => onNavigate('courses'),
    }));
    const facItems: PaletteItem[] = faculty.map((f) => ({
      label: f.name,
      subtitle: `${f.designation} · ${f.subjects.join(', ') || 'Unassigned'}`,
      group: 'Faculty',
      action: () => onNavigate('faculty'),
    }));
    const q = query.trim().toLowerCase();
    return [...pages, ...courseItems, ...facItems]
      .filter(
        (i) =>
          !q ||
          i.label.toLowerCase().includes(q) ||
          i.subtitle.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [courses, faculty, onNavigate, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/45 px-4 pt-20 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-3.5">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any page, course, or faculty…"
            className="flex-1 text-sm outline-none"
          />
          <button type="button" onClick={onClose} className="rounded-full p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">No matches found.</div>
          ) : (
            items.map((item, idx) => (
              <button
                key={`${item.group}-${item.label}-${idx}`}
                type="button"
                onClick={() => {
                  item.action();
                  onClose();
                }}
                className="flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-left transition hover:bg-[#f1f4f6]"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900">{item.label}</div>
                  <div className="text-[11px] text-slate-500">{item.group} · {item.subtitle}</div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
