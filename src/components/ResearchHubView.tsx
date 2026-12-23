import { useEffect, useState, type FormEvent } from 'react';
import {
  BookMarked,
  ExternalLink,
  FileText,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import type { CourseNode } from '@shared/types';
import { hubApi, type QuestionDTO, type ResearchDTO } from '../api/hubClient';

interface ResearchHubViewProps {
  programId: string;
  courses: CourseNode[];
  onToast: (tone: 'success' | 'error' | 'warning', text: string) => void;
}

const PAPER_STATUSES: ResearchDTO['status'][] = [
  'IDEA',
  'DRAFTING',
  'SUBMITTED',
  'UNDER_REVIEW',
  'PUBLISHED',
];

export function ResearchHubView({
  programId,
  courses,
  onToast,
}: ResearchHubViewProps) {
  const [tab, setTab] = useState<'papers' | 'questions'>('papers');
  const [papers, setPapers] = useState<ResearchDTO[]>([]);
  const [questions, setQuestions] = useState<QuestionDTO[]>([]);
  const [showAnswers, setShowAnswers] = useState(false);
  const [courseFilter, setCourseFilter] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  const [rForm, setRForm] = useState({
    title: '',
    authors: '',
    venue: '',
    year: 2027,
    status: 'DRAFTING' as ResearchDTO['status'],
    doiOrLink: '',
    domain: 'Computer Science',
    abstract: '',
  });
  const [qForm, setQForm] = useState({
    courseCode: courses[0]?.code ?? 'CS101',
    semester: courses[0]?.semester ?? 1,
    question: '',
    answerKey: '',
    type: 'SHORT' as QuestionDTO['type'],
    difficulty: 'MEDIUM' as QuestionDTO['difficulty'],
    bloomsLevel: 'APPLY' as QuestionDTO['bloomsLevel'],
    marks: 5,
  });

  async function loadAll() {
    try {
      const [pRes, qRes] = await Promise.all([
        hubApi.listResearch(programId),
        hubApi.listQuestions(programId),
      ]);
      setPapers(pRes.papers);
      setQuestions(qRes.questions);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load data.');
    }
  }

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [programId]);

  const filteredQuestions = questions.filter(
    (q) => !courseFilter || q.courseCode === courseFilter
  );

  async function addPaper(e: FormEvent) {
    e.preventDefault();
    try {
      await hubApi.createResearch({ programId, ...rForm });
      setShowAdd(false);
      setRForm({ ...rForm, title: '', authors: '', abstract: '', doiOrLink: '' });
      onToast('success', 'Research paper added.');
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Save failed.');
    }
  }

  async function addQuestion(e: FormEvent) {
    e.preventDefault();
    const matched = courses.find((c) => c.code === qForm.courseCode);
    try {
      await hubApi.createQuestion({
        programId,
        ...qForm,
        semester: matched?.semester ?? qForm.semester,
      });
      setShowAdd(false);
      setQForm({ ...qForm, question: '', answerKey: '' });
      onToast('success', 'Question added to bank.');
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Save failed.');
    }
  }

  const totalMarks = filteredQuestions.reduce((s, q) => s + q.marks, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold uppercase tracking-tight text-slate-950">
            Research &amp; Question Bank
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Manage paper publications across peer-review stages and prepare Bloom&apos;s-tagged exam question papers.
          </p>
        </div>
        <div className="flex gap-2">
          {tab === 'questions' && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Paper ({totalMarks}m)
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-blue-500 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-600"
          >
            <Plus className="h-4 w-4" />
            {tab === 'papers' ? 'Add Paper' : 'Add Question'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('papers')}
          className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold ${
            tab === 'papers' ? 'bg-neutral-950 text-white' : 'bg-[#f1f4f6] text-slate-700'
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          Research Papers ({papers.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('questions')}
          className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold ${
            tab === 'questions' ? 'bg-neutral-950 text-white' : 'bg-[#f1f4f6] text-slate-700'
          }`}
        >
          <BookMarked className="h-3.5 w-3.5" />
          Question Bank ({questions.length})
        </button>
      </div>

      {tab === 'papers' && (
        <div className="space-y-3 rounded-3xl bg-[#f6f8fa] p-5">
          {papers.map((p) => (
            <div
              key={p.id}
              className="rounded-2xl border border-slate-200 bg-white p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#d8ccf8] px-2.5 py-0.5 text-[10px] font-bold text-slate-900">
                      {p.domain} · {p.year}
                    </span>
                    {p.venue && (
                      <span className="text-xs font-semibold text-slate-600">{p.venue}</span>
                    )}
                  </div>
                  <h3 className="mt-2 text-sm font-extrabold text-slate-950">{p.title}</h3>
                  <div className="mt-0.5 text-xs text-slate-500">{p.authors}</div>
                  {p.abstract && (
                    <p className="mt-2 text-xs leading-relaxed text-slate-700">{p.abstract}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={p.status}
                    onChange={async (e) => {
                      await hubApi.updateResearchStatus(
                        p.id,
                        e.target.value as ResearchDTO['status']
                      );
                      await loadAll();
                    }}
                    className="rounded-full bg-[#f8df72] px-3 py-1.5 text-[11px] font-bold text-slate-900"
                  >
                    {PAPER_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s.replace('_', ' ')}
                      </option>
                    ))}
                  </select>
                  {p.doiOrLink && (
                    <a
                      href={p.doiOrLink}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-full border border-slate-200 p-2 text-slate-700 hover:bg-slate-50"
                      title="Open paper link"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await hubApi.deleteResearch(p.id);
                      await loadAll();
                    }}
                    className="rounded-full p-2 text-rose-500 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'questions' && (
        <div className="space-y-4 rounded-3xl bg-[#f6f8fa] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold"
            >
              <option value="">All subjects</option>
              {[...new Set(questions.map((q) => q.courseCode))].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={showAnswers}
                onChange={(e) => setShowAnswers(e.target.checked)}
                className="rounded border-slate-300"
              />
              Show answer keys
            </label>
          </div>

          <div className="space-y-3">
            {filteredQuestions.map((q, idx) => (
              <div
                key={q.id}
                className="rounded-2xl border border-slate-200 bg-white p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                    <span className="rounded-full bg-[#d8e4c5] px-2.5 py-0.5 font-mono text-slate-900">
                      Q{idx + 1} · {q.courseCode}
                    </span>
                    <span className="rounded-full bg-[#fde68a] px-2 py-0.5 text-slate-900">
                      {q.type}
                    </span>
                    <span className="rounded-full bg-[#f9c6cf] px-2 py-0.5 text-slate-900">
                      {q.difficulty}
                    </span>
                    <span className="rounded-full bg-[#d8ccf8] px-2 py-0.5 text-slate-900">
                      {q.bloomsLevel}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                      {q.marks} marks
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await hubApi.deleteQuestion(q.id);
                      await loadAll();
                    }}
                    className="rounded-full p-1 text-rose-500 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-2.5 text-sm font-medium text-slate-900">{q.question}</p>
                {showAnswers && q.answerKey && (
                  <div className="mt-2 rounded-xl bg-[#def2e6] px-3 py-2 text-xs text-emerald-950">
                    <strong>Answer Key:</strong> {q.answerKey}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">
                {tab === 'papers' ? 'Add Research Paper' : 'Add Question Bank Item'}
              </h3>
              <button type="button" onClick={() => setShowAdd(false)} className="rounded-full p-1 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            {tab === 'papers' ? (
              <form onSubmit={addPaper} className="mt-4 grid grid-cols-2 gap-3 text-xs">
                <input required placeholder="Paper Title" value={rForm.title} onChange={(e) => setRForm((p) => ({ ...p, title: e.target.value }))} className="col-span-2 rounded-xl border border-slate-300 px-3 py-2" />
                <input required placeholder="Authors" value={rForm.authors} onChange={(e) => setRForm((p) => ({ ...p, authors: e.target.value }))} className="col-span-2 rounded-xl border border-slate-300 px-3 py-2" />
                <input placeholder="Journal / Conference" value={rForm.venue} onChange={(e) => setRForm((p) => ({ ...p, venue: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input type="number" placeholder="Year" value={rForm.year} onChange={(e) => setRForm((p) => ({ ...p, year: Number(e.target.value) }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input placeholder="Domain" value={rForm.domain} onChange={(e) => setRForm((p) => ({ ...p, domain: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input placeholder="DOI / Link (optional)" value={rForm.doiOrLink} onChange={(e) => setRForm((p) => ({ ...p, doiOrLink: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <textarea rows={2} placeholder="Short abstract" value={rForm.abstract} onChange={(e) => setRForm((p) => ({ ...p, abstract: e.target.value }))} className="col-span-2 rounded-xl border border-slate-300 px-3 py-2" />
                <button type="submit" className="col-span-2 rounded-full bg-blue-500 py-2.5 font-semibold text-white">Save Paper</button>
              </form>
            ) : (
              <form onSubmit={addQuestion} className="mt-4 grid grid-cols-2 gap-3 text-xs">
                <select value={qForm.courseCode} onChange={(e) => setQForm((p) => ({ ...p, courseCode: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2 font-mono">
                  {courses.map((c) => (
                    <option key={c.code} value={c.code}>{c.code} (S{c.semester})</option>
                  ))}
                </select>
                <input type="number" min={1} max={30} placeholder="Marks" value={qForm.marks} onChange={(e) => setQForm((p) => ({ ...p, marks: Number(e.target.value) }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <select value={qForm.type} onChange={(e) => setQForm((p) => ({ ...p, type: e.target.value as QuestionDTO['type'] }))} className="rounded-xl border border-slate-300 px-3 py-2">
                  <option value="MCQ">MCQ</option>
                  <option value="SHORT">SHORT</option>
                  <option value="LONG">LONG</option>
                  <option value="CODING">CODING</option>
                </select>
                <select value={qForm.difficulty} onChange={(e) => setQForm((p) => ({ ...p, difficulty: e.target.value as QuestionDTO['difficulty'] }))} className="rounded-xl border border-slate-300 px-3 py-2">
                  <option value="EASY">EASY</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HARD">HARD</option>
                </select>
                <select value={qForm.bloomsLevel} onChange={(e) => setQForm((p) => ({ ...p, bloomsLevel: e.target.value as QuestionDTO['bloomsLevel'] }))} className="col-span-2 rounded-xl border border-slate-300 px-3 py-2">
                  {['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYZE', 'EVALUATE', 'CREATE'].map((b) => (
                    <option key={b} value={b}>Bloom&apos;s: {b}</option>
                  ))}
                </select>
                <textarea required rows={3} placeholder="Enter question prompt" value={qForm.question} onChange={(e) => setQForm((p) => ({ ...p, question: e.target.value }))} className="col-span-2 rounded-xl border border-slate-300 px-3 py-2" />
                <textarea rows={2} placeholder="Answer key / rubric (optional)" value={qForm.answerKey} onChange={(e) => setQForm((p) => ({ ...p, answerKey: e.target.value }))} className="col-span-2 rounded-xl border border-slate-300 px-3 py-2" />
                <button type="submit" className="col-span-2 rounded-full bg-blue-500 py-2.5 font-semibold text-white">Save Question</button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
