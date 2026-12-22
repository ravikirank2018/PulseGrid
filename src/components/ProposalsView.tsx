import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  GitPullRequest,
  Plus,
  XCircle,
  Ban,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import type {
  CourseNode,
  ProposalOperation,
  SnapshotSummaryDTO,
} from '@shared/types';
import {
  api,
  ApiClientError,
  type AuthUser,
  type ProposalDTO,
} from '../api/client';

interface ProposalsViewProps {
  programId: string;
  currentUser: AuthUser;
  snapshots: SnapshotSummaryDTO[];
  activeCourses: CourseNode[];
  proposals: ProposalDTO[];
  onRefresh: () => void;
  onToast: (tone: 'success' | 'error' | 'warning', text: string) => void;
}

export function ProposalsView({
  currentUser,
  snapshots,
  activeCourses,
  proposals,
  onRefresh,
  onToast,
}: ProposalsViewProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [baseSnapshotId, setBaseSnapshotId] = useState(snapshots[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [rationale, setRationale] = useState('');
  const [opKind, setOpKind] = useState<'ADD_COURSE' | 'REMOVE_COURSE' | 'ADD_EDGE'>(
    'ADD_COURSE'
  );
  const [courseCode, setCourseCode] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [courseCredits, setCourseCredits] = useState(3);
  const [courseSemester, setCourseSemester] = useState(5);
  const [courseCategory, setCourseCategory] =
    useState<CourseNode['category']>('ELECTIVE');
  const [courseDept, setCourseDept] = useState('Computer Science');
  const [courseImageUrl, setCourseImageUrl] = useState('');
  const [prereqCode, setPrereqCode] = useState('');
  const [targetCode, setTargetCode] = useState('');
  const [creating, setCreating] = useState(false);

  const [reviewComment, setReviewComment] = useState<Record<string, string>>({});
  const [overrideReason, setOverrideReason] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const canReview =
    currentUser.role === 'REVIEWER' || currentUser.role === 'ADMIN';

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    const targetSnap = baseSnapshotId || snapshots[0]?.id;
    if (!targetSnap) {
      onToast('warning', 'Create a curriculum snapshot first.');
      return;
    }

    let operations: ProposalOperation[] = [];
    if (opKind === 'ADD_COURSE') {
      operations = [
        {
          kind: 'ADD_COURSE',
          course: {
            code: courseCode.trim().toUpperCase(),
            title: courseTitle.trim(),
            credits: Number(courseCredits),
            semester: Number(courseSemester),
            category: courseCategory,
            department: courseDept.trim(),
            imageUrl: courseImageUrl.trim(),
          },
        },
      ];
    } else if (opKind === 'REMOVE_COURSE') {
      operations = [
        {
          kind: 'REMOVE_COURSE',
          code: courseCode.trim().toUpperCase(),
        },
      ];
    } else {
      operations = [
        {
          kind: 'ADD_EDGE',
          edge: {
            prerequisiteCode: prereqCode.trim().toUpperCase(),
            courseCode: targetCode.trim().toUpperCase(),
            type: 'PREREQUISITE',
          },
        },
      ];
    }

    setCreating(true);
    try {
      await api.createProposal({
        baseSnapshotId: targetSnap,
        title: title.trim(),
        rationale: rationale.trim(),
        operations,
        submitForReview: true,
      });
      onToast('success', 'Change proposal submitted for review.');
      setShowCreate(false);
      setTitle('');
      setRationale('');
      setCourseCode('');
      setCourseTitle('');
      setCourseImageUrl('');
      setPrereqCode('');
      setTargetCode('');
      onRefresh();
    } catch (err) {
      onToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Failed to submit proposal.'
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleApprove(p: ProposalDTO) {
    setBusyId(p.id);
    try {
      const res = await api.approveProposal(p.id, {
        expectedRevision: p.revision,
        comment: reviewComment[p.id] ?? '',
        overrideReason: overrideReason[p.id] ?? '',
      });
      onToast(
        'success',
        `Approved! Immutable snapshot v${res.proposal.resultingVersionNumber} created.`
      );
      onRefresh();
    } catch (err) {
      onToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Approval failed.'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(p: ProposalDTO) {
    setBusyId(p.id);
    try {
      await api.rejectProposal(p.id, {
        expectedRevision: p.revision,
        comment: reviewComment[p.id] ?? '',
      });
      onToast('success', 'Proposal rejected and logged to audit trail.');
      onRefresh();
    } catch (err) {
      onToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Rejection failed.'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleWithdraw(p: ProposalDTO) {
    setBusyId(p.id);
    try {
      await api.withdrawProposal(p.id);
      onToast('success', 'Proposal withdrawn.');
      onRefresh();
    } catch (err) {
      onToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Withdraw failed.'
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Change Proposals &amp; Governance Queue
          </h3>
          <p className="text-xs text-slate-500">
            Separation of duties enforced: authors cannot approve their own
            proposals. Approvals mint new immutable SHA-256 snapshots.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!baseSnapshotId && snapshots[0]?.id) {
              setBaseSnapshotId(snapshots[0].id);
            }
            setShowCreate((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-3.5 w-3.5" />
          New Proposal
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-indigo-200 bg-white p-5 shadow-xs"
        >
          <h4 className="text-sm font-semibold text-slate-900">
            Draft &amp; Submit Change Proposal
          </h4>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Base Snapshot
              </label>
              <select
                value={baseSnapshotId || snapshots[0]?.id || ''}
                onChange={(e) => setBaseSnapshotId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {snapshots.map((s) => (
                  <option key={s.id} value={s.id}>
                    v{s.versionNumber} — {s.label} ({s.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Operation Type
              </label>
              <select
                value={opKind}
                onChange={(e) =>
                  setOpKind(
                    e.target.value as 'ADD_COURSE' | 'REMOVE_COURSE' | 'ADD_EDGE'
                  )
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="ADD_COURSE">Add Course</option>
                <option value="REMOVE_COURSE">Remove Course</option>
                <option value="ADD_EDGE">Add Prerequisite Edge</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700">
                Proposal Title
              </label>
              <input
                type="text"
                required
                minLength={3}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Introduce Quantum Computing Elective"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700">
                Rationale
              </label>
              <textarea
                required
                minLength={5}
                rows={2}
                value={rationale}
                onChange={(e) => setRationale(e.target.value)}
                placeholder="Explain accreditation, pedagogy, or industry rationale…"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            {opKind === 'ADD_COURSE' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Course Code
                  </label>
                  <input
                    required
                    value={courseCode}
                    onChange={(e) => setCourseCode(e.target.value)}
                    placeholder="CS410"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Course Title
                  </label>
                  <input
                    required
                    value={courseTitle}
                    onChange={(e) => setCourseTitle(e.target.value)}
                    placeholder="Quantum Computing"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Credits
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={courseCredits}
                      onChange={(e) => setCourseCredits(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Semester
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={courseSemester}
                      onChange={(e) => setCourseSemester(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Category
                    </label>
                    <select
                      value={courseCategory}
                      onChange={(e) =>
                        setCourseCategory(e.target.value as CourseNode['category'])
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-xs"
                    >
                      <option value="CORE">CORE</option>
                      <option value="ELECTIVE">ELECTIVE</option>
                      <option value="FOUNDATION">FOUNDATION</option>
                      <option value="CAPSTONE">CAPSTONE</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Department
                  </label>
                  <input
                    required
                    value={courseDept}
                    onChange={(e) => setCourseDept(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Course Image URL (optional)
                  </label>
                  <input
                    type="url"
                    value={courseImageUrl}
                    onChange={(e) => setCourseImageUrl(e.target.value)}
                    placeholder="https://example.edu/images/course.jpg"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </>
            )}

            {opKind === 'REMOVE_COURSE' && (
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  Course to Remove
                </label>
                <select
                  required
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                >
                  <option value="">Select course…</option>
                  {activeCourses.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {opKind === 'ADD_EDGE' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Prerequisite Course
                  </label>
                  <select
                    required
                    value={prereqCode}
                    onChange={(e) => setPrereqCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                  >
                    <option value="">Select prerequisite…</option>
                    {activeCourses.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} (S{c.semester})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Dependent Course
                  </label>
                  <select
                    required
                    value={targetCode}
                    onChange={(e) => setTargetCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                  >
                    <option value="">Select dependent…</option>
                    {activeCourses.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} (S{c.semester})
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {creating ? 'Submitting…' : 'Submit Proposal'}
            </button>
          </div>
        </form>
      )}

      {proposals.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <GitPullRequest className="h-10 w-10 text-slate-300" />
          <h4 className="mt-3 text-sm font-semibold text-slate-800">
            No change proposals yet
          </h4>
          <p className="mt-1 text-xs text-slate-500">
            Submit a proposal above or from the Impact Simulator to start a
            governed review.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {proposals.map((p) => {
            const isCreator = p.createdBy?.id === currentUser.id;
            const statusTone =
              p.status === 'APPROVED'
                ? 'bg-emerald-100 text-emerald-800'
                : p.status === 'REJECTED'
                  ? 'bg-rose-100 text-rose-800'
                  : p.status === 'WITHDRAWN'
                    ? 'bg-slate-200 text-slate-700'
                    : 'bg-indigo-100 text-indigo-800';

            return (
              <div
                key={p.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ${statusTone}`}
                      >
                        {p.status}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        rev {p.revision} · base v{p.preview?.baseVersionNumber ?? '?'}
                      </span>
                      {p.preview?.staleBaseline && p.status === 'IN_REVIEW' && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          <AlertTriangle className="h-3 w-3" />
                          Stale baseline
                        </span>
                      )}
                    </div>
                    <h4 className="mt-1.5 text-sm font-semibold text-slate-900">
                      {p.title}
                    </h4>
                    <p className="mt-1 text-xs text-slate-600">{p.rationale}</p>
                    <div className="mt-2 text-[11px] text-slate-500">
                      Authored by{' '}
                      <strong className="text-slate-700">
                        {p.createdBy?.name ?? 'Unknown'}
                      </strong>{' '}
                      ({p.createdBy?.role})
                      {p.reviewedBy && (
                        <>
                          {' '}
                          · Reviewed by{' '}
                          <strong className="text-slate-700">
                            {p.reviewedBy.name}
                          </strong>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Delta attribution pills */}
                  {p.preview && (
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-center">
                        <div className="font-bold text-rose-800">
                          {p.preview.introducedErrorsCount}
                        </div>
                        <div className="text-[10px] text-rose-700">
                          New Errors
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-center">
                        <div className="font-bold text-slate-800">
                          {p.preview.preExistingErrorsCount +
                            p.preview.preExistingWarningsCount}
                        </div>
                        <div className="text-[10px] text-slate-600">
                          Pre-Existing
                        </div>
                      </div>
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-center">
                        <div className="font-bold text-emerald-800">
                          {p.preview.resolvedCount}
                        </div>
                        <div className="text-[10px] text-emerald-700">
                          Resolved
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Operations list */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {p.operations.map((op, i) => (
                    <span
                      key={i}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-700"
                    >
                      {op.kind === 'ADD_COURSE' &&
                        `+ COURSE ${op.course.code} (${op.course.title})`}
                      {op.kind === 'REMOVE_COURSE' && `- COURSE ${op.code}`}
                      {op.kind === 'UPDATE_COURSE' && `~ COURSE ${op.code}`}
                      {op.kind === 'ADD_EDGE' &&
                        `+ EDGE ${op.edge.prerequisiteCode} -> ${op.edge.courseCode}`}
                      {op.kind === 'REMOVE_EDGE' &&
                        `- EDGE ${op.prerequisiteCode} -> ${op.courseCode}`}
                    </span>
                  ))}
                </div>

                {p.reviewComment && (
                  <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <strong>Review comment:</strong> {p.reviewComment}
                  </div>
                )}

                {p.status === 'IN_REVIEW' && (
                  <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                    {canReview && (
                      <>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <input
                            type="text"
                            placeholder="Review comment (required to reject, min 5 chars)"
                            value={reviewComment[p.id] ?? ''}
                            onChange={(e) =>
                              setReviewComment((prev) => ({
                                ...prev,
                                [p.id]: e.target.value,
                              }))
                            }
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                          />
                          {(p.preview?.introducedErrorsCount ?? 0) > 0 &&
                            currentUser.role === 'ADMIN' && (
                              <input
                                type="text"
                                placeholder="ADMIN override reason (min 10 chars)"
                                value={overrideReason[p.id] ?? ''}
                                onChange={(e) =>
                                  setOverrideReason((prev) => ({
                                    ...prev,
                                    [p.id]: e.target.value,
                                  }))
                                }
                                className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs"
                              />
                            )}
                        </div>
                        {isCreator && (
                          <div className="flex items-center gap-1.5 text-[11px] text-amber-700">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Separation of duties: you authored this proposal, so
                            another reviewer must approve it.
                          </div>
                        )}
                      </>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      {canReview && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === p.id}
                            onClick={() => handleApprove(p)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve &amp; Snapshot
                          </button>
                          <button
                            type="button"
                            disabled={busyId === p.id}
                            onClick={() => handleReject(p)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </>
                      )}
                      {(isCreator || currentUser.role === 'ADMIN') && (
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => handleWithdraw(p)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Withdraw
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
