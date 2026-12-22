import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Hexagon } from 'lucide-react';
import ModeBanner from '../components/ModeBanner';
import { useAuth } from '../lib/auth';
import { APP_INITIALS, APP_NAME } from '../lib/brand';
import { useSampleData } from '../lib/appMode';

export default function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();

  const [companyDb, setCompanyDb] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const sample = useSampleData();

  // Sample data: fill the form so visitors only have to press Login.
  useEffect(() => {
    if (!sample) return;
    setCompanyDb((v) => v || 'SAMPLE');
    setUsername((v) => v || 'guest');
    setPassword((v) => v || 'guest');
  }, [sample]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!username || !password || !companyDb) return;
    setSubmitting(true);
    // The backend authenticates every request with a single shared
    // development bearer token (see .env's VITE_DEV_BEARER_TOKEN). These
    // fields are captured for the session/UI and ready to wire to a real
    // SSO/CompanyDB login endpoint later.
    window.setTimeout(() => {
      signIn({ username, companyDb, role: 'MANAGEMENT' });
      navigate('/app/sales', { replace: true });
    }, 450);
  }

  return (
    <div className="flex min-h-screen flex-col bg-surface-muted">
      <ModeBanner />
      <div className="flex flex-1">
      {/* Form panel */}
      <div className="flex w-full items-center justify-center px-6 py-12 lg:w-1/2">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-base font-bold text-white">
              {APP_INITIALS}
            </div>
            <div>
              <p className="text-sm font-semibold text-ink-900">{APP_NAME}</p>
              <p className="text-xs text-ink-500">Operations Workspace</p>
            </div>
          </div>

          <h1 className="text-2xl font-semibold text-ink-900">Welcome back</h1>
          <p className="mt-1 text-sm text-ink-500">Sign in to {APP_NAME}</p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-ink-700">Company DB</label>
              <input
                value={companyDb}
                onChange={(e) => setCompanyDb(e.target.value)}
                placeholder="e.g. SBO_COMPANY"
                className="w-full rounded-xl border border-ink-300/60 bg-surface px-3.5 py-2.5 text-sm text-ink-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-ink-700">Username</label>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. jsmith"
                autoComplete="username"
                className="w-full rounded-xl border border-ink-300/60 bg-surface px-3.5 py-2.5 text-sm text-ink-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-ink-700">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-ink-300/60 bg-surface px-3.5 py-2.5 pr-10 text-sm text-ink-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-500"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-brand-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
            >
              {submitting ? 'Signing in…' : 'Login'}
            </button>
            <p className="text-center text-sm">
              <a href="#" className="text-brand-600 hover:underline">
                Forgot password?
              </a>
            </p>
          </form>

          <p className="mt-8 text-xs leading-relaxed text-ink-500">
            {sample
              ? 'The form is already filled in. Any name and password will work.'
              : 'Development build: sign-in is not checked yet. The app uses one shared access token, not per-user accounts.'}
          </p>
        </div>
      </div>

      {/* Brand panel */}
      <div className="relative hidden w-1/2 items-center justify-center overflow-hidden bg-gradient-to-br from-brand-700 via-brand-600 to-brand-900 lg:flex">
        <div className="absolute -left-20 -top-20 h-72 w-72 rounded-full bg-white/5" />
        <div className="absolute -bottom-24 -right-10 h-96 w-96 rounded-full bg-white/5" />
        <div className="relative max-w-sm px-8 text-center text-white">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10">
            <Hexagon size={30} strokeWidth={1.5} />
          </div>
          <h2 className="text-2xl font-semibold">{APP_NAME}</h2>
          <p className="mt-3 text-sm leading-relaxed text-white/80">
            Craftsmanship in every stitch. One workspace for production, sourcing and quality across
            every plant.
          </p>
        </div>
      </div>
      </div>
    </div>
  );
}
