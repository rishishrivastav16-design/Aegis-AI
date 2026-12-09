import React, { useState } from 'react';
import {
  ShieldCheck,
  X,
  FileText,
  Download,
  Trash2,
  Lock,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface ComplianceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExportData: () => Promise<void>;
  onDeleteAllData: () => Promise<void>;
  isIncognito: boolean;
  sessionCount: number;
}

export const ComplianceModal: React.FC<ComplianceModalProps> = ({
  isOpen,
  onClose,
  onExportData,
  onDeleteAllData,
  isIncognito,
  sessionCount,
}) => {
  const [tab, setTab] = useState<'privacy' | 'terms' | 'data'>('privacy');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleExport = async () => {
    setBusy(true);
    setStatusMessage(null);
    try {
      await onExportData();
      setStatusMessage('Audit history and settings exported as JSON.');
    } catch {
      setStatusMessage('Could not export audit data. Please retry.');
    } finally {
      setBusy(false);
    }
  };

  const handleErase = async () => {
    setBusy(true);
    setStatusMessage(null);
    try {
      await onDeleteAllData();
      setConfirmDelete(false);
      setStatusMessage('All saved sessions and local/server audit records erased.');
    } catch {
      setStatusMessage('Some records could not be cleared. Please retry.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[88dvh] flex flex-col bg-[#0c111b] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-[#080b12]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 shrink-0">
              <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-base text-slate-100 truncate">
                Privacy, Terms &amp; DPDP Controls
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                Security governance &amp; user data rights
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
            aria-label="Close compliance modal"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-4 pt-3 border-b border-slate-800 bg-[#0a0f18] flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setTab('privacy')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition cursor-pointer ${
              tab === 'privacy'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Privacy &amp; DPDP
          </button>
          <button
            onClick={() => setTab('terms')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition cursor-pointer ${
              tab === 'terms'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Terms of Use
          </button>
          <button
            onClick={() => setTab('data')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition cursor-pointer ${
              tab === 'data'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            My Data ({sessionCount})
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs text-slate-300 leading-relaxed">
          {tab === 'privacy' && (
            <>
              <div className="p-3 rounded-xl bg-[#080b12] border border-emerald-500/25 space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-emerald-300">
                  <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>DPDP Act 2023 Alignment</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Aegis AI processes only the code snippets, configs, and prompts you submit to generate OWASP Top 10 security audits and Linux hardening fixes.
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-semibold text-slate-100">What Is Stored</h4>
                <ul className="space-y-1.5 text-[11px] text-slate-400 list-disc pl-4">
                  <li>Audit sessions, messages, mode preferences (OWASP, Linux, Audit Mode, Incognito Mode), and daily token balance.</li>
                  <li>When signed in with Google, data is encrypted in transit and stored in your private Cloud Firestore user path.</li>
                  <li>In Incognito Mode ({isIncognito ? 'currently active' : 'optional'}), display identity is masked while sessions remain synced to your active database profile until erased.</li>
                </ul>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-semibold text-slate-100">Secret Redaction Safeguard</h4>
                <p className="text-[11px] text-slate-400">
                  Never submit unmasked customer PII or live production credentials. Aegis AI includes an automatic client-side scanner to flag AWS, Stripe, GitHub, JWT, and PEM keys before submission so you can mask them with one click.
                </p>
              </div>
            </>
          )}

          {tab === 'terms' && (
            <div className="space-y-3">
              <div className="space-y-1">
                <h4 className="font-semibold text-slate-100">1. Defensive &amp; Authorized Use Only</h4>
                <p className="text-[11px] text-slate-400">
                  Aegis AI is built exclusively for defensive security auditing, OWASP remediation, and Linux server hardening on applications and infrastructure you own or have explicit written authorization to audit.
                </p>
              </div>
              <div className="space-y-1">
                <h4 className="font-semibold text-slate-100">2. Advisory Nature of Automated Audits</h4>
                <p className="text-[11px] text-slate-400">
                  Generated patches, commands, and 0–100 Security Health Scores are automated engineering advisories. Always verify firewall rules (`ufw`, `sshd_config`) and code diffs in staging before applying to production systems.
                </p>
              </div>
              <div className="space-y-1">
                <h4 className="font-semibold text-slate-100">3. Prohibited Scope</h4>
                <p className="text-[11px] text-slate-400">
                  Aegis AI refuses off-scope tasks (media generation, general homework) and unauthorized offensive exploitation requests.
                </p>
              </div>
            </div>
          )}

          {tab === 'data' && (
            <div className="space-y-3">
              {statusMessage && (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-emerald-300 text-[11px] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{statusMessage}</span>
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-[#080b12] border border-slate-800 space-y-2.5">
                <div className="flex items-center gap-2 font-semibold text-slate-100">
                  <FileText className="w-4 h-4 text-cyan-400" />
                  <span>Export Audit History (JSON)</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Download a complete portable copy of your saved sessions, messages, mode states, and token balance.
                </p>
                <button
                  onClick={handleExport}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0d1522] hover:bg-slate-800 border border-slate-700 text-cyan-300 text-xs font-medium transition cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download My Data</span>
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-red-950/15 border border-red-500/30 space-y-2.5">
                <div className="flex items-center gap-2 font-semibold text-red-300">
                  <Trash2 className="w-4 h-4 text-red-400" />
                  <span>Erase All Saved Audits</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Permanently delete your saved audit history from browser storage, server database, and Cloud Firestore.
                </p>

                {!confirmDelete ? (
                  <button
                    onClick={() => setConfirmDelete(true)}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 text-xs font-semibold transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Erase All Data</span>
                  </button>
                ) : (
                  <div className="p-2.5 rounded-lg bg-[#080b12] border border-red-500/40 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] text-amber-300">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>This permanently removes all saved audits. Continue?</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleErase}
                        disabled={busy}
                        className="px-3 py-1.5 rounded-md bg-red-500 hover:bg-red-400 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                      >
                        {busy ? 'Erasing...' : 'Confirm Erase'}
                      </button>
                      <button
                        onClick={() => setConfirmDelete(false)}
                        disabled={busy}
                        className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
