import { useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Sparkles,
  Users,
  X,
} from 'lucide-react';

export interface GuideTargetTab {
  tab:
    | 'overview'
    | 'courses'
    | 'faculty'
    | 'timetable'
    | 'resequencer'
    | 'roadmap'
    | 'outcomes'
    | 'careers'
    | 'research'
    | 'impact'
    | 'proposals';
}

interface OnboardingGuideModalProps {
  open: boolean;
  onClose: () => void;
  onSkip: () => void;
  onJumpToTab: (tab: GuideTargetTab['tab']) => void;
}

const STEPS: Array<{
  badge: string;
  badgeBg: string;
  title: string;
  description: string;
  tip: string;
  ctaLabel: string;
  tab: GuideTargetTab['tab'];
  icon: typeof Sparkles;
}> = [
  {
    badge: 'SAMPLE COLLEGE',
    badgeBg: '#d8ccf8',
    title: 'Welcome! Explore the demo college',
    description:
      'Greenfield Institute — B.Tech CSE (GIT-CSE) is a pre-loaded sample college with 16 subjects, 8 faculty members, and 4 conflict-free timetables so you can try every feature right away.',
    tip: 'Prefer your own college? Click "+ New Program" in the top bar anytime to start fresh.',
    ctaLabel: 'Explore Overview',
    tab: 'overview',
    icon: Sparkles,
  },
  {
    badge: 'STEP 1 · COURSES',
    badgeBg: '#fde68a',
    title: 'Add subjects, images & prerequisites',
    description:
      'Open the Courses tab to add or remove subjects, attach optional cover images (URL or upload up to 250 KB), and define prerequisite/corequisite links between courses.',
    tip: 'Circular dependencies and semester-order conflicts are detected automatically.',
    ctaLabel: 'Open Courses',
    tab: 'courses',
    icon: BookOpen,
  },
  {
    badge: 'STEP 2 · FACULTY',
    badgeBg: '#f9c6cf',
    title: 'Set up your faculty directory',
    description:
      'Open Faculty to add professors, choose their available teaching days, set weekly hour caps, and assign which subjects they teach.',
    tip: 'Faculty availability and hour limits feed directly into timetable generation.',
    ctaLabel: 'Open Faculty',
    tab: 'faculty',
    icon: Users,
  },
  {
    badge: 'STEP 3 · TIMETABLE',
    badgeBg: '#cde7d8',
    title: 'Generate conflict-free timetables',
    description:
      'Open Timetable, pick a semester, adjust rooms/labs and teaching days, and click Generate Timetable to build a clash-free weekly schedule.',
    tip: 'Export schedules to CSV or print them straight from the Timetable view.',
    ctaLabel: 'Open Timetable',
    tab: 'timetable',
    icon: CalendarDays,
  },
  {
    badge: 'STEP 4 · CAREERS & INNOVATION',
    badgeBg: '#bfdbfe',
    title: 'Placements, Hackathons, Startups & Higher Ed',
    description:
      'Open Careers to track placement skill test scores, nearby hackathons, GSoC/LFX open-source fellowships, startup ideas with funding stages, and MS/GATE/MBA guides.',
    tip: 'Ask the floating AI Assistant anytime for live placement averages, events, or study tracks.',
    ctaLabel: 'Open Careers',
    tab: 'careers',
    icon: GitBranch,
  },
  {
    badge: 'STEP 5 · RESEARCH & EXAMS',
    badgeBg: '#d8ccf8',
    title: 'Research papers, Question Bank & Re-Sequencer',
    description:
      'Track IEEE/ACM publications and Bloom’s-tagged Question Bank exam papers under Research, use Re-Sequencer to drag courses across semesters, or share your public Student Roadmap link.',
    tip: 'Press Ctrl+K from anywhere in the app to jump straight to any course, professor, or tool.',
    ctaLabel: 'Open Research',
    tab: 'research',
    icon: Sparkles,
  },
];

export function OnboardingGuideModal({
  open,
  onClose,
  onSkip,
  onJumpToTab,
}: OnboardingGuideModalProps) {
  const [stepIdx, setStepIdx] = useState(0);

  if (!open) return null;

  const step = STEPS[stepIdx];
  const Icon = step.icon;
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === STEPS.length - 1;

  function finish() {
    setStepIdx(0);
    onClose();
  }

  function skip() {
    setStepIdx(0);
    onSkip();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-modal-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl">
        {/* Soft sage top banner matching main header */}
        <div className="flex items-center justify-between bg-[#d8e4c5] px-6 py-4">
          <div className="flex items-center gap-2">
            <span
              className="rounded-full px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-900"
              style={{ backgroundColor: step.badgeBg }}
            >
              {step.badge}
            </span>
            <span className="text-xs font-semibold text-slate-700">
              {stepIdx + 1} / {STEPS.length}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={skip}
              className="rounded-full px-3 py-1 text-xs font-semibold text-slate-700 transition hover:bg-black/5 hover:text-slate-950"
            >
              Skip guide
            </button>
            <button
              type="button"
              onClick={skip}
              aria-label="Close guide"
              className="rounded-full bg-white/70 p-1.5 text-slate-700 hover:bg-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-6">
          <div className="flex items-start gap-4">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-slate-900"
              style={{ backgroundColor: step.badgeBg }}
            >
              <Icon className="h-6 w-6" />
            </div>
            <div>
              <h2
                id="guide-modal-title"
                className="text-lg font-extrabold tracking-tight text-slate-950"
              >
                {step.title}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                {step.description}
              </p>
            </div>
          </div>

          <div className="mt-4 rounded-2xl bg-[#f1f4f6] px-4 py-3 text-xs text-slate-700">
            <strong className="text-slate-900">Tip:</strong> {step.tip}
          </div>

          {/* Progress dots */}
          <div className="mt-5 flex items-center justify-center gap-1.5">
            {STEPS.map((s, idx) => (
              <button
                key={s.badge}
                type="button"
                onClick={() => setStepIdx(idx)}
                aria-label={`Go to step ${idx + 1}`}
                className={`h-2 rounded-full transition-all ${
                  idx === stepIdx ? 'w-7 bg-slate-900' : 'w-2 bg-slate-200 hover:bg-slate-300'
                }`}
              />
            ))}
          </div>

          {/* Actions */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                disabled={isFirst}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Back
              </button>
              <button
                type="button"
                onClick={() => {
                  onJumpToTab(step.tab);
                  finish();
                }}
                className="rounded-full bg-[#f8df72] px-3.5 py-2 text-xs font-bold text-slate-900 hover:bg-[#f5d54d]"
              >
                {step.ctaLabel}
              </button>
            </div>

            {isLast ? (
              <button
                type="button"
                onClick={finish}
                className="rounded-full bg-blue-500 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-600"
              >
                Start exploring
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.min(STEPS.length - 1, i + 1))}
                className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
