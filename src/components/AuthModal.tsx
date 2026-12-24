import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { signInWithGoogle, signInWithUsername, signUpWithUsername } from '../services/firebase';

interface AuthModalProps {
  dismissible?: boolean;
  onClose?: () => void;
  onSuccess: () => void;
}

export function AuthModal({ dismissible = true, onClose, onSuccess }: AuthModalProps) {
  const [tab, setTab] = useState<'login' | 'signup'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const friendlyError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('invalid-username')) {
      return 'Username must be 3–20 characters using only letters, numbers, underscores, or hyphens.';
    }
    if (msg.includes('operation-not-allowed')) {
      return 'Username/Password sign-in is not yet enabled in the Firebase Console. Use Google Sign-In now, or enable Email/Password under Firebase Authentication → Sign-in method.';
    }
    if (msg.includes('invalid-credential') || msg.includes('wrong-password') || msg.includes('user-not-found')) {
      return 'Invalid username or password.';
    }
    if (msg.includes('email-already-in-use')) {
      return 'That username is already taken. Try signing in or pick another username.';
    }
    if (msg.includes('weak-password')) {
      return 'Password must be at least 6 characters.';
    }
    if (msg.includes('popup-closed-by-user')) {
      return 'Google sign-in popup was closed before completing.';
    }
    if (msg.includes('unauthorized-domain')) {
      return 'This domain is not authorized in Firebase Authentication → Settings → Authorized domains.';
    }
    return 'Sign-in failed. Please check your username and password and try again.';
  };

  const handleGoogle = async () => {
    setError('');
    setBusy(true);
    try {
      await signInWithGoogle();
      onSuccess();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const clean = username.trim();
    if (!/^[a-zA-Z0-9_-]{3,20}$/.test(clean)) {
      setError('Username must be 3–20 characters (letters, numbers, _ or -).');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      if (tab === 'signup') {
        await signUpWithUsername(clean, password);
      } else {
        await signInWithUsername(clean, password);
      }
      onSuccess();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/88 p-4">
      <div className="w-full max-w-md rounded-xl border border-white/15 bg-[#0f172a] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h2 className="font-display text-3xl font-extrabold text-white">Blockfront Account</h2>
            <p className="text-xs text-slate-400">Sign in with your username and password or Google.</p>
          </div>
          {dismissible && onClose && (
            <button
              onClick={onClose}
              aria-label="Close sign in dialog"
              className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <button
          onClick={handleGoogle}
          disabled={busy}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-md bg-white px-4 py-2.5 text-sm font-bold text-slate-900 hover:bg-slate-200 disabled:opacity-60"
        >
          Continue with Google
        </button>

        <div className="my-4 flex items-center gap-3 text-xs text-slate-500">
          <div className="h-px flex-1 bg-white/10" />
          <span>or use username &amp; password</span>
          <div className="h-px flex-1 bg-white/10" />
        </div>

        <div className="mb-4 flex rounded-md border border-white/10 bg-[#111827] p-1">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError('');
            }}
            className={`flex-1 rounded py-1.5 text-xs font-semibold transition-colors ${
              tab === 'login' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('signup');
              setError('');
            }}
            className={`flex-1 rounded py-1.5 text-xs font-semibold transition-colors ${
              tab === 'signup' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Username</label>
            <input
              type="text"
              autoComplete="username"
              maxLength={20}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. Striker_09"
              className="w-full rounded-md border border-white/15 bg-[#111827] px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Password</label>
            <input
              type="password"
              autoComplete={tab === 'signup' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full rounded-md border border-white/15 bg-[#111827] px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
            />
          </div>

          {error && (
            <div className="rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-md bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
          >
            {busy ? 'Please wait...' : tab === 'signup' ? 'Create Account' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
