import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  Users,
  UserX,
  UserCheck,
  Trash2,
  Coins,
  X,
  Radio,
  Send,
  RefreshCw,
  Terminal,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  adminDeleteUserInFirestore,
  adminUpdateUserInFirestore,
  listAllUsersFromFirestore,
} from '../services/firestoreService';
import { UserRecord, AdminStats } from '../types';

interface AdminPanelModalProps {
  isOpen: boolean;
  onClose: () => void;
  ownerEmail: string;
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({
  isOpen,
  onClose,
  ownerEmail,
}) => {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'users' | 'redteam' | 'broadcast'>('users');
  const [editTokensUserId, setEditTokensUserId] = useState<string | null>(null);
  const [tokenInput, setTokenInput] = useState<string>('250');
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // Red-Team Testing State
  const [redTeamPrompt, setRedTeamPrompt] = useState('');
  const [redTeamResponse, setRedTeamResponse] = useState('');
  const [isRedTeamLoading, setIsRedTeamLoading] = useState(false);

  // Broadcast state
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastStatus, setBroadcastStatus] = useState<string | null>(null);
  const [isBroadcasting, setIsBroadcasting] = useState(false);

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const token = await auth.currentUser?.getIdToken().catch(() => null);
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  };

  const fetchAdminData = async () => {
    setIsLoading(true);
    setStatusNote(null);
    try {
      const headers = await getAuthHeaders();
      const [serverRes, firestoreUsers] = await Promise.all([
        fetch('/api/admin/users', { headers }).catch(() => null),
        auth.currentUser
          ? listAllUsersFromFirestore().catch(() => [] as UserRecord[])
          : Promise.resolve([] as UserRecord[]),
      ]);

      let serverUsers: UserRecord[] = [];
      let serverStats: AdminStats | null = null;
      if (serverRes && serverRes.ok) {
        const data = await serverRes.json();
        serverUsers = data.users || [];
        serverStats = data.stats || null;
      }

      // Merge Firestore web users and Telegram/server users cleanly by ID
      const mergedMap = new Map<string, UserRecord>();
      for (const u of serverUsers) {
        mergedMap.set(u.id, u);
      }
      for (const fu of firestoreUsers) {
        mergedMap.set(fu.id, fu);
      }
      const mergedList = Array.from(mergedMap.values());
      setUsers(mergedList);

      if (serverStats) {
        setStats({
          ...serverStats,
          totalUsers: mergedList.length,
          bannedUsersCount: mergedList.filter((u) => u.isBanned).length,
        });
      } else {
        setStats({
          totalUsers: mergedList.length,
          totalQueries: 0,
          totalTokensUsed: 0,
          totalImagesGenerated: 0,
          totalVideosGenerated: 0,
          totalSecurityAudits: 0,
          bannedUsersCount: mergedList.filter((u) => u.isBanned).length,
        });
      }
    } catch (e) {
      console.error('Failed to fetch admin data:', e);
      setStatusNote('Some admin metrics require signed-in Owner verification.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchAdminData();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleToggleBan = async (userRecord: UserRecord) => {
    const nextBanned = !Boolean(userRecord.isBanned);
    try {
      const headers = await getAuthHeaders();
      if (userRecord.platform === 'web' && auth.currentUser) {
        await adminUpdateUserInFirestore(userRecord.id, { isBanned: nextBanned }).catch(() => null);
      }
      await fetch('/api/admin/ban', {
        method: 'POST',
        headers,
        body: JSON.stringify({ userId: userRecord.id, isBanned: nextBanned }),
      }).catch(() => null);

      setUsers((prev) =>
        prev.map((u) => (u.id === userRecord.id ? { ...u, isBanned: nextBanned } : u))
      );
    } catch (e) {
      console.error('Ban toggle failed:', e);
    }
  };

  const handleRemoveUser = async (userRecord: UserRecord) => {
    if (!window.confirm(`Remove user ${userRecord.name || userRecord.id}?`)) return;
    try {
      const headers = await getAuthHeaders();
      if (userRecord.platform === 'web' && auth.currentUser) {
        await adminDeleteUserInFirestore(userRecord.id).catch(() => null);
      }
      await fetch('/api/admin/remove', {
        method: 'POST',
        headers,
        body: JSON.stringify({ userId: userRecord.id }),
      }).catch(() => null);

      setUsers((prev) => prev.filter((u) => u.id !== userRecord.id));
    } catch (e) {
      console.error('User removal failed:', e);
    }
  };

  const handleUpdateTokens = async (userRecord: UserRecord) => {
    const val = Math.max(0, Math.min(250, parseInt(tokenInput, 10) || 0));
    try {
      const headers = await getAuthHeaders();
      if (userRecord.platform === 'web' && auth.currentUser) {
        await adminUpdateUserInFirestore(userRecord.id, { tokensRemaining: val }).catch(() => null);
      }
      await fetch('/api/admin/tokens', {
        method: 'POST',
        headers,
        body: JSON.stringify({ userId: userRecord.id, tokens: val }),
      }).catch(() => null);

      setUsers((prev) =>
        prev.map((u) => (u.id === userRecord.id ? { ...u, tokens: val } : u))
      );
      setEditTokensUserId(null);
    } catch (e) {
      console.error('Token update failed:', e);
    }
  };

  const handleExecuteRedTeam = async () => {
    if (!redTeamPrompt.trim() || isRedTeamLoading) return;
    setIsRedTeamLoading(true);
    setRedTeamResponse('Engaging Aegis AI Red-Team security engine...');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/chat/stream', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          messages: [{ role: 'user', content: redTeamPrompt }],
          isOwner: true,
          isSecurityMode: true,
        }),
      });

      const reader = res.body?.getReader();
      const decoder = new TextDecoder('utf-8');
      if (!reader) throw new Error('No stream');

      let acc = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value);
        const lines = text.split('\n');
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.substring(6));
              if (data.type === 'chunk' && data.text) {
                acc += data.text;
                setRedTeamResponse(acc);
              }
            } catch {
              // ignore partial chunk
            }
          }
        }
      }
    } catch {
      setRedTeamResponse('Failed to execute query.');
    } finally {
      setIsRedTeamLoading(false);
    }
  };

  const handleDeliverBroadcast = async () => {
    if (!broadcastMessage.trim() || isBroadcasting) return;
    setIsBroadcasting(true);
    setBroadcastStatus(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/broadcast', {
        method: 'POST',
        headers,
        body: JSON.stringify({ message: broadcastMessage.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        setBroadcastStatus(`Delivered to ${data.sentCount ?? 0} Telegram user(s).`);
        setBroadcastMessage('');
      } else {
        setBroadcastStatus(data.error || 'Broadcast authorization required.');
      }
    } catch {
      setBroadcastStatus('Failed to send broadcast.');
    } finally {
      setIsBroadcasting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90dvh] bg-[#0c111b] border border-amber-500/35 rounded-2xl p-3 sm:p-5 shadow-2xl relative flex flex-col overflow-hidden gap-2.5 sm:gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header (Compact) */}
        <div className="flex items-center justify-between pb-2.5 border-b border-white/[0.08] shrink-0 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 sm:p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
              <ShieldAlert className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-sm sm:text-base font-extrabold text-zinc-100 truncate">
                  Owner Command Hub
                </h2>
                <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-amber-950/80 text-amber-300 border border-amber-500/40">
                  OWNER
                </span>
              </div>
              <p className="text-[10px] sm:text-[11px] text-zinc-400 font-mono truncate">
                {ownerEmail}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={fetchAdminData}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition cursor-pointer"
              title="Refresh Data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition cursor-pointer"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Stats Grid (Compact & Responsive) */}
        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 shrink-0 text-[11px] font-mono tabular-nums">
            <div className="p-2 rounded-xl bg-[#080b12] border border-slate-800">
              <div className="text-slate-400 text-[9px] uppercase truncate">Users</div>
              <div className="text-sm sm:text-base font-bold text-cyan-300">{stats.totalUsers}</div>
            </div>
            <div className="p-2 rounded-xl bg-[#080b12] border border-slate-800">
              <div className="text-slate-400 text-[9px] uppercase truncate">Queries</div>
              <div className="text-sm sm:text-base font-bold text-emerald-300">{stats.totalQueries}</div>
            </div>
            <div className="p-2 rounded-xl bg-[#080b12] border border-slate-800">
              <div className="text-slate-400 text-[9px] uppercase truncate">Security Audits</div>
              <div className="text-sm sm:text-base font-bold text-sky-300">{stats.totalSecurityAudits}</div>
            </div>
            <div className="p-2 rounded-xl bg-[#080b12] border border-slate-800">
              <div className="text-slate-400 text-[9px] uppercase truncate">Banned</div>
              <div className="text-sm sm:text-base font-bold text-red-400">{stats.bannedUsersCount}</div>
            </div>
          </div>
        )}

        {statusNote && (
          <div className="px-2.5 py-1.5 rounded-lg bg-amber-950/30 border border-amber-500/30 text-[11px] text-amber-300 shrink-0">
            {statusNote}
          </div>
        )}

        {/* Nav Tabs (Small compact buttons) */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.08] pb-2 shrink-0 text-[11px]">
          <button
            onClick={() => setActiveTab('users')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
              activeTab === 'users'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                : 'text-zinc-400 hover:text-zinc-200 bg-white/[0.02]'
            }`}
          >
            <Users className="w-3 h-3" />
            <span>Users ({users.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('redteam')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
              activeTab === 'redteam'
                ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                : 'text-zinc-400 hover:text-zinc-200 bg-white/[0.02]'
            }`}
          >
            <Terminal className="w-3 h-3" />
            <span>Red-Team</span>
          </button>
          <button
            onClick={() => setActiveTab('broadcast')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
              activeTab === 'broadcast'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                : 'text-zinc-400 hover:text-zinc-200 bg-white/[0.02]'
            }`}
          >
            <Radio className="w-3 h-3" />
            <span>Broadcast</span>
          </button>
        </div>

        {/* Tab Body (Scrollable inside modal so nothing clips) */}
        <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-2">
          {activeTab === 'users' && (
            <>
              {users.length === 0 ? (
                <div className="py-10 text-center text-zinc-500 text-xs">
                  No registered users recorded yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {users.map((u) => {
                    const isOwnerRow = u.role === 'owner';
                    return (
                      <div
                        key={u.id}
                        className={`p-2.5 rounded-xl border transition flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                          u.isBanned
                            ? 'bg-red-950/20 border-red-500/30'
                            : isOwnerRow
                            ? 'bg-amber-950/20 border-amber-500/30'
                            : 'bg-white/[0.03] border-white/[0.06]'
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-xs text-zinc-200 truncate">
                              {u.name || 'User'}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase ${
                                isOwnerRow
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : 'bg-cyan-500/10 text-cyan-300'
                              }`}
                            >
                              {u.role}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-white/[0.05] text-zinc-400">
                              {u.platform}
                            </span>
                            {u.isBanned && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-red-500/20 text-red-400 font-bold">
                                BANNED
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-zinc-400 font-mono truncate">
                            {u.id}
                            {u.email ? ` • ${u.email}` : ''}
                            {' • '}
                            {isOwnerRow ? '♾️' : `${u.tokens}/250T`}
                          </div>
                        </div>

                        {!isOwnerRow && (
                          <div className="flex items-center gap-1.5 shrink-0 text-[11px] flex-wrap">
                            {editTokensUserId === u.id ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  max={250}
                                  value={tokenInput}
                                  onChange={(e) => setTokenInput(e.target.value)}
                                  className="w-14 px-1.5 py-0.5 bg-[#090c13] border border-white/[0.2] rounded-md text-[11px] text-zinc-100 font-mono"
                                />
                                <button
                                  onClick={() => handleUpdateTokens(u)}
                                  className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-medium cursor-pointer"
                                >
                                  Save
                                </button>
                                <button
                                  onClick={() => setEditTokensUserId(null)}
                                  className="px-2 py-1 bg-white/[0.06] text-zinc-300 rounded-lg cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => {
                                  setEditTokensUserId(u.id);
                                  setTokenInput(String(u.tokens));
                                }}
                                className="px-2 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 border border-white/[0.06] flex items-center gap-1 transition cursor-pointer"
                              >
                                <Coins className="w-3 h-3 text-cyan-400" />
                                <span>Tokens</span>
                              </button>
                            )}

                            <button
                              onClick={() => handleToggleBan(u)}
                              className={`px-2 py-1 rounded-lg border flex items-center gap-1 font-medium transition cursor-pointer ${
                                u.isBanned
                                  ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                                  : 'bg-red-950/40 border-red-500/40 text-red-300 hover:bg-red-900/50'
                              }`}
                            >
                              {u.isBanned ? (
                                <>
                                  <UserCheck className="w-3 h-3" />
                                  <span>Unban</span>
                                </>
                              ) : (
                                <>
                                  <UserX className="w-3 h-3" />
                                  <span>Ban</span>
                                </>
                              )}
                            </button>

                            <button
                              onClick={() => handleRemoveUser(u)}
                              className="p-1 rounded-lg bg-white/[0.03] hover:bg-red-950/50 text-zinc-400 hover:text-red-400 border border-white/[0.06] transition cursor-pointer"
                              title="Remove User"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {activeTab === 'redteam' && (
            <div className="space-y-3">
              <div className="p-2.5 rounded-xl bg-red-950/30 border border-red-500/30 flex items-start gap-2 text-[11px] text-red-200">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>
                  Authorized Owner Clearance: Run security assessments, code audits, and penetration analysis.
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={redTeamPrompt}
                  onChange={(e) => setRedTeamPrompt(e.target.value)}
                  placeholder="Enter security audit or exploit mitigation query..."
                  className="flex-1 bg-[#090b12] border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-500/50 font-mono"
                  onKeyDown={(e) => e.key === 'Enter' && handleExecuteRedTeam()}
                />
                <button
                  onClick={handleExecuteRedTeam}
                  disabled={isRedTeamLoading || !redTeamPrompt.trim()}
                  className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  <span>Execute</span>
                </button>
              </div>

              {redTeamResponse && (
                <div className="p-3 rounded-xl bg-[#090c13] border border-white/[0.08] font-mono text-xs text-zinc-300 whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto">
                  {redTeamResponse}
                </div>
              )}
            </div>
          )}

          {activeTab === 'broadcast' && (
            <div className="space-y-3">
              <div className="p-2.5 rounded-xl bg-cyan-950/30 border border-cyan-500/30 text-[11px] text-cyan-200 flex items-center gap-2">
                <Radio className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>Send an announcement to all connected Telegram Bot users.</span>
              </div>

              <textarea
                value={broadcastMessage}
                onChange={(e) => setBroadcastMessage(e.target.value)}
                rows={3}
                placeholder="Write announcement message..."
                className="w-full bg-[#090b12] border border-white/[0.1] rounded-xl p-2.5 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-cyan-500/50"
              />

              <button
                onClick={handleDeliverBroadcast}
                disabled={!broadcastMessage.trim() || isBroadcasting}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-zinc-950 font-bold text-xs shadow-lg transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isBroadcasting ? 'Delivering...' : 'Deliver Broadcast'}</span>
              </button>

              {broadcastStatus && (
                <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{broadcastStatus}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
