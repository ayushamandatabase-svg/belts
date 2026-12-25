import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';

export function LoginScreen() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setBusy(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed. Please try again.';
      setError(msg.includes('popup-closed') ? 'Sign-in window was closed.' : msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-between p-5 sm:p-8">
      <div className="max-w-md w-full mx-auto pt-8 sm:pt-16 flex-1 flex flex-col justify-center">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
          {/* Geometric brand emblem (clean inline SVG, no external image deps) */}
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-slate-900 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 36 36" className="w-7 h-7" fill="none" aria-hidden="true">
                <circle cx="11" cy="21" r="6" stroke="#ffffff" strokeWidth="2.5" />
                <circle cx="25" cy="14" r="4.5" stroke="#60a5fa" strokeWidth="2.5" />
                <path d="M8.5 15.5L23 9.8M13.8 26.2L27.2 18" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900 leading-tight">
                MD SALES CORPORATION
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                V-Belt Billing & Stock Register
              </p>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-5 space-y-2">
            <h2 className="text-lg font-bold text-slate-900">Sign in to continue</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Your price list, discounts, live stock quantities, and saved quotations are private to your account.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleSignIn}
            disabled={busy}
            className="w-full min-h-[52px] px-5 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 active:scale-[0.99] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2.5 transition-all cursor-pointer"
          >
            {busy ? (
              <span>Signing in…</span>
            ) : (
              <>
                <svg className="w-5 h-5 bg-white rounded-full p-0.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
                </svg>
                <span>Continue with Google</span>
                <ArrowRight className="w-4 h-4 ml-auto" />
              </>
            )}
          </button>

          <div className="flex items-center gap-2 text-xs text-slate-500 pt-1">
            <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />
            <span>Preloaded with Hindon Price List (w.e.f. 01.04.2026)</span>
          </div>
        </div>
      </div>

      <p className="text-center text-xs text-slate-400 py-4">
        MD SALES CORPORATION
      </p>
    </div>
  );
}
