import React from 'react';
import {
  Coins,
  Crown,
  X,
  FileCode,
  ShieldAlert,
  Server,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { TokenAccount } from '../types';

interface TokenModalProps {
  isOpen: boolean;
  onClose: () => void;
  tokenAccount: TokenAccount;
}

export const TokenModal: React.FC<TokenModalProps> = ({
  isOpen,
  onClose,
  tokenAccount,
}) => {
  const isUnlimited = tokenAccount.role === 'admin' || tokenAccount.role === 'owner';

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-[#0c111b] border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-2xl space-y-4 sm:space-y-5 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-400">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-100">Audit Quota &amp; Tokens</h3>
              <p className="text-[11px] text-slate-400 font-mono">Daily Allowance</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            aria-label="Close token modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 rounded-xl bg-[#080b12] border border-emerald-500/25 space-y-2">
          <div className="text-[11px] text-slate-400 uppercase font-mono">Remaining Daily Balance</div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-emerald-300">
            {isUnlimited ? 'Unlimited' : `${tokenAccount.tokensRemaining} / 250`}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 pt-1">
            <Clock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>Quota refreshes automatically every 24 hours.</span>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-300 uppercase font-mono">
            Cost Per Operation
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
            <div className="p-2.5 rounded-xl bg-[#080b12] border border-slate-800 space-y-1">
              <FileCode className="w-4 h-4 mx-auto text-emerald-400" />
              <div className="font-bold font-mono tabular-nums text-slate-100">1T</div>
              <div className="text-[10px] text-slate-400">Code Audit</div>
            </div>

            <div className="p-2.5 rounded-xl bg-[#080b12] border border-slate-800 space-y-1">
              <ShieldAlert className="w-4 h-4 mx-auto text-cyan-400" />
              <div className="font-bold font-mono tabular-nums text-slate-100">1T</div>
              <div className="text-[10px] text-slate-400">Config Scan</div>
            </div>

            <div className="p-2.5 rounded-xl bg-[#080b12] border border-slate-800 space-y-1">
              <Server className="w-4 h-4 mx-auto text-sky-400" />
              <div className="font-bold font-mono tabular-nums text-slate-100">4T</div>
              <div className="text-[10px] text-slate-400">Linux VPS</div>
            </div>

            <div className="p-2.5 rounded-xl bg-[#080b12] border border-slate-800 space-y-1">
              <ShieldCheck className="w-4 h-4 mx-auto text-amber-400" />
              <div className="font-bold font-mono tabular-nums text-slate-100">4T</div>
              <div className="text-[10px] text-slate-400">OWASP Deep</div>
            </div>
          </div>
        </div>

        {isUnlimited && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-2 text-xs text-amber-300">
            <Crown className="w-4 h-4 shrink-0" />
            <span>Owner Clearance Active: Unlimited daily security audits.</span>
          </div>
        )}

        <button
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
        >
          Close
        </button>
      </div>
    </div>
  );
};
