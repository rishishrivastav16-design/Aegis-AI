import React from 'react';
import { Download, X, Smartphone, Apple, ShieldCheck, Zap } from 'lucide-react';

interface InstallModalProps {
  isOpen: boolean;
  onClose: () => void;
  deferredPrompt: any;
  onInstallClick: () => void;
}

export const InstallModal: React.FC<InstallModalProps> = ({
  isOpen,
  onClose,
  deferredPrompt,
  onInstallClick,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-[#0c111b] border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-2xl space-y-4 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#080b12] border border-emerald-500/35 flex items-center justify-center">
              <img src="/logo.svg" alt="Aegis AI" className="w-6 h-6 object-contain" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-100">Install Aegis AI</h3>
              <p className="text-[11px] text-slate-400 font-mono">PWA &amp; Android Package</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            aria-label="Close install dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2 text-xs">
          <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#080b12] border border-slate-800 text-slate-200">
            <Zap className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Instant Home Screen launch with zero browser chrome</span>
          </div>
          <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#080b12] border border-slate-800 text-slate-200">
            <Smartphone className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>Mobile-ready layout built for reviewing audits on the go</span>
          </div>
          <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#080b12] border border-slate-800 text-slate-200">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Offline shell caching via registered service worker</span>
          </div>
        </div>

        {deferredPrompt ? (
          <button
            onClick={onInstallClick}
            className="w-full py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Install Aegis AI App Now</span>
          </button>
        ) : (
          <div className="space-y-2.5 pt-1">
            <div className="p-3 rounded-xl bg-[#080b12] border border-slate-800 space-y-1.5">
              <div className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                <Apple className="w-4 h-4" /> iOS (Safari):
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Tap <strong>Share</strong> <span className="text-cyan-400">⎋</span> and select <strong>&ldquo;Add to Home Screen&rdquo;</strong>.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-[#080b12] border border-slate-800 space-y-1.5">
              <div className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4" /> Android (Chrome / Brave):
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Tap the browser menu <strong className="text-cyan-400">⋮</strong> and choose <strong>&ldquo;Install app&rdquo;</strong>.
              </p>
            </div>
          </div>
        )}

        <div className="p-3.5 rounded-xl bg-[#080b12] border border-emerald-500/30 space-y-2">
          <div className="text-xs font-semibold text-emerald-300">
            Standalone Android APK &amp; AAB
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Package this live app into a signed <strong>.apk</strong> and Google Play <strong>.aab</strong> via PWABuilder, or download the Android Studio project.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <a
              href={`https://www.pwabuilder.com/?url=${encodeURIComponent(
                typeof window !== 'undefined' ? window.location.origin : ''
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25 text-[11px] font-semibold transition"
            >
              Generate APK / AAB
            </a>
            <a
              href="/aegis-ai-android-project.zip"
              download="aegis-ai-android-project.zip"
              className="px-2.5 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 hover:bg-slate-700 text-[11px] font-semibold transition"
            >
              Download Android Source (.zip)
            </a>
          </div>
        </div>

        <div className="text-center">
          <button
            onClick={onClose}
            className="text-xs text-slate-500 hover:text-slate-300 transition cursor-pointer"
          >
            Continue in browser
          </button>
        </div>
      </div>
    </div>
  );
};
