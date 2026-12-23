import { useEffect, useState, type FormEvent } from 'react';
import {
  Briefcase,
  Bookmark,
  ExternalLink,
  GraduationCap,
  Plus,
  Rocket,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  hubApi,
  type HackathonDTO,
  type HigherEdDTO,
  type PlacementDTO,
  type StartupDTO,
} from '../api/hubClient';

type CareerSubTab = 'placements' | 'hackathons' | 'startups' | 'higher-ed';

interface CareersHubViewProps {
  programId: string;
  initialSubTab?: CareerSubTab;
  onToast: (tone: 'success' | 'error' | 'warning', text: string) => void;
}

export function CareersHubView({
  programId,
  initialSubTab = 'placements',
  onToast,
}: CareersHubViewProps) {
  const [subTab, setSubTab] = useState<CareerSubTab>(initialSubTab);
  const [placements, setPlacements] = useState<PlacementDTO[]>([]);
  const [events, setEvents] = useState<HackathonDTO[]>([]);
  const [startups, setStartups] = useState<StartupDTO[]>([]);
  const [paths, setPaths] = useState<HigherEdDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const [showAdd, setShowAdd] = useState(false);
  const [pForm, setPForm] = useState({
    studentName: '',
    rollNumber: '',
    codingScore: 75,
    aptitudeScore: 75,
    communicationScore: 75,
    skills: 'DSA, React, SQL',
    targetRole: 'Software Engineer',
    company: '',
    packageLpa: 0,
    status: 'READY' as PlacementDTO['status'],
  });
  const [hForm, setHForm] = useState({
    title: '',
    organizer: '',
    type: 'HACKATHON' as HackathonDTO['type'],
    mode: 'HYBRID' as HackathonDTO['mode'],
    location: 'Bengaluru / Online',
    eventDate: '2027-02-20',
    deadline: '',
    theme: '',
    prizePool: '',
    url: '',
    skills: 'AI, Full-Stack',
  });
  const [sForm, setSForm] = useState({
    title: '',
    founder: '',
    domain: 'EdTech',
    stage: 'IDEA' as StartupDTO['stage'],
    fundingTarget: '₹5L Seed',
    fundingSource: 'College Incubator',
    summary: '',
    nextMilestone: '',
  });
  const [eForm, setEForm] = useState({
    track: 'MS_ABROAD' as HigherEdDTO['track'],
    title: '',
    exams: 'GRE, IELTS',
    targetScore: '',
    timeline: '',
    scholarships: '',
    topUniversities: '',
    notes: '',
  });

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  async function loadAll() {
    setLoading(true);
    try {
      const [pRes, hRes, sRes, eRes] = await Promise.all([
        hubApi.listPlacements(programId),
        hubApi.listHackathons(programId),
        hubApi.listStartups(programId),
        hubApi.listHigherEd(programId),
      ]);
      setPlacements(pRes.placements);
      setEvents(hRes.events);
      setStartups(sRes.startups);
      setPaths(eRes.paths);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load career hub.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [programId]);

  const placedCount = placements.filter((p) => p.status === 'PLACED').length;
  const avgScore =
    placements.length > 0
      ? Math.round(
          placements.reduce((s, p) => s + p.overallScore, 0) / placements.length
        )
      : 0;

  async function submitPlacement(e: FormEvent) {
    e.preventDefault();
    try {
      await hubApi.createPlacement({
        programId,
        ...pForm,
        batch: '2026',
        skills: pForm.skills.split(',').map((x) => x.trim()).filter(Boolean),
      });
      setShowAdd(false);
      onToast('success', 'Student placement profile added.');
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to add student.');
    }
  }

  async function submitHackathon(e: FormEvent) {
    e.preventDefault();
    try {
      await hubApi.createHackathon({
        programId,
        ...hForm,
        skills: hForm.skills.split(',').map((x) => x.trim()).filter(Boolean),
        bookmarked: false,
      });
      setShowAdd(false);
      onToast('success', 'Opportunity added.');
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to add event.');
    }
  }

  async function submitStartup(e: FormEvent) {
    e.preventDefault();
    try {
      await hubApi.createStartup({ programId, ...sForm });
      setShowAdd(false);
      onToast('success', 'Startup idea submitted.');
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save startup.');
    }
  }

  async function submitHigherEd(e: FormEvent) {
    e.preventDefault();
    try {
      await hubApi.createHigherEd({
        programId,
        ...eForm,
        exams: eForm.exams.split(',').map((x) => x.trim()).filter(Boolean),
        recommendedCourses: [],
      });
      setShowAdd(false);
      onToast('success', 'Higher education pathway added.');
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save pathway.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold uppercase tracking-tight text-slate-950">
            Careers, Innovation &amp; Higher Ed
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Track placement skill test scores, nearby hackathons, open-source fellowships, startup ideas, and MS/GATE/MBA paths.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 rounded-full bg-blue-500 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-600"
        >
          <Plus className="h-4 w-4" />
          Add Record
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center gap-3 rounded-3xl bg-[#f1f4f6] px-5 py-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#d8ccf8]">
            <Briefcase className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xl font-extrabold text-slate-950">
              {placedCount} Placed · {avgScore}% Avg
            </div>
            <div className="text-xs text-slate-500">{placements.length} students tracked</div>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-3xl bg-[#f1f4f6] px-5 py-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fde68a]">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xl font-extrabold text-slate-950">{events.length} Events</div>
            <div className="text-xs text-slate-500">Hackathons &amp; Open Source</div>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-3xl bg-[#f1f4f6] px-5 py-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f9c6cf]">
            <Rocket className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xl font-extrabold text-slate-950">{startups.length} Ventures</div>
            <div className="text-xs text-slate-500">Ideas &amp; funding tracks</div>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-3xl bg-[#f1f4f6] px-5 py-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#cde7d8]">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xl font-extrabold text-slate-950">{paths.length} Tracks</div>
            <div className="text-xs text-slate-500">MS, GATE, MBA guides</div>
          </div>
        </div>
      </div>

      {/* Sub-tab pills */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'placements', label: 'Placements & Skill Tests' },
          { key: 'hackathons', label: 'Hackathons & Open Source' },
          { key: 'startups', label: 'Startups & Funding' },
          { key: 'higher-ed', label: 'Higher Education Guide' },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setSubTab(t.key as CareerSubTab)}
            className={`rounded-full px-4 py-2 text-xs font-bold transition ${
              subTab === t.key
                ? 'bg-neutral-950 text-white'
                : 'bg-[#f1f4f6] text-slate-700 hover:bg-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-16 text-center text-sm text-slate-400">Loading hub data…</div>
      ) : (
        <>
          {subTab === 'placements' && (
            <div className="space-y-3 rounded-3xl bg-[#f6f8fa] p-5">
              {placements.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">No placement records yet.</div>
              ) : (
                placements.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4"
                  >
                    <div className="min-w-[200px]">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold uppercase text-slate-900">
                          {p.studentName}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {p.rollNumber}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            p.status === 'PLACED'
                              ? 'bg-[#def2e6] text-emerald-900'
                              : p.status === 'INTERVIEWING'
                                ? 'bg-[#fef3c7] text-amber-900'
                                : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {p.status}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-600">
                        {p.targetRole}
                        {p.company ? ` · ${p.company}` : ''}
                        {p.packageLpa > 0 ? ` · ₹${p.packageLpa} LPA` : ''}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {p.skills.map((s) => (
                          <span
                            key={s}
                            className="rounded-full bg-[#d8ccf8]/60 px-2 py-0.5 text-[10px] font-semibold text-slate-800"
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-center text-xs">
                      <div className="rounded-xl bg-[#f1f4f6] px-3 py-1.5">
                        <div className="font-bold text-slate-900">{p.codingScore}</div>
                        <div className="text-[10px] text-slate-500">Coding</div>
                      </div>
                      <div className="rounded-xl bg-[#f1f4f6] px-3 py-1.5">
                        <div className="font-bold text-slate-900">{p.aptitudeScore}</div>
                        <div className="text-[10px] text-slate-500">Aptitude</div>
                      </div>
                      <div className="rounded-xl bg-[#f1f4f6] px-3 py-1.5">
                        <div className="font-bold text-slate-900">{p.communicationScore}</div>
                        <div className="text-[10px] text-slate-500">Comm</div>
                      </div>
                      <div className="rounded-xl bg-[#f8df72] px-3.5 py-1.5">
                        <div className="font-extrabold text-slate-900">{p.overallScore}%</div>
                        <div className="text-[10px] text-slate-700">Score</div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await hubApi.deletePlacement(p.id);
                          await loadAll();
                        }}
                        className="rounded-full p-2 text-rose-500 hover:bg-rose-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {subTab === 'hackathons' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase ${
                          ev.type === 'OPEN_SOURCE'
                            ? 'bg-[#cde7d8] text-emerald-950'
                            : 'bg-[#fde68a] text-amber-950'
                        }`}
                      >
                        {ev.type.replace('_', ' ')} · {ev.mode}
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await hubApi.toggleBookmark(ev.id);
                            await loadAll();
                          }}
                          className={`rounded-full p-1.5 ${
                            ev.bookmarked ? 'bg-[#f8df72] text-slate-900' : 'bg-slate-100 text-slate-400'
                          }`}
                          title="Bookmark"
                        >
                          <Bookmark className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await hubApi.deleteHackathon(ev.id);
                            await loadAll();
                          }}
                          className="rounded-full p-1.5 text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <h3 className="mt-3 text-base font-extrabold text-slate-950">{ev.title}</h3>
                    <p className="text-xs text-slate-500">
                      {ev.organizer} · {ev.location}
                    </p>
                    <p className="mt-2 text-xs text-slate-700">{ev.theme}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {ev.skills.map((s) => (
                        <span key={s} className="rounded-full bg-[#f1f4f6] px-2.5 py-0.5 text-[10px] font-semibold">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                    <div>
                      <strong>Date:</strong> {ev.eventDate}
                      {ev.prizePool ? ` · ${ev.prizePool}` : ''}
                    </div>
                    {ev.url && (
                      <a
                        href={ev.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-[#f8df72] px-3 py-1 font-bold text-slate-900"
                      >
                        Apply <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {subTab === 'startups' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {startups.map((st) => (
                <div
                  key={st.id}
                  className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="rounded-full bg-[#f9c6cf] px-3 py-1 text-[10px] font-bold uppercase text-slate-900">
                        {st.stage}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await hubApi.deleteStartup(st.id);
                          await loadAll();
                        }}
                        className="rounded-full p-1 text-rose-500 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <h3 className="mt-3 text-base font-extrabold text-slate-950">{st.title}</h3>
                    <div className="text-xs text-slate-500">
                      {st.founder} · {st.domain}
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-700">{st.summary}</p>
                  </div>
                  <div className="mt-4 space-y-1 rounded-2xl bg-[#f6f8fa] p-3 text-xs">
                    <div><strong>Funding target:</strong> {st.fundingTarget || 'TBD'}</div>
                    <div><strong>Source:</strong> {st.fundingSource || 'TBD'}</div>
                    <div><strong>Next milestone:</strong> {st.nextMilestone || 'TBD'}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {subTab === 'higher-ed' && (
            <div className="space-y-4">
              {paths.map((hp) => (
                <div
                  key={hp.id}
                  className="rounded-3xl border border-slate-200 bg-white p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="rounded-full bg-[#cde7d8] px-3 py-1 text-[10px] font-bold uppercase text-slate-900">
                        {hp.track.replace('_', ' ')}
                      </span>
                      <h3 className="mt-2 text-lg font-extrabold text-slate-950">{hp.title}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await hubApi.deleteHigherEd(hp.id);
                        await loadAll();
                      }}
                      className="rounded-full p-1.5 text-rose-500 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-2xl bg-[#f6f8fa] p-3">
                      <div className="font-bold text-slate-500">Exams &amp; Target</div>
                      <div className="mt-1 font-semibold text-slate-900">
                        {hp.exams.join(', ')} · {hp.targetScore}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[#f6f8fa] p-3">
                      <div className="font-bold text-slate-500">Timeline</div>
                      <div className="mt-1 text-slate-800">{hp.timeline}</div>
                    </div>
                    <div className="rounded-2xl bg-[#f6f8fa] p-3">
                      <div className="font-bold text-slate-500">Scholarships</div>
                      <div className="mt-1 text-slate-800">{hp.scholarships}</div>
                    </div>
                    <div className="rounded-2xl bg-[#f6f8fa] p-3">
                      <div className="font-bold text-slate-500">Target Universities</div>
                      <div className="mt-1 text-slate-800">{hp.topUniversities}</div>
                    </div>
                  </div>
                  {hp.notes && <p className="mt-3 text-xs text-slate-600">{hp.notes}</p>}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Add Modal (context-aware per active sub-tab) */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold uppercase text-slate-900">
                Add to {subTab.replace('-', ' ')}
              </h3>
              <button type="button" onClick={() => setShowAdd(false)} className="rounded-full p-1 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            {subTab === 'placements' && (
              <form onSubmit={submitPlacement} className="mt-4 grid grid-cols-2 gap-3 text-xs">
                <input required placeholder="Student Name" value={pForm.studentName} onChange={(e) => setPForm((p) => ({ ...p, studentName: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input required placeholder="Roll Number" value={pForm.rollNumber} onChange={(e) => setPForm((p) => ({ ...p, rollNumber: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2 font-mono uppercase" />
                <input type="number" min={0} max={100} placeholder="Coding" value={pForm.codingScore} onChange={(e) => setPForm((p) => ({ ...p, codingScore: Number(e.target.value) }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input type="number" min={0} max={100} placeholder="Aptitude" value={pForm.aptitudeScore} onChange={(e) => setPForm((p) => ({ ...p, aptitudeScore: Number(e.target.value) }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input type="number" min={0} max={100} placeholder="Communication" value={pForm.communicationScore} onChange={(e) => setPForm((p) => ({ ...p, communicationScore: Number(e.target.value) }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <select value={pForm.status} onChange={(e) => setPForm((p) => ({ ...p, status: e.target.value as PlacementDTO['status'] }))} className="rounded-xl border border-slate-300 px-3 py-2">
                  <option value="PREPARING">PREPARING</option>
                  <option value="READY">READY</option>
                  <option value="INTERVIEWING">INTERVIEWING</option>
                  <option value="PLACED">PLACED</option>
                </select>
                <input placeholder="Target Role" value={pForm.targetRole} onChange={(e) => setPForm((p) => ({ ...p, targetRole: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input placeholder="Company (optional)" value={pForm.company} onChange={(e) => setPForm((p) => ({ ...p, company: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input placeholder="Skills (comma separated)" value={pForm.skills} onChange={(e) => setPForm((p) => ({ ...p, skills: e.target.value }))} className="col-span-2 rounded-xl border border-slate-300 px-3 py-2" />
                <button type="submit" className="col-span-2 rounded-full bg-blue-500 py-2.5 font-semibold text-white">Save Student</button>
              </form>
            )}

            {subTab === 'hackathons' && (
              <form onSubmit={submitHackathon} className="mt-4 grid grid-cols-2 gap-3 text-xs">
                <input required placeholder="Event Title" value={hForm.title} onChange={(e) => setHForm((p) => ({ ...p, title: e.target.value }))} className="col-span-2 rounded-xl border border-slate-300 px-3 py-2" />
                <input required placeholder="Organizer" value={hForm.organizer} onChange={(e) => setHForm((p) => ({ ...p, organizer: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <select value={hForm.type} onChange={(e) => setHForm((p) => ({ ...p, type: e.target.value as HackathonDTO['type'] }))} className="rounded-xl border border-slate-300 px-3 py-2">
                  <option value="HACKATHON">HACKATHON</option>
                  <option value="OPEN_SOURCE">OPEN SOURCE</option>
                </select>
                <input required placeholder="Location" value={hForm.location} onChange={(e) => setHForm((p) => ({ ...p, location: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input required type="date" value={hForm.eventDate} onChange={(e) => setHForm((p) => ({ ...p, eventDate: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input placeholder="Prize / Stipend" value={hForm.prizePool} onChange={(e) => setHForm((p) => ({ ...p, prizePool: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input placeholder="Apply URL" value={hForm.url} onChange={(e) => setHForm((p) => ({ ...p, url: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input placeholder="Theme" value={hForm.theme} onChange={(e) => setHForm((p) => ({ ...p, theme: e.target.value }))} className="col-span-2 rounded-xl border border-slate-300 px-3 py-2" />
                <button type="submit" className="col-span-2 rounded-full bg-blue-500 py-2.5 font-semibold text-white">Save Event</button>
              </form>
            )}

            {subTab === 'startups' && (
              <form onSubmit={submitStartup} className="mt-4 grid grid-cols-2 gap-3 text-xs">
                <input required placeholder="Startup Idea Title" value={sForm.title} onChange={(e) => setSForm((p) => ({ ...p, title: e.target.value }))} className="col-span-2 rounded-xl border border-slate-300 px-3 py-2" />
                <input required placeholder="Founder / Team" value={sForm.founder} onChange={(e) => setSForm((p) => ({ ...p, founder: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input required placeholder="Domain" value={sForm.domain} onChange={(e) => setSForm((p) => ({ ...p, domain: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <select value={sForm.stage} onChange={(e) => setSForm((p) => ({ ...p, stage: e.target.value as StartupDTO['stage'] }))} className="rounded-xl border border-slate-300 px-3 py-2">
                  <option value="IDEA">IDEA</option>
                  <option value="PROTOTYPE">PROTOTYPE</option>
                  <option value="INCUBATED">INCUBATED</option>
                  <option value="FUNDED">FUNDED</option>
                </select>
                <input placeholder="Funding Target" value={sForm.fundingTarget} onChange={(e) => setSForm((p) => ({ ...p, fundingTarget: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input placeholder="Funding Source / Grant" value={sForm.fundingSource} onChange={(e) => setSForm((p) => ({ ...p, fundingSource: e.target.value }))} className="col-span-2 rounded-xl border border-slate-300 px-3 py-2" />
                <textarea rows={2} placeholder="Short pitch summary" value={sForm.summary} onChange={(e) => setSForm((p) => ({ ...p, summary: e.target.value }))} className="col-span-2 rounded-xl border border-slate-300 px-3 py-2" />
                <button type="submit" className="col-span-2 rounded-full bg-blue-500 py-2.5 font-semibold text-white">Save Startup Idea</button>
              </form>
            )}

            {subTab === 'higher-ed' && (
              <form onSubmit={submitHigherEd} className="mt-4 grid grid-cols-2 gap-3 text-xs">
                <input required placeholder="Pathway Title" value={eForm.title} onChange={(e) => setEForm((p) => ({ ...p, title: e.target.value }))} className="col-span-2 rounded-xl border border-slate-300 px-3 py-2" />
                <select value={eForm.track} onChange={(e) => setEForm((p) => ({ ...p, track: e.target.value as HigherEdDTO['track'] }))} className="rounded-xl border border-slate-300 px-3 py-2">
                  <option value="MS_ABROAD">MS ABROAD</option>
                  <option value="MTECH_GATE">MTECH GATE</option>
                  <option value="MBA">MBA</option>
                  <option value="PHD">PHD</option>
                  <option value="FELLOWSHIP">FELLOWSHIP</option>
                </select>
                <input placeholder="Exams (comma sep)" value={eForm.exams} onChange={(e) => setEForm((p) => ({ ...p, exams: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input placeholder="Target Score" value={eForm.targetScore} onChange={(e) => setEForm((p) => ({ ...p, targetScore: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input placeholder="Timeline" value={eForm.timeline} onChange={(e) => setEForm((p) => ({ ...p, timeline: e.target.value }))} className="rounded-xl border border-slate-300 px-3 py-2" />
                <input placeholder="Scholarships" value={eForm.scholarships} onChange={(e) => setEForm((p) => ({ ...p, scholarships: e.target.value }))} className="col-span-2 rounded-xl border border-slate-300 px-3 py-2" />
                <input placeholder="Top Universities" value={eForm.topUniversities} onChange={(e) => setEForm((p) => ({ ...p, topUniversities: e.target.value }))} className="col-span-2 rounded-xl border border-slate-300 px-3 py-2" />
                <button type="submit" className="col-span-2 rounded-full bg-blue-500 py-2.5 font-semibold text-white">Save Pathway</button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
