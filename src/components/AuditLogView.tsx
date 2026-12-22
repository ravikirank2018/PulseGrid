import { useEffect, useState } from 'react';
import { History, RefreshCw } from 'lucide-react';
import { api, ApiClientError, type AuditLogDTO } from '../api/client';

interface AuditLogViewProps {
  programId?: string;
  onToast: (tone: 'success' | 'error' | 'warning', text: string) => void;
}

export function AuditLogView({ programId, onToast }: AuditLogViewProps) {
  const [logs, setLogs] = useState<AuditLogDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState('');
  const [scopeAll, setScopeAll] = useState(false);

  async function loadLogs() {
    setLoading(true);
    try {
      const res = await api.listAudit({
        programId: scopeAll ? undefined : programId,
        action: actionFilter || undefined,
        limit: 150,
      });
      setLogs(res.logs);
    } catch (err) {
      onToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Failed to load audit log.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [programId, actionFilter, scopeAll]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-slate-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Append-Only Audit Trail ({logs.length})
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
          >
            <option value="">All actions</option>
            <option value="SNAPSHOT_APPROVED">SNAPSHOT_APPROVED</option>
            <option value="SNAPSHOT_DRAFT_CREATED">SNAPSHOT_DRAFT_CREATED</option>
            <option value="SNAPSHOT_DRAFT_UPDATED">SNAPSHOT_DRAFT_UPDATED</option>
            <option value="PROPOSAL_CREATED">PROPOSAL_CREATED</option>
            <option value="PROPOSAL_APPROVED">PROPOSAL_APPROVED</option>
            <option value="PROPOSAL_REJECTED">PROPOSAL_REJECTED</option>
            <option value="PROPOSAL_WITHDRAWN">PROPOSAL_WITHDRAWN</option>
            <option value="PROGRAM_CREATED">PROGRAM_CREATED</option>
            <option value="USER_ROLE_UPDATED">USER_ROLE_UPDATED</option>
            <option value="USER_LOGIN">USER_LOGIN</option>
          </select>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={scopeAll}
              onChange={(e) => setScopeAll(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            All programs
          </label>
          <button
            type="button"
            onClick={() => void loadLogs()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500">
          Loading immutable audit entries…
        </div>
      ) : logs.length === 0 ? (
        <div className="p-10 text-center text-xs text-slate-400">
          No audit entries match the current filter.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">Entity</th>
                <th className="px-4 py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id} className="align-top hover:bg-slate-50/50">
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-500">
                    {new Date(l.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-800">
                      {l.action}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-900">{l.actorName}</div>
                    <div className="text-[11px] text-slate-500">
                      {l.actorEmail} · {l.actorRole}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600">
                    {l.entityType}
                    <div className="text-[10px] text-slate-400">
                      {l.entityId.slice(0, 10)}…
                    </div>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[10px] text-slate-600">
                    <pre className="max-w-sm whitespace-pre-wrap break-all">
                      {JSON.stringify(l.details, null, 2)}
                    </pre>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
