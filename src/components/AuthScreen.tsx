import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, AlertCircle, Info } from 'lucide-react';
import { api, ApiClientError, type AuthUser } from '../api/client';
import type { UserRole } from '@shared/types';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: {
            client_id: string;
            callback: (response: { credential: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: Record<string, unknown>
          ) => void;
        };
      };
    };
  }
}

interface AuthScreenProps {
  onAuthenticated: (user: AuthUser) => void;
  dbMode?: string;
  dbConnected?: boolean;
}

const ROLE_PROFILES: Array<{
  role: UserRole;
  label: string;
  heading: string;
  summary: string;
  defaultEmail: string;
  capabilities: string[];
}> = [
  {
    role: 'AUTHOR',
    label: 'Author',
    heading: 'Course Author',
    summary:
      'Create working drafts, edit courses and prerequisites, simulate removals, and submit change proposals.',
    defaultEmail: 'author@curriculumos.edu',
    capabilities: [
      'Edit draft snapshots and prerequisite links',
      'Run downstream course-removal impact simulations',
      'Submit proposals for committee review',
    ],
  },
  {
    role: 'REVIEWER',
    label: 'Reviewer',
    heading: 'Curriculum Reviewer',
    summary:
      'Audit structural changes, verify SHA-256 snapshot hashes, and approve or reject submitted proposals.',
    defaultEmail: 'reviewer@curriculumos.edu',
    capabilities: [
      'Inspect introduced vs. pre-existing violations',
      'Approve clean proposals to mint immutable snapshots',
      'Reject proposals with recorded review rationale',
    ],
  },
  {
    role: 'ADMIN',
    label: 'Admin',
    heading: 'Program Administrator',
    summary:
      'Manage user roles, oversee degree programs, audit logs, and govern override approvals when required.',
    defaultEmail: 'admin@curriculumos.edu',
    capabilities: [
      'Manage Author, Reviewer, and Admin permissions',
      'Oversee all programs, snapshots, and audit entries',
      'Approve documented emergency overrides',
    ],
  },
];

export function AuthScreen({
  onAuthenticated,
  dbMode,
  dbConnected,
}: AuthScreenProps) {
  const [selectedRole, setSelectedRole] = useState<UserRole>('AUTHOR');
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('author@curriculumos.edu');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleNotice, setGoogleNotice] = useState<string | null>(null);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [googleReady, setGoogleReady] = useState(false);
  const googleButtonRef = useRef<HTMLDivElement | null>(null);

  const profile =
    ROLE_PROFILES.find((r) => r.role === selectedRole) ?? ROLE_PROFILES[0];

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const cfg = await api.authConfig();
        if (!active) return;
        const resolvedId =
          cfg.googleClientId ||
          (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ||
          null;
        if (cfg.googleEnabled && resolvedId) {
          setGoogleClientId(resolvedId);
        } else {
          setGoogleClientId(null);
        }
      } catch {
        if (active) setGoogleClientId(null);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!googleClientId) return;

    const initGoogleButton = () => {
      if (!window.google?.accounts?.id || !googleButtonRef.current) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response) => {
          setError(null);
          setGoogleNotice(null);
          setSubmitting(true);
          try {
            const res = await api.googleLogin(response.credential);
            onAuthenticated(res.user);
          } catch (err) {
            setError(
              err instanceof ApiClientError
                ? err.message
                : 'Google sign-in failed. Please try again.'
            );
          } finally {
            setSubmitting(false);
          }
        },
      });
      googleButtonRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleButtonRef.current, {
        theme: 'outline',
        size: 'large',
        width: Math.min(368, Math.max(240, googleButtonRef.current.clientWidth || 340)),
        text: 'continue_with',
        shape: 'rectangular',
      });
      setGoogleReady(true);
    };

    const existingScript = document.querySelector(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existingScript) {
      if (window.google?.accounts?.id) {
        initGoogleButton();
      } else {
        existingScript.addEventListener('load', initGoogleButton, { once: true });
      }
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGoogleButton;
    script.onerror = () => {
      setGoogleNotice(
        'Could not load Google Sign-In script. Check your internet connection or disable script blockers, or sign in with email.'
      );
    };
    document.head.appendChild(script);
  }, [googleClientId, onAuthenticated]);

  function handleRoleSelect(role: UserRole) {
    setSelectedRole(role);
    setError(null);
    setGoogleNotice(null);
    if (mode === 'login') {
      const next = ROLE_PROFILES.find((r) => r.role === role);
      if (next) setEmail(next.defaultEmail);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setGoogleNotice(null);
    setSubmitting(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register(name, email, password);
      onAuthenticated(res.user);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to reach the authentication server.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const dbLabel =
    dbMode === 'atlas'
      ? 'MongoDB Atlas connected'
      : dbMode === 'in-memory'
        ? 'Local in-memory DB'
        : dbConnected
          ? 'MongoDB connected'
          : 'Checking database…';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Minimal top bar — clean wordmark, no cluttered logos */}
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <span className="text-sm font-bold tracking-[0.14em] text-slate-900">
          CURRICULUM OS
        </span>
        <span className="inline-flex items-center gap-2 text-xs text-slate-500">
          <span
            className={`h-2 w-2 rounded-full ${
              dbConnected ? 'bg-emerald-500' : 'bg-amber-400'
            }`}
          />
          {dbLabel}
        </span>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-6 pb-16 pt-4 lg:grid-cols-12 lg:pt-10">
        {/* Left column: Role-tailored plain-English context */}
        <section className="space-y-6 lg:col-span-6">
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600">
              {mode === 'login'
                ? `${profile.label} Workspace`
                : 'New Author Account'}
            </p>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              {mode === 'login'
                ? `Sign in as ${profile.heading}`
                : 'Manage degree curricula with confidence'}
            </h1>
            <p className="max-w-lg text-[15px] leading-relaxed text-slate-600">
              {mode === 'login'
                ? profile.summary
                : 'Create an account to draft curriculum changes, inspect prerequisite dependencies, and collaborate with academic reviewers.'}
            </p>
          </div>

          <div className="max-w-md border-t border-slate-200 pt-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              What you can do here
            </p>
            <ul className="mt-3 space-y-2.5 text-sm text-slate-700">
              {profile.capabilities.map((cap) => (
                <li key={cap} className="flex items-start gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>
          </div>

          <p className="text-xs text-slate-500">
            Access permissions are verified on the server from your account
            record in MongoDB Atlas.
          </p>
        </section>

        {/* Right column: Clean focused sign-in card */}
        <section className="lg:col-span-6">
          <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
            {/* Role-specific selector */}
            <div className="mb-6">
              <span className="block text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Select your role
              </span>
              <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                {ROLE_PROFILES.map((item) => {
                  const active = selectedRole === item.role;
                  return (
                    <button
                      key={item.role}
                      type="button"
                      onClick={() => handleRoleSelect(item.role)}
                      className={`rounded-lg py-2 text-xs font-semibold transition ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-baseline justify-between">
              <h2 className="text-xl font-semibold text-slate-950">
                {mode === 'login' ? 'Sign in' : 'Create account'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'login' ? 'register' : 'login');
                  setError(null);
                  setGoogleNotice(null);
                  if (mode === 'login') setEmail('');
                  else setEmail(profile.defaultEmail);
                }}
                className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
              >
                {mode === 'login' ? 'Create account' : 'Back to sign in'}
              </button>
            </div>

            {error && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {googleNotice && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                <span>{googleNotice}</span>
              </div>
            )}

            {/* Google Sign-In */}
            <div className="mt-5">
              {googleClientId ? (
                <div className="flex flex-col items-center">
                  <div
                    ref={googleButtonRef}
                    className={`flex w-full justify-center ${
                      googleReady ? '' : 'hidden'
                    }`}
                  />
                  {!googleReady && (
                    <div className="w-full rounded-lg border border-slate-200 py-2.5 text-center text-xs text-slate-500">
                      Loading Google Sign-In…
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setGoogleNotice(
                      'Google Sign-In is ready to activate: add GOOGLE_CLIENT_ID and VITE_GOOGLE_CLIENT_ID in .env (from Google Cloud Console -> OAuth 2.0 Web Client ID) and restart the server.'
                    )
                  }
                  className="inline-flex w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4"
                    aria-hidden="true"
                  >
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                    />
                  </svg>
                  Continue with Google
                </button>
              )}
            </div>

            <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-slate-400">
              <div className="h-px flex-1 bg-slate-200" />
              <span>or use email</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Full name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Dr. Ada Lovelace"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none ring-indigo-500/20 focus:border-indigo-600 focus:ring-4"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Email address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@university.edu"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none ring-indigo-500/20 focus:border-indigo-600 focus:ring-4"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'register' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'register'
                        ? 'At least 8 characters'
                        : 'Enter your password'
                    }
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 outline-none ring-indigo-500/20 focus:border-indigo-600 focus:ring-4"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting
                  ? 'Signing in…'
                  : mode === 'login'
                    ? `Sign in as ${profile.label}`
                    : 'Create Author Account'}
              </button>
            </form>

            {mode === 'login' && (
              <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-500">
                Seeded demo credentials for{' '}
                <span className="font-mono text-slate-700">
                  {profile.defaultEmail}
                </span>{' '}
                are stored in your local <code className="font-mono">.env</code>{' '}
                file.
              </p>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
