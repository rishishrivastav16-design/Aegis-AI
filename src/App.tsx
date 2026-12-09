import React, { useState, useEffect, useCallback, useRef } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './firebase';
import {
  deleteAllUserSessionsInFirestore,
  deleteCreationInFirestore,
  deleteSessionInFirestore,
  ensureSessionInFirestore,
  getTodayUtcString,
  loadMessagesFromFirestore,
  saveCreationInFirestore,
  saveMessageInFirestore,
  subscribeToCreationsFirestore,
  subscribeToSessionsFirestore,
  syncOrCreateUserProfile,
  updateTokensInFirestore,
  StoredMediaCreation,
} from './services/firestoreService';
import { Navbar } from './components/Navbar';
import { ChatView } from './components/ChatView';
import { InstallModal } from './components/InstallModal';
import { TokenModal } from './components/TokenModal';
import { LoginPage } from './components/LoginPage';
import { AdminPanelModal } from './components/AdminPanelModal';
import { ComplianceModal } from './components/ComplianceModal';
import {
  AuditMode,
  ChatSession,
  GeneratedMedia,
  Message,
  TokenAccount,
  UserProfile,
} from './types';

const STORAGE_KEY_SESSIONS = 'aegis_ai_sessions_v1';
const STORAGE_KEY_TOKENS = 'aegis_token_account_v1';
const STORAGE_KEY_USER = 'aegis_user_profile_v1';
const STORAGE_KEY_CREATIONS = 'aegis_creations_v1';
const STORAGE_KEY_CLIENT_ID = 'aegis_db_client_id_v1';
const STORAGE_KEY_MODES = 'aegis_modes_v1';

const INITIAL_ACCOUNT: TokenAccount = {
  role: 'user',
  tokensRemaining: 250,
  maxDailyTokens: 250,
  lastResetDate: getTodayUtcString(),
};

const INITIAL_USER: UserProfile = {
  email: '',
  name: '',
  role: 'user',
  isLoggedIn: false,
  isIncognito: false,
};

function getOrCreatePersistentClientId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_KEY_CLIENT_ID);
    if (existing && /^[a-zA-Z0-9_-]{4,96}$/.test(existing)) {
      return existing;
    }
    const generated = `aegis-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(STORAGE_KEY_CLIENT_ID, generated);
    return generated;
  } catch {
    return `aegis-web-default`;
  }
}

const createFreshSession = (
  systemInstruction?: string,
  mode: AuditMode = 'audit',
  isSecurityMode = false,
  isIncognito = false
): ChatSession => ({
  id: `session-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  title: 'New chat',
  createdAt: Date.now(),
  updatedAt: Date.now(),
  systemInstruction,
  messages: [],
  isPersisted: false,
  mode,
  isSecurityMode,
  isIncognito,
});

export default function App() {
  const [clientDbId] = useState<string>(() => getOrCreatePersistentClientId());

  // Sidebar closed by default; opens ONLY when toggled by user
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [isTokenModalOpen, setIsTokenModalOpen] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [isComplianceModalOpen, setIsComplianceModalOpen] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [firebaseUid, setFirebaseUid] = useState<string | null>(null);

  const [activeMode, setActiveMode] = useState<AuditMode>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY_MODES) || '{}');
      return saved.activeMode === 'hardening' ? 'hardening' : 'audit';
    } catch {
      return 'audit';
    }
  });

  const [isSecurityMode, setIsSecurityMode] = useState<boolean>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY_MODES) || '{}');
      return Boolean(saved.isSecurityMode);
    } catch {
      return false;
    }
  });

  const [isIncognito, setIsIncognito] = useState<boolean>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY_MODES) || '{}');
      return Boolean(saved.isIncognito);
    } catch {
      return false;
    }
  });

  const [currentUser, setCurrentUser] = useState<UserProfile>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_USER);
      if (saved) {
        const parsed = JSON.parse(saved);
        // Clean legacy Local Guest identity if any existed
        if (parsed?.email === 'guest@aegis-ai.local') {
          return INITIAL_USER;
        }
        return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return INITIAL_USER;
  });

  const [tokenAccount, setTokenAccount] = useState<TokenAccount>(() => {
    const today = getTodayUtcString();
    try {
      const saved = localStorage.getItem(STORAGE_KEY_TOKENS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.lastResetDate !== today) {
          return { ...parsed, tokensRemaining: 250, lastResetDate: today };
        }
        return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return INITIAL_ACCOUNT;
  });

  const [initialFreshSession] = useState<ChatSession>(() =>
    createFreshSession(undefined, activeMode, isSecurityMode, isIncognito)
  );

  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    const history: ChatSession[] = [];
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SESSIONS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          for (const s of parsed) {
            if (s && typeof s.id === 'string' && Array.isArray(s.messages) && s.messages.length > 0) {
              history.push({ ...s, isPersisted: true });
            }
          }
        }
      }
    } catch {
      // ignore storage errors
    }
    return [initialFreshSession, ...history];
  });

  const [currentSessionId, setCurrentSessionId] = useState<string>(initialFreshSession.id);
  const currentSessionIdRef = useRef<string>(currentSessionId);

  useEffect(() => {
    currentSessionIdRef.current = currentSessionId;
  }, [currentSessionId]);

  const [creations, setCreations] = useState<StoredMediaCreation[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CREATIONS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  const activeDbId = firebaseUid || clientDbId;

  // Persist mode changes locally + in server database
  const syncPreferencesToDb = useCallback(
    (prefs: {
      activeMode?: AuditMode;
      isSecurityMode?: boolean;
      isIncognito?: boolean;
      tokensRemaining?: number;
      lastResetDate?: string;
    }) => {
      fetch('/api/db/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: activeDbId,
          ...prefs,
        }),
      }).catch(() => null);
    },
    [activeDbId]
  );

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY_MODES,
        JSON.stringify({ activeMode, isSecurityMode, isIncognito })
      );
    } catch {
      // ignore
    }
  }, [activeMode, isSecurityMode, isIncognito]);

  // Hydrate persisted sessions & mode preferences from server database on startup/auth change
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/db/state?clientId=${encodeURIComponent(activeDbId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (data.preferences) {
          if (data.preferences.activeMode === 'audit' || data.preferences.activeMode === 'hardening') {
            setActiveMode(data.preferences.activeMode);
          }
          if (typeof data.preferences.isSecurityMode === 'boolean') {
            setIsSecurityMode(data.preferences.isSecurityMode);
          }
          if (typeof data.preferences.isIncognito === 'boolean') {
            setIsIncognito(data.preferences.isIncognito);
          }
        }
        if (Array.isArray(data.sessions) && data.sessions.length > 0) {
          setSessions((prev) => {
            const byId = new Map(prev.map((s) => [s.id, s]));
            for (const dbSession of data.sessions) {
              if (!dbSession?.id) continue;
              const existing = byId.get(dbSession.id);
              if (!existing || (existing.messages.length === 0 && dbSession.messages?.length > 0)) {
                byId.set(dbSession.id, { ...dbSession, isPersisted: true });
              }
            }
            const activeItem = byId.get(currentSessionIdRef.current);
            const rest = Array.from(byId.values())
              .filter((s) => s.id !== currentSessionIdRef.current)
              .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
            return activeItem ? [activeItem, ...rest] : rest;
          });
        }
      })
      .catch(() => null);

    return () => {
      cancelled = true;
    };
  }, [activeDbId]);

  // Subscribe to Firebase Auth state & Firestore collections
  useEffect(() => {
    let unsubSessions: (() => void) | null = null;
    let unsubCreations: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (unsubSessions) {
        unsubSessions();
        unsubSessions = null;
      }
      if (unsubCreations) {
        unsubCreations();
        unsubCreations = null;
      }

      if (!fbUser) {
        setFirebaseUid(null);
        return;
      }

      setFirebaseUid(fbUser.uid);

      try {
        const persisted = await syncOrCreateUserProfile(fbUser);
        setCurrentUser((prev) => ({
          uid: persisted.uid,
          email: persisted.email,
          name: persisted.name,
          role: persisted.role,
          isLoggedIn: true,
          isBanned: persisted.isBanned,
          isIncognito: prev.isIncognito,
        }));
        setTokenAccount({
          role: persisted.role,
          tokensRemaining: persisted.tokensRemaining,
          maxDailyTokens: persisted.maxDailyTokens,
          lastResetDate: persisted.lastResetDate,
          authenticatedId: persisted.uid,
          userEmail: persisted.email,
        });

        // Subscribe to Firestore chat sessions while keeping the active fresh chat untouched
        unsubSessions = subscribeToSessionsFirestore(persisted.uid, async (cloudSessions) => {
          setSessions((prev) => {
            const prevMap = new Map(prev.map((s) => [s.id, s]));
            const cloudIds = new Set(cloudSessions.map((cs) => cs.id));
            const mergedCloud = cloudSessions.map((cs) => ({
              ...cs,
              isPersisted: true,
              messages: prevMap.get(cs.id)?.messages || [],
            }));
            const localExtras = prev.filter(
              (s) =>
                !cloudIds.has(s.id) &&
                (s.id === currentSessionIdRef.current || s.messages.length > 0)
            );
            return [...localExtras, ...mergedCloud];
          });
        });

        // Subscribe to Firestore generated gallery
        unsubCreations = subscribeToCreationsFirestore(persisted.uid, (items) => {
          setCreations(items);
        });
      } catch (err) {
        console.error('Firebase profile sync error:', err);
      }
    });

    return () => {
      unsubAuth();
      if (unsubSessions) unsubSessions();
      if (unsubCreations) unsubCreations();
    };
  }, []);

  // Load messages from Firestore when selecting a cloud session whose messages aren't loaded yet
  useEffect(() => {
    if (!firebaseUid || !currentSessionId) return;
    const active = sessions.find((s) => s.id === currentSessionId);
    if (!active || active.messages.length > 0) return;

    loadMessagesFromFirestore(firebaseUid, currentSessionId)
      .then((msgs) => {
        if (msgs.length > 0) {
          setSessions((prev) =>
            prev.map((s) => (s.id === currentSessionId ? { ...s, messages: msgs } : s))
          );
        }
      })
      .catch((err) => console.error('Load session messages failed:', err));
  }, [firebaseUid, currentSessionId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(currentUser));
    } catch {
      // ignore
    }
  }, [currentUser]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_TOKENS, JSON.stringify(tokenAccount));
    } catch {
      // ignore
    }
  }, [tokenAccount]);

  useEffect(() => {
    try {
      const nonEmpty = sessions.filter((s) => s.messages.length > 0);
      localStorage.setItem(STORAGE_KEY_SESSIONS, JSON.stringify(nonEmpty));
    } catch {
      // ignore
    }
  }, [sessions]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CREATIONS, JSON.stringify(creations));
    } catch {
      // ignore
    }
  }, [creations]);

  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);

  const handleConsumeTokens = useCallback(
    (cost: number): boolean => {
      if (currentUser.isBanned) return false;
      if (tokenAccount.role === 'admin' || tokenAccount.role === 'owner') {
        return true;
      }
      if (tokenAccount.tokensRemaining >= cost) {
        const nextRemaining = tokenAccount.tokensRemaining - cost;
        const today = getTodayUtcString();
        setTokenAccount((prev) => ({
          ...prev,
          tokensRemaining: nextRemaining,
          lastResetDate: today,
        }));
        syncPreferencesToDb({ tokensRemaining: nextRemaining, lastResetDate: today });
        if (firebaseUid) {
          updateTokensInFirestore(firebaseUid, nextRemaining, today).catch((e) =>
            console.error('Failed to persist token deduction:', e)
          );
        }
        return true;
      }
      return false;
    },
    [
      currentUser.isBanned,
      firebaseUid,
      syncPreferencesToDb,
      tokenAccount.role,
      tokenAccount.tokensRemaining,
    ]
  );

  const handleEnterIncognito = () => {
    setIsIncognito(true);
    setCurrentUser((prev) => ({
      ...prev,
      isIncognito: true,
    }));
    syncPreferencesToDb({ isIncognito: true });
  };

  const handleToggleIncognito = () => {
    setIsIncognito((prev) => {
      const next = !prev;
      setCurrentUser((u) => ({ ...u, isIncognito: next }));
      syncPreferencesToDb({ isIncognito: next });
      return next;
    });
  };

  const handleChangeActiveMode = (nextMode: AuditMode) => {
    setActiveMode(nextMode);
    syncPreferencesToDb({ activeMode: nextMode });
  };

  const handleToggleSecurityMode = () => {
    setIsSecurityMode((prev) => {
      const next = !prev;
      syncPreferencesToDb({ isSecurityMode: next });
      return next;
    });
  };

  const handleLogout = async () => {
    if (auth.currentUser) {
      await signOut(auth).catch(() => null);
    }
    setFirebaseUid(null);
    setCurrentUser(INITIAL_USER);
    setTokenAccount(INITIAL_ACCOUNT);
    setIsIncognito(false);
    syncPreferencesToDb({ isIncognito: false });
    const fresh = createFreshSession(undefined, activeMode, isSecurityMode, false);
    setSessions((prev) => [fresh, ...prev.filter((s) => s.messages.length > 0 && !s.isPersisted)]);
    setCurrentSessionId(fresh.id);
  };

  const currentSession =
    sessions.find((s) => s.id === currentSessionId) || sessions[0] || initialFreshSession;

  const handleUpdateSession = (updated: ChatSession, persistFinalMessages?: Message[]) => {
    const nextSession: ChatSession = {
      ...updated,
      updatedAt: Date.now(),
      isPersisted: updated.messages.length > 0 ? true : updated.isPersisted,
      mode: updated.mode || activeMode,
      isSecurityMode:
        typeof updated.isSecurityMode === 'boolean' ? updated.isSecurityMode : isSecurityMode,
      isIncognito: typeof updated.isIncognito === 'boolean' ? updated.isIncognito : isIncognito,
    };

    setSessions((prev) => {
      const exists = prev.some((s) => s.id === nextSession.id);
      if (!exists) return [nextSession, ...prev];
      return prev.map((s) => (s.id === nextSession.id ? nextSession : s));
    });

    if (persistFinalMessages && persistFinalMessages.length > 0) {
      // Save across ALL modes (including Incognito, Audit Mode, Code/OWASP, and Linux) to persistent server DB
      fetch('/api/db/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: activeDbId,
          session: nextSession,
        }),
      }).catch(() => null);

      // Save to Cloud Firestore when signed in with Google
      if (firebaseUid) {
        ensureSessionInFirestore(firebaseUid, nextSession)
          .then(() =>
            Promise.all(
              persistFinalMessages.map((msg) =>
                saveMessageInFirestore(firebaseUid, nextSession.id, {
                  ...msg,
                  mode: msg.mode || nextSession.mode,
                  isIncognito:
                    typeof msg.isIncognito === 'boolean' ? msg.isIncognito : nextSession.isIncognito,
                })
              )
            )
          )
          .catch((err) => console.error('Failed to persist session messages:', err));
      }
    }
  };

  const handleNewSession = () => {
    if (currentSession.messages.length === 0 && !currentSession.isPersisted) {
      return;
    }
    const existingEmpty = sessions.find((s) => s.messages.length === 0 && !s.isPersisted);
    if (existingEmpty) {
      setCurrentSessionId(existingEmpty.id);
      return;
    }
    const newSession = createFreshSession(
      currentSession.systemInstruction,
      activeMode,
      isSecurityMode,
      isIncognito
    );
    setSessions((prev) => [newSession, ...prev]);
    setCurrentSessionId(newSession.id);
  };

  const handleDeleteSession = (id: string) => {
    fetch(`/api/db/session/${encodeURIComponent(id)}?clientId=${encodeURIComponent(activeDbId)}`, {
      method: 'DELETE',
    }).catch(() => null);

    if (firebaseUid) {
      deleteSessionInFirestore(firebaseUid, id).catch((e) =>
        console.error('Failed deleting session in Firestore:', e)
      );
    }

    const filtered = sessions.filter((s) => s.id !== id);
    if (filtered.length === 0 || currentSessionId === id) {
      const existingEmpty = filtered.find((s) => s.messages.length === 0 && !s.isPersisted);
      if (existingEmpty) {
        setSessions(filtered);
        setCurrentSessionId(existingEmpty.id);
      } else {
        const fresh = createFreshSession(
          currentSession.systemInstruction,
          activeMode,
          isSecurityMode,
          isIncognito
        );
        setSessions([fresh, ...filtered]);
        setCurrentSessionId(fresh.id);
      }
      return;
    }

    setSessions(filtered);
  };

  const handleSaveCreation = (media: GeneratedMedia, tokensCost: number) => {
    const id = `creation-${Date.now()}`;
    const item: StoredMediaCreation = {
      id,
      userId: firebaseUid || clientDbId,
      type: media.type,
      prompt: media.prompt,
      url: media.url,
      thumbnailUrl: media.thumbnailUrl,
      tokensCost,
      createdAtMs: Date.now(),
    };
    setCreations((prev) => [item, ...prev]);

    if (firebaseUid) {
      saveCreationInFirestore(firebaseUid, {
        id,
        type: media.type,
        prompt: media.prompt,
        url: media.url,
        thumbnailUrl: media.thumbnailUrl,
        tokensCost,
      }).catch((e) => console.error('Failed to save creation:', e));
    }
  };

  const handleDeleteCreation = (creationId: string) => {
    setCreations((prev) => prev.filter((c) => c.id !== creationId));
    if (firebaseUid) {
      deleteCreationInFirestore(firebaseUid, creationId).catch((e) =>
        console.error('Failed to delete creation:', e)
      );
    }
  };

  const handlePWAInstall = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      setIsInstallModalOpen(false);
    }
  };

  const handleExportAllData = async () => {
    const exportPayload = {
      exportedAt: new Date().toISOString(),
      service: 'Aegis AI DevSecOps Auditor',
      preferences: { activeMode, isSecurityMode, isIncognito },
      tokenAccount,
      sessions: sessions.filter((s) => s.messages.length > 0),
    };
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aegis-ai-audit-export-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDeleteAllData = async () => {
    await fetch(`/api/db/account?clientId=${encodeURIComponent(activeDbId)}`, {
      method: 'DELETE',
    }).catch(() => null);

    if (firebaseUid) {
      await deleteAllUserSessionsInFirestore(firebaseUid);
    }

    try {
      localStorage.removeItem(STORAGE_KEY_SESSIONS);
      localStorage.removeItem(STORAGE_KEY_CREATIONS);
    } catch {
      // ignore
    }

    const fresh = createFreshSession(undefined, activeMode, isSecurityMode, isIncognito);
    setSessions([fresh]);
    setCreations([]);
    setCurrentSessionId(fresh.id);
  };

  return (
    <div className="h-dvh w-full bg-[#080b12] text-slate-100 flex flex-col font-sans overflow-hidden selection:bg-emerald-500/25 selection:text-emerald-200">
      <Navbar
        tokenAccount={tokenAccount}
        currentUser={currentUser}
        onOpenTokensModal={() => setIsTokenModalOpen(true)}
        onOpenLogin={() => setIsLoginModalOpen(true)}
        onLogout={handleLogout}
        onOpenInstall={() => setIsInstallModalOpen(true)}
        onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
        isSidebarOpen={isSidebarOpen}
        onNewChat={handleNewSession}
        isSecurityMode={isSecurityMode}
        onToggleSecurityMode={handleToggleSecurityMode}
        isIncognito={isIncognito}
        onToggleIncognito={handleToggleIncognito}
        onOpenAdminPanel={() => setIsAdminPanelOpen(true)}
      />

      {currentUser.isBanned && currentUser.role !== 'owner' ? (
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-red-950/30 border border-red-500/40 rounded-2xl p-6 text-center space-y-2">
            <h2 className="text-lg font-bold text-red-300">Account Suspended</h2>
            <p className="text-xs text-slate-300">
              Your account access has been restricted by an administrator.
            </p>
          </div>
        </div>
      ) : (
        <ChatView
          currentSession={currentSession}
          onUpdateSession={handleUpdateSession}
          sessions={sessions}
          onSelectSession={setCurrentSessionId}
          onNewSession={handleNewSession}
          onDeleteSession={handleDeleteSession}
          isSidebarOpen={isSidebarOpen}
          onCloseSidebar={() => setIsSidebarOpen(false)}
          tokenAccount={tokenAccount}
          onConsumeTokens={handleConsumeTokens}
          onOpenTokensModal={() => setIsTokenModalOpen(true)}
          isSecurityMode={isSecurityMode}
          onToggleSecurityMode={handleToggleSecurityMode}
          activeMode={activeMode}
          onChangeMode={handleChangeActiveMode}
          isIncognito={isIncognito}
          onToggleIncognito={handleToggleIncognito}
          isOwner={currentUser.role === 'owner' || tokenAccount.role === 'owner'}
          onOpenInstall={() => setIsInstallModalOpen(true)}
          onOpenAdminPanel={() => setIsAdminPanelOpen(true)}
          onOpenCompliance={() => setIsComplianceModalOpen(true)}
          creations={creations}
          onSaveCreation={handleSaveCreation}
          onDeleteCreation={handleDeleteCreation}
        />
      )}

      <LoginPage
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        onEnterIncognito={handleEnterIncognito}
        onOpenCompliance={() => setIsComplianceModalOpen(true)}
      />

      <AdminPanelModal
        isOpen={isAdminPanelOpen}
        onClose={() => setIsAdminPanelOpen(false)}
        ownerEmail={isIncognito ? 'Incognito Owner' : currentUser.email || 'Owner'}
      />

      <TokenModal
        isOpen={isTokenModalOpen}
        onClose={() => setIsTokenModalOpen(false)}
        tokenAccount={tokenAccount}
      />

      <InstallModal
        isOpen={isInstallModalOpen}
        onClose={() => setIsInstallModalOpen(false)}
        deferredPrompt={deferredPrompt}
        onInstallClick={handlePWAInstall}
      />

      <ComplianceModal
        isOpen={isComplianceModalOpen}
        onClose={() => setIsComplianceModalOpen(false)}
        onExportData={handleExportAllData}
        onDeleteAllData={handleDeleteAllData}
        isIncognito={isIncognito}
        sessionCount={sessions.filter((s) => s.messages.length > 0).length}
      />
    </div>
  );
}
