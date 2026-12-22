import { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import type { UserRole } from '@shared/types';
import { api, ApiClientError, type AuthUser } from '../api/client';

interface UsersAdminViewProps {
  onToast: (tone: 'success' | 'error' | 'warning', text: string) => void;
}

export function UsersAdminView({ onToast }: UsersAdminViewProps) {
  const [users, setUsers] = useState<
    Array<AuthUser & { createdAt: string; updatedAt: string }>
  >([]);
  const [loading, setLoading] = useState(true);

  async function loadUsers() {
    setLoading(true);
    try {
      const res = await api.listUsers();
      setUsers(res.users);
    } catch (err) {
      onToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Failed to load users.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function changeRole(userId: string, role: UserRole) {
    try {
      await api.updateUserRole(userId, role);
      onToast('success', `Updated role to ${role}.`);
      await loadUsers();
    } catch (err) {
      onToast(
        'error',
        err instanceof ApiClientError ? err.message : 'Role update failed.'
      );
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
        <Shield className="h-4 w-4 text-indigo-600" />
        <h3 className="text-sm font-semibold text-slate-900">
          User Roles &amp; Access Control
        </h3>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500">
          Loading accounts…
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Email</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-900">
                    {u.name}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-600">
                    {u.email}
                  </td>
                  <td className="px-4 py-2.5">
                    <select
                      value={u.role}
                      onChange={(e) =>
                        void changeRole(u.id, e.target.value as UserRole)
                      }
                      className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium"
                    >
                      <option value="AUTHOR">AUTHOR</option>
                      <option value="REVIEWER">REVIEWER</option>
                      <option value="ADMIN">ADMIN</option>
                    </select>
                  </td>
                  <td className="px-4 py-2.5 text-slate-500">
                    {new Date(u.createdAt).toLocaleDateString()}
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
