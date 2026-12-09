import React from 'react';
import {
  Download,
  ShieldCheck,
  Coins,
  Crown,
  PanelLeftClose,
  PanelLeft,
  Plus,
  LogIn,
  LogOut,
  ShieldAlert,
  EyeOff,
} from 'lucide-react';
import { TokenAccount, UserProfile } from '../types';

interface NavbarProps {
  tokenAccount: TokenAccount;
  currentUser: UserProfile;
  onOpenTokensModal: () => void;
  onOpenLogin: () => void;
  onLogout: () => void;
  onOpenInstall: () => void;
  onToggleSidebar: () => void;
  isSidebarOpen: boolean;
  onNewChat: () => void;
  isSecurityMode: boolean;
  onToggleSecurityMode: () => void;
  isIncognito: boolean;
  onToggleIncognito: () => void;
  onOpenAdminPanel?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  tokenAccount,
  currentUser,
  onOpenTokensModal,
  onOpenLogin,
  onLogout,
  onOpenInstall,
  onToggleSidebar,
  isSidebarOpen,
  onNewChat,
  isSecurityMode,
  onToggleSecurityMode,
  isIncognito,
  onToggleIncognito,
  onOpenAdminPanel,
}) => {
  const isUnlimited = tokenAccount.role === 'admin' || tokenAccount.role === 'owner';
  const isOwner = currentUser.role === 'owner' || tokenAccount.role === 'owner';

  return (
    <header className="w-full shrink-0 z-30 border-b border-slate-800/80 bg-[#080b12]/95 backdrop-blur-xl safe-top">
      <div className="max-w-7xl mx-auto px-2.5 sm:px-4 h-13 sm:h-14 flex items-center justify-between gap-2 min-w-0">
        {/* Left: Navigation Toggle, New Audit & Brand Identity */}
        <div className="flex items-center gap-1 sm:gap-2 min-w-0">
          <button
            onClick={onToggleSidebar}
            className="min-w-[40px] min-h-[40px] p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 border border-transparent hover:border-slate-700/70 transition cursor-pointer shrink-0 flex items-center justify-center"
            title={isSidebarOpen ? 'Close history sidebar' : 'Open history sidebar'}
            aria-label={isSidebarOpen ? 'Close history sidebar' : 'Open history sidebar'}
          >
            {isSidebarOpen ? (
              <PanelLeftClose className="w-4 h-4 sm:w-5 sm:h-5" />
            ) : (
              <PanelLeft className="w-4 h-4 sm:w-5 sm:h-5" />
            )}
          </button>

          <button
            onClick={onNewChat}
            className="min-w-[40px] min-h-[40px] p-2 rounded-lg text-slate-400 hover:text-emerald-300 hover:bg-emerald-500/10 border border-transparent hover:border-emerald-500/25 transition cursor-pointer shrink-0 flex items-center justify-center"
            title="New Security Audit"
            aria-label="New Security Audit"
          >
            <Plus className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          <div className="flex items-center gap-2 min-w-0 pl-0.5">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#0d1522] border border-emerald-500/35 flex items-center justify-center shrink-0">
              <img src="/logo.svg" alt="Aegis AI" className="w-4 h-4 sm:w-5 sm:h-5 object-contain" />
            </div>
            <span className="font-bold text-sm sm:text-base tracking-tight text-slate-100 whitespace-nowrap truncate">
              Aegis AI
            </span>
          </div>
        </div>

        {/* Right: Modes, Quota & Account Controls (Cleanly fits 320px+ mobile without clipping) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {isOwner && onOpenAdminPanel && (
            <button
              onClick={onOpenAdminPanel}
              className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/10 border border-amber-500/35 text-amber-300 hover:bg-amber-500/20 transition cursor-pointer shrink-0 whitespace-nowrap"
              title="Open Owner Command Hub"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Owner Hub</span>
            </button>
          )}

          <button
            onClick={onToggleIncognito}
            className={`hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer shrink-0 whitespace-nowrap ${
              isIncognito
                ? 'bg-sky-500/15 border-sky-500/45 text-sky-300'
                : 'bg-[#0d121c] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
            }`}
            title={
              isIncognito
                ? 'Incognito Mode Active (Identity masked; data saved to database)'
                : 'Enable Incognito Mode'
            }
          >
            <EyeOff
              className={`w-3.5 h-3.5 shrink-0 ${isIncognito ? 'text-sky-400' : 'text-slate-400'}`}
            />
            <span>Incognito</span>
          </button>

          <button
            onClick={onToggleSecurityMode}
            className={`hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer shrink-0 whitespace-nowrap ${
              isSecurityMode
                ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                : 'bg-[#0d121c] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
            }`}
            title="Toggle Strict Security & Hardening Mode"
          >
            <ShieldCheck
              className={`w-3.5 h-3.5 shrink-0 ${isSecurityMode ? 'text-emerald-400' : 'text-slate-400'}`}
            />
            <span>Audit Mode</span>
          </button>

          <button
            onClick={onOpenTokensModal}
            className={`min-h-[36px] flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border text-[11px] sm:text-xs font-semibold font-mono tabular-nums transition cursor-pointer shrink-0 whitespace-nowrap ${
              isUnlimited
                ? 'bg-amber-500/10 border-amber-500/35 text-amber-300 hover:bg-amber-500/20'
                : 'bg-[#0d121c] border-slate-800 text-cyan-300 hover:border-cyan-500/40'
            }`}
            title="View daily audit token balance"
          >
            {isUnlimited ? (
              <>
                <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="hidden sm:inline">Unlimited</span>
                <span className="sm:hidden">∞</span>
              </>
            ) : (
              <>
                <Coins className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{tokenAccount.tokensRemaining}</span>
                <span className="hidden sm:inline text-slate-500">/ 250</span>
              </>
            )}
          </button>

          {currentUser.isLoggedIn ? (
            <div className="min-h-[36px] flex items-center gap-1 bg-[#0d121c] border border-slate-800 rounded-lg px-2 py-1 text-xs shrink-0 max-w-[115px] sm:max-w-[165px]">
              <span className="truncate text-slate-200 font-medium text-[11px] sm:text-xs">
                {isIncognito ? (
                  <span className="text-sky-300 flex items-center gap-1">
                    <EyeOff className="w-3 h-3 text-sky-400 shrink-0" />
                    <span className="hidden sm:inline">Incognito</span>
                  </span>
                ) : currentUser.role === 'owner' ? (
                  <span className="text-amber-300 flex items-center gap-1">
                    <Crown className="w-3 h-3 text-amber-400 shrink-0" />
                    <span className="hidden sm:inline">Owner</span>
                  </span>
                ) : (
                  currentUser.name || currentUser.email
                )}
              </span>
              <button
                onClick={onLogout}
                className="p-1 text-slate-500 hover:text-slate-200 transition cursor-pointer shrink-0"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={onOpenLogin}
              className="min-h-[36px] flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 text-[11px] sm:text-xs font-semibold transition cursor-pointer shrink-0 whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Sign In</span>
            </button>
          )}

          <button
            onClick={onOpenInstall}
            className="hidden sm:flex min-h-[36px] items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0d121c] hover:bg-slate-800/80 text-slate-200 text-xs font-medium border border-slate-800 hover:border-slate-700 transition cursor-pointer shrink-0 whitespace-nowrap"
            title="Install App / Android APK"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="hidden lg:inline">Install</span>
          </button>
        </div>
      </div>
    </header>
  );
};
