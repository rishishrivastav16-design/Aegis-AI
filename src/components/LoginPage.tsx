import React, { useState } from 'react';
import {
  AlertCircle,
  X,
  UserCheck,
  Database,
  Loader2,
  EyeOff,
} from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';

interface LoginPageProps {
  isOpen: boolean;
  onClose: () => void;
  onEnterIncognito: () => void;
  onOpenCompliance?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  isOpen,
  onClose,
  onEnterIncognito,
  onOpenCompliance,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
      onClose();
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setErrorMsg('Sign-in popup was closed before completing.');
      } else if (code === 'auth/popup-blocked') {
        setErrorMsg('Popup was blocked by your browser. Please allow popups and try again.');
      } else {
        setErrorMsg(err?.message || 'Google sign-in failed. Please try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleIncognitoMode = () => {
    setErrorMsg(null);
    onEnterIncognito();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-4">
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-[#0c111b] border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-5 relative">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#080b12] border border-emerald-500/35 flex items-center justify-center">
              <img src="/logo.svg" alt="Aegis AI" className="w-6 h-6 object-contain" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-100">Access Aegis AI</h3>
              <p className="text-[11px] text-slate-400">Sync security audits &amp; daily tokens across all modes</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            aria-label="Close access modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/40 text-red-300 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{errorMsg}</span>
          </div>
        )}

        <div className="p-3.5 rounded-xl bg-[#080b12] border border-emerald-500/25 space-y-2 text-xs text-slate-300">
          <div className="flex items-center gap-2 font-semibold text-emerald-300">
            <Database className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Database Persistence Across All Modes</span>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Sign in with Google for cross-device Cloud Firestore sync, or enter Incognito Mode to mask your identity while still saving all Code, Linux, Audit, and Incognito sessions in the database.
          </p>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isLoading}
            className="w-full py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-xs transition cursor-pointer flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <UserCheck className="w-4 h-4" />
            )}
            <span>{isLoading ? 'Connecting Google Account...' : 'Sign in with Google'}</span>
          </button>

          <button
            type="button"
            onClick={handleIncognitoMode}
            disabled={isLoading}
            className="w-full py-2.5 px-4 rounded-xl bg-[#080b12] hover:bg-sky-950/30 border border-slate-700 hover:border-sky-500/40 text-slate-200 font-semibold text-xs transition cursor-pointer flex items-center justify-center gap-2"
          >
            <EyeOff className="w-3.5 h-3.5 text-sky-400" />
            <span>Continue in Incognito Mode</span>
          </button>
        </div>

        <div className="pt-2.5 text-center text-[11px] font-mono text-slate-500 border-t border-slate-800 space-y-1">
          <div>250 Daily Tokens &bull; Saved Across All Modes</div>
          {onOpenCompliance && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCompliance();
              }}
              className="text-emerald-400/90 hover:text-emerald-300 underline underline-offset-2 cursor-pointer"
            >
              Privacy, Terms &amp; DPDP Controls
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
