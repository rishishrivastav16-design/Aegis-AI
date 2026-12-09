import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  Shield,
  Volume2,
  VolumeX,
  Image as ImageIcon,
  X,
  Mic,
  MicOff,
  Plus,
  Trash2,
  ShieldCheck,
  Copy,
  Check,
  Sliders,
  ChevronRight,
  Download,
  Coins,
  FileText,
  Paperclip,
  Clock,
  ExternalLink,
  FolderHeart,
  Server,
  Terminal,
  EyeOff,
  Loader2,
  ShieldAlert,
  ArrowUpRight,
} from 'lucide-react';
import {
  AuditMode,
  Message,
  ChatSession,
  TokenAccount,
  AttachedDocument,
  GroundingSource,
  GeneratedMedia,
} from '../types';
import { StoredMediaCreation } from '../services/firestoreService';
import { MarkdownRenderer } from '../utils/markdownParser';
import { detectSensitiveSecrets, redactSensitiveSecrets } from '../utils/secretRedactor';
import { SecurityCommandsModal } from './SecurityCommandsModal';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';

interface ChatViewProps {
  currentSession: ChatSession;
  onUpdateSession: (session: ChatSession, persistFinalMessage?: Message[]) => void;
  sessions: ChatSession[];
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
  onDeleteSession: (id: string) => void;
  isSidebarOpen: boolean;
  onCloseSidebar: () => void;
  tokenAccount: TokenAccount;
  onConsumeTokens: (amount: number) => boolean;
  onOpenTokensModal: () => void;
  isSecurityMode: boolean;
  onToggleSecurityMode: () => void;
  activeMode: AuditMode;
  onChangeMode: (mode: AuditMode) => void;
  isIncognito: boolean;
  onToggleIncognito: () => void;
  isOwner: boolean;
  onOpenInstall: () => void;
  onOpenAdminPanel?: () => void;
  onOpenCompliance?: () => void;
  creations: StoredMediaCreation[];
  onSaveCreation: (media: GeneratedMedia, tokensCost: number) => void;
  onDeleteCreation: (creationId: string) => void;
}

const QUICK_STARTERS: Array<{
  id: string;
  label: string;
  subtitle: string;
  mode: AuditMode;
  prompt: string;
}> = [
  {
    id: 'sqli-cors',
    label: 'Audit Express SQLi + CORS',
    subtitle: 'Find injection & header flaws + patch',
    mode: 'audit',
    prompt: `Audit this Node.js Express route for OWASP Top 10 issues and give a 0-100 Security Health Score with a secure patch:\n\napp.get('/api/user', async (req, res) => {\n  res.setHeader('Access-Control-Allow-Origin', '*');\n  const rows = await db.query("SELECT * FROM users WHERE email = '" + req.query.email + "'");\n  res.json(rows);\n});`,
  },
  {
    id: 'ubuntu-vps',
    label: 'Ubuntu 24.04 SSH + UFW Hardening',
    subtitle: 'Step-by-step VPS firewall & key checklist',
    mode: 'hardening',
    prompt:
      'Give me a concise Ubuntu 24.04 VPS hardening checklist with copy-pasteable commands for UFW firewall, SSH key-only login, and Fail2ban protection, plus a 0-100 Security Health Score for a fresh VPS.',
  },
  {
    id: 'nginx-env',
    label: 'Check Nginx & .env Exposure',
    subtitle: 'Detect leaked secrets & TLS misconfigs',
    mode: 'audit',
    prompt: `Audit this Nginx server block and .env snippet for security misconfigurations and give a 0-100 Security Health Score + fix:\n\nserver {\n  listen 80;\n  server_name api.myshop.in;\n  autoindex on;\n  location / { proxy_pass http://127.0.0.1:3000; }\n}\n\n# .env\nJWT_SECRET=123456\nSTRIPE_SECRET=sk_live_demo_key_exposed`,
  },
];

export const ChatView: React.FC<ChatViewProps> = ({
  currentSession,
  onUpdateSession,
  sessions,
  onSelectSession,
  onNewSession,
  onDeleteSession,
  isSidebarOpen,
  onCloseSidebar,
  tokenAccount,
  onConsumeTokens,
  onOpenTokensModal,
  isSecurityMode,
  onToggleSecurityMode,
  activeMode,
  onChangeMode,
  isIncognito,
  onToggleIncognito,
  isOwner,
  onOpenInstall,
  onOpenAdminPanel,
  onOpenCompliance,
  creations,
  onDeleteCreation,
}) => {
  const [input, setInput] = useState('');
  const [sidebarTab, setSidebarTab] = useState<'chats' | 'gallery'>('chats');
  const [isStreaming, setIsStreaming] = useState(false);
  const [selectedImage, setSelectedImage] = useState<{
    base64: string;
    mimeType: string;
    fileName: string;
  } | null>(null);
  const [attachedDoc, setAttachedDoc] = useState<AttachedDocument | null>(null);
  const [autoSendVoice, setAutoSendVoice] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showSecurityCommands, setShowSecurityCommands] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const voiceBaseInputRef = useRef('');
  const autoSendVoiceRef = useRef(false);
  const sendMessageRef = useRef<(textToSend?: string, modeOverride?: AuditMode) => void>(() => {});

  useEffect(() => {
    autoSendVoiceRef.current = autoSendVoice;
  }, [autoSendVoice]);

  const {
    isSupported: isSpeechSupported,
    isListening,
    interimTranscript,
    error: speechError,
    lang: speechLang,
    setLang: setSpeechLang,
    clearError: clearSpeechError,
    startListening,
    stopListening,
    abortListening,
  } = useSpeechRecognition({
    onTranscriptChange: (spokenText) => {
      const nextValue = [voiceBaseInputRef.current, spokenText].filter(Boolean).join(' ').trim();
      setInput(nextValue);
    },
    onSessionComplete: (spokenText) => {
      const normalized = spokenText.trim().toLowerCase().replace(/[.!?]+$/, '');
      if (!voiceBaseInputRef.current) {
        if (
          normalized === 'open security commands' ||
          normalized === 'open commands library' ||
          normalized === 'show security commands'
        ) {
          setInput('');
          setShowSecurityCommands(true);
          return;
        }
        if (normalized === 'new audit' || normalized === 'start new audit') {
          setInput('');
          onNewSession();
          return;
        }
        if (normalized === 'switch to linux mode' || normalized === 'linux mode') {
          setInput('');
          onChangeMode('hardening');
          return;
        }
        if (
          normalized === 'switch to owasp mode' ||
          normalized === 'switch to audit mode' ||
          normalized === 'owasp mode'
        ) {
          setInput('');
          onChangeMode('audit');
          return;
        }
        if (normalized === 'clear input' || normalized === 'clear') {
          setInput('');
          return;
        }
      }

      const finalValue = [voiceBaseInputRef.current, spokenText].filter(Boolean).join(' ').trim();
      setInput(finalValue);

      if (autoSendVoiceRef.current && finalValue) {
        sendMessageRef.current(finalValue);
      } else {
        setTimeout(() => textareaRef.current?.focus(), 40);
      }
    },
  });

  const isUnlimited = tokenAccount.role === 'admin' || tokenAccount.role === 'owner';
  const secretScan = detectSensitiveSecrets(`${input}\n${attachedDoc?.content || ''}`);
  const historySessions = sessions.filter(
    (s) => s.messages.length > 0 || s.isPersisted || (s.title && s.title !== 'New chat')
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentSession.messages]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 150)}px`;
    }
  }, [input]);

  // Close sidebar on Escape key
  useEffect(() => {
    if (!isSidebarOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseSidebar();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isSidebarOpen, onCloseSidebar]);

  const handleCopyMessage = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedMessageId(id);
    setTimeout(() => setCopiedMessageId(null), 2000);
  };

  const toggleSpeech = (text: string, msgId: string) => {
    if (!('speechSynthesis' in window)) return;

    if (speakingMessageId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingMessageId(null);
      return;
    }

    window.speechSynthesis.cancel();
    const cleanText = text.replace(/```[\s\S]*?```/g, 'Code snippet skipped.').replace(/[#*`_>]/g, '');
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.rate = 1.05;
    utterance.onend = () => setSpeakingMessageId(null);
    utterance.onerror = () => setSpeakingMessageId(null);

    window.speechSynthesis.speak(utterance);
    setSpeakingMessageId(msgId);
  };

  const toggleVoiceInput = () => {
    if (isStreaming) return;
    if (isListening) {
      stopListening();
      return;
    }
    voiceBaseInputRef.current = input.trimEnd();
    clearSpeechError();
    startListening();
  };

  useEffect(() => {
    if (!isListening) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stopListening();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isListening, stopListening]);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      setSelectedImage({
        base64: reader.result as string,
        mimeType: file.type,
        fileName: file.name,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDocumentSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const sizeStr =
      file.size > 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.round(file.size / 1024)} KB`;

    const reader = new FileReader();
    reader.onload = () => {
      setAttachedDoc({
        name: file.name,
        size: sizeStr,
        content: (reader.result as string) || '',
        type: file.type || 'text/plain',
      });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const stopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
  };

  const isSecurityQuery = (text: string, overrideMode?: AuditMode): boolean => {
    const effectiveMode = overrideMode || activeMode;
    if (isSecurityMode || effectiveMode === 'hardening') return true;
    const lower = text.toLowerCase();
    return (
      lower.includes('hardening') ||
      lower.includes('linux server') ||
      lower.includes('ubuntu') ||
      lower.includes('debian') ||
      lower.includes('vps') ||
      lower.includes('owasp') ||
      lower.includes('penetration') ||
      lower.includes('vulnerability') ||
      lower.includes('firewall') ||
      lower.includes('ufw') ||
      lower.includes('iptables') ||
      lower.includes('fail2ban') ||
      lower.includes('ssh') ||
      lower.includes('nginx') ||
      lower.includes('security audit')
    );
  };

  const handleSendMessage = async (textToSend?: string, modeOverride?: AuditMode) => {
    const rawPrompt = (textToSend || input).trim();
    if ((!rawPrompt && !selectedImage && !attachedDoc) || isStreaming) return;
    if (isListening) {
      abortListening();
    }

    const sessionMode: AuditMode = modeOverride || activeMode;
    if (modeOverride && modeOverride !== activeMode) {
      onChangeMode(modeOverride);
    }

    // Enforce Strict Boundaries on explicit /image, /photo, /video slash commands without charging tokens
    if (/^\/(image|photo|video)\b/i.test(rawPrompt)) {
      setInput('');
      const userMessage: Message = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: rawPrompt,
        timestamp: Date.now(),
        mode: sessionMode,
        isIncognito,
      };
      const declineMessage: Message = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        content: `### Dedicated Cybersecurity & Server-Hardening Auditor\n\n> Aegis AI does **not** generate AI images, artwork, or videos.\n\nPlease paste a **code snippet** (Node.js, Python, PHP, SQL, React), an **API route/config**, or a **Linux/VPS hardening question** so I can calculate your **0–100 Security Health Score** and provide a copy-pasteable fix.`,
        timestamp: Date.now(),
        mode: sessionMode,
        isIncognito,
      };
      const updatedTitle =
        currentSession.messages.length === 0 ? 'Security Audit' : currentSession.title;
      onUpdateSession(
        {
          ...currentSession,
          title: updatedTitle,
          mode: sessionMode,
          isSecurityMode,
          isIncognito,
          messages: [...currentSession.messages, userMessage, declineMessage],
        },
        [userMessage, declineMessage]
      );
      return;
    }

    const isSecurity = isSecurityQuery(rawPrompt, sessionMode);
    const tokenCost = isSecurity ? 4 : 1;

    if (!onConsumeTokens(tokenCost)) {
      onOpenTokensModal();
      return;
    }

    const currentImg = selectedImage;
    const currentDoc = attachedDoc;
    setInput('');
    setSelectedImage(null);
    setAttachedDoc(null);

    let finalPromptContent =
      rawPrompt ||
      (currentImg
        ? 'Scan this screenshot for security vulnerabilities, exposed credentials, or server misconfigurations and give a 0–100 Security Health Score with fixes.'
        : '');
    if (currentDoc) {
      finalPromptContent += `\n\n[Attached File for Security Audit: ${currentDoc.name} (${currentDoc.size})]:\n\`\`\`\n${currentDoc.content.slice(0, 11500)}\n\`\`\``;
    }

    const userMessage: Message = {
      id: `u-${Date.now()}`,
      role: 'user',
      content:
        rawPrompt ||
        (currentImg
          ? `Analyze image: ${currentImg.fileName}`
          : `Analyze attached file: ${currentDoc?.name}`),
      timestamp: Date.now(),
      tokensCost: tokenCost,
      imageData: currentImg || undefined,
      attachedDoc: currentDoc || undefined,
      isSecurityAudit: isSecurity,
      mode: sessionMode,
      isIncognito,
    };

    const newMessages = [...currentSession.messages, userMessage];
    const updatedTitle =
      currentSession.messages.length === 0
        ? rawPrompt.slice(0, 32) || currentImg?.fileName || currentDoc?.name || 'Security Audit'
        : currentSession.title;

    const assistantMsgId = `a-${Date.now() + 1}`;
    const placeholderMsg: Message = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
      tokensCost: tokenCost,
      isSecurityAudit: isSecurity,
      mode: sessionMode,
      isIncognito,
    };

    onUpdateSession({
      ...currentSession,
      title: updatedTitle,
      mode: sessionMode,
      isSecurityMode,
      isIncognito,
      messages: [...newMessages, placeholderMsg],
    });

    setIsStreaming(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: [
            ...newMessages.slice(0, -1).map((m) => ({ role: m.role, content: m.content })),
            { role: 'user', content: finalPromptContent },
          ],
          systemInstruction: currentSession.systemInstruction,
          isSecurityMode: isSecurity,
          isOwner,
          imageData: currentImg,
        }),
      });

      if (!response.ok) throw new Error(`HTTP error ${response.status}`);

      const reader = response.body?.getReader();
      const decoder = new TextDecoder('utf-8');
      if (!reader) throw new Error('No stream body');

      let accumulated = '';
      let sources: GroundingSource[] = [];
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const ev of events) {
          const line = ev.trim();
          if (!line.startsWith('data: ')) continue;
          const jsonStr = line.substring(6).trim();
          if (!jsonStr) continue;

          try {
            const data = JSON.parse(jsonStr);
            if (data.type === 'chunk' && data.text) {
              accumulated += data.text;
              onUpdateSession({
                ...currentSession,
                title: updatedTitle,
                mode: sessionMode,
                isSecurityMode,
                isIncognito,
                messages: [
                  ...newMessages,
                  {
                    id: assistantMsgId,
                    role: 'assistant',
                    content: accumulated,
                    sources: sources.length ? sources : undefined,
                    timestamp: Date.now(),
                    tokensCost: tokenCost,
                    isSecurityAudit: isSecurity,
                    mode: sessionMode,
                    isIncognito,
                  },
                ],
              });
            } else if (data.type === 'sources' && Array.isArray(data.sources)) {
              sources = data.sources;
            } else if (data.type === 'error' && data.message) {
              accumulated = data.message;
            }
          } catch {
            // ignore incomplete JSON line
          }
        }
      }

      const finalAssistantMsg: Message = {
        id: assistantMsgId,
        role: 'assistant',
        content: accumulated || 'Audit completed.',
        sources: sources.length ? sources : undefined,
        timestamp: Date.now(),
        tokensCost: tokenCost,
        isSecurityAudit: isSecurity,
        mode: sessionMode,
        isIncognito,
      };

      onUpdateSession(
        {
          ...currentSession,
          title: updatedTitle,
          mode: sessionMode,
          isSecurityMode,
          isIncognito,
          messages: [...newMessages, finalAssistantMsg],
        },
        [userMessage, finalAssistantMsg]
      );
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        const errMsg: Message = {
          id: assistantMsgId,
          role: 'assistant',
          content: 'Unable to reach audit engine right now. Please try again.',
          timestamp: Date.now(),
          error: true,
          mode: sessionMode,
          isIncognito,
        };
        onUpdateSession(
          {
            ...currentSession,
            mode: sessionMode,
            isSecurityMode,
            isIncognito,
            messages: [...newMessages, errMsg],
          },
          [userMessage, errMsg]
        );
      }
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  sendMessageRef.current = handleSendMessage;

  return (
    <div className="flex-1 min-h-0 flex bg-[#080b12] text-slate-100 overflow-hidden relative">
      {/* Click-Outside Backdrop */}
      {isSidebarOpen && (
        <div
          onClick={onCloseSidebar}
          className="fixed inset-0 top-13 sm:top-14 z-20 bg-black/60 backdrop-blur-[1px] transition-opacity"
          aria-hidden="true"
        />
      )}

      {/* Slide-Over History Drawer (Closed By Default) */}
      <aside
        className={`fixed top-13 sm:top-14 bottom-0 left-0 z-30 w-72 max-w-[85vw] bg-[#0a0e17] border-r border-slate-800 shadow-2xl flex flex-col justify-between transition-transform duration-200 ease-out ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
        }`}
      >
        <div className="p-3 border-b border-slate-800 space-y-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                onNewSession();
                onCloseSidebar();
              }}
              className="flex-1 flex items-center justify-between px-3 py-2 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-semibold border border-emerald-500/30 transition cursor-pointer group"
            >
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-emerald-400 transition" />
                <span>New audit</span>
              </div>
            </button>

            <button
              onClick={onCloseSidebar}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition cursor-pointer"
              title="Close sidebar"
              aria-label="Close sidebar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#070a11] border border-slate-800 text-[11px]">
            <button
              onClick={() => setSidebarTab('chats')}
              className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md font-medium transition cursor-pointer font-mono tabular-nums ${
                sidebarTab === 'chats'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
              <span>History ({historySessions.length})</span>
            </button>
            <button
              onClick={() => setSidebarTab('gallery')}
              className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md font-medium transition cursor-pointer font-mono tabular-nums ${
                sidebarTab === 'gallery'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FolderHeart className="w-3.5 h-3.5 text-cyan-400" />
              <span>Saved ({creations.length})</span>
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
          {sidebarTab === 'chats' ? (
            <>
              <div className="px-2.5 py-1 text-[10px] font-semibold text-slate-500 tracking-wider uppercase font-mono">
                Audit History (All Modes)
              </div>
              {historySessions.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8 px-3 leading-relaxed">
                  No past audits yet. Sessions from OWASP, Linux, Audit, and Incognito modes are saved automatically.
                </p>
              ) : (
                historySessions.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => {
                      onSelectSession(s.id);
                      onCloseSidebar();
                    }}
                    className={`group flex items-center justify-between px-3 py-2 rounded-lg text-xs cursor-pointer transition border ${
                      s.id === currentSession.id
                        ? 'bg-slate-800/80 text-slate-100 font-medium border-slate-700'
                        : 'border-transparent text-slate-400 hover:bg-slate-800/40 hover:text-slate-200'
                    }`}
                  >
                    <div className="min-w-0 pr-2 space-y-0.5">
                      <div className="truncate">{s.title || 'Untitled audit'}</div>
                      <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-mono">
                        <span>
                          {new Date(s.updatedAt).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                        <span>•</span>
                        <span className={s.mode === 'hardening' ? 'text-cyan-400' : 'text-emerald-400'}>
                          {s.mode === 'hardening' ? 'Linux' : 'OWASP'}
                        </span>
                        {s.isIncognito && (
                          <span className="text-sky-400 inline-flex items-center gap-0.5">
                            • <EyeOff className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteSession(s.id);
                      }}
                      className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 p-1 hover:text-red-400 transition cursor-pointer shrink-0"
                      title="Delete audit"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </>
          ) : (
            <div className="space-y-2 p-1">
              <div className="px-1.5 text-[10px] font-semibold text-slate-500 tracking-wider uppercase font-mono">
                Archived Items
              </div>
              {creations.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8 px-2">
                  No archived media records.
                </p>
              ) : (
                creations.map((c) => (
                  <div
                    key={c.id}
                    className="p-2 rounded-lg bg-[#080b12] border border-slate-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
                      <span className="text-cyan-400">{c.type.toUpperCase()}</span>
                      <button
                        onClick={() => onDeleteCreation(c.id)}
                        className="text-slate-500 hover:text-red-400 cursor-pointer"
                        title="Remove item"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    {c.type === 'image' ? (
                      <img
                        src={c.url.startsWith('http') ? `/api/image/proxy?url=${encodeURIComponent(c.url)}` : c.url}
                        alt={c.prompt}
                        referrerPolicy="no-referrer"
                        className="w-full h-24 object-cover rounded bg-black"
                      />
                    ) : (
                      <video
                        src={c.url}
                        poster={c.thumbnailUrl}
                        controls
                        playsInline
                        muted
                        className="w-full h-24 object-cover rounded bg-black"
                      />
                    )}
                    <p className="text-[11px] text-slate-300 line-clamp-2">{c.prompt}</p>
                    <a
                      href={c.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      download
                      className="inline-flex items-center gap-1 text-[10px] text-cyan-400 hover:text-cyan-300"
                    >
                      <Download className="w-3 h-3" />
                      <span>Download</span>
                    </a>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <div className="p-3 border-t border-slate-800 bg-[#070a11] space-y-1.5 shrink-0">
          {/* Mobile quick access toggles (mirrored for 320px–767px screens where top navbar stays uncluttered) */}
          <div className="grid grid-cols-2 gap-1.5 md:hidden">
            <button
              onClick={onToggleIncognito}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                isIncognito
                  ? 'bg-sky-500/15 border-sky-500/45 text-sky-300'
                  : 'bg-[#0c111b] border-slate-800 text-slate-300'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>Incognito</span>
            </button>

            <button
              onClick={onToggleSecurityMode}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                isSecurityMode
                  ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                  : 'bg-[#0c111b] border-slate-800 text-slate-300'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Audit Mode</span>
            </button>
          </div>

          <button
            onClick={() => {
              onOpenTokensModal();
              onCloseSidebar();
            }}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#0c111b] hover:bg-slate-800/70 border border-slate-800 text-xs text-slate-300 transition cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Coins className="w-4 h-4 text-emerald-400" />
              <span>Audit Quota</span>
            </div>
            <span className="font-mono tabular-nums text-emerald-300 font-semibold">
              {isUnlimited ? 'Unlimited' : `${tokenAccount.tokensRemaining} / 250`}
            </span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => {
                setShowSettings(true);
                onCloseSidebar();
              }}
              className="flex-1 flex items-center justify-between px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 transition cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-cyan-400" />
                <span>Instructions</span>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
            </button>

            <button
              onClick={() => {
                onOpenInstall();
                onCloseSidebar();
              }}
              className="sm:hidden flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs text-cyan-300 bg-[#0c111b] border border-slate-800 hover:border-cyan-500/40 transition cursor-pointer shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Install</span>
            </button>
          </div>

          {onOpenCompliance && (
            <button
              onClick={() => {
                onOpenCompliance();
                onCloseSidebar();
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-emerald-300 hover:bg-slate-800/50 transition cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-emerald-400" />
                <span>Privacy &amp; DPDP Data</span>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
            </button>
          )}

          {isOwner && onOpenAdminPanel && (
            <button
              onClick={() => {
                onOpenAdminPanel();
                onCloseSidebar();
              }}
              className="md:hidden w-full flex items-center justify-between px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/35 text-xs font-semibold text-amber-300 transition cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-400" />
                <span>Owner Hub</span>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-amber-400/70" />
            </button>
          )}
        </div>
      </aside>

      {/* Main DevSecOps Audit Viewport */}
      <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#080b12] overflow-hidden relative">
        <div
          className={`flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col ${
            currentSession.messages.length === 0 ? 'aegis-grid-bg' : 'space-y-5'
          }`}
        >
          {currentSession.messages.length === 0 ? (
            <div className="max-w-xl mx-auto w-full my-auto py-3 sm:py-6 space-y-5 sm:space-y-6">
              {/* Sleek Focused Home Hero (Lightweight & Mobile-Proof) */}
              <div className="text-center space-y-2.5 sm:space-y-3">
                <div className="inline-flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-[#0d1421] border border-emerald-500/35 shadow-sm">
                  <img src="/logo.svg" alt="Aegis AI" className="w-6 h-6 sm:w-7 sm:h-7 object-contain" />
                </div>

                <div className="space-y-1.5">
                  <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-slate-100 text-balance">
                    Secure your code &amp; servers
                  </h1>
                  <p className="text-slate-400 text-xs sm:text-sm max-w-md mx-auto leading-relaxed">
                    Instant OWASP Top 10 audits, 0–100 Security Health Scores, and Linux hardening patches.
                  </p>
                </div>

                {/* Unboxed Capability Strip (Zero Bulky Grids) */}
                <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[11px] font-mono text-slate-500 pt-0.5">
                  <span className="text-emerald-400/90">OWASP Top 10</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>0–100 Health Score</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>Exact Patches</span>
                  <span aria-hidden="true">&middot;</span>
                  <span className="text-cyan-400/90">Ubuntu &amp; SSH</span>
                </div>
              </div>

              {/* Clean Single-Surface Quick Audit List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-medium text-slate-400">
                    Quick Audits
                  </span>
                  <button
                    onClick={() => setShowSecurityCommands(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 hover:text-emerald-300 transition cursor-pointer"
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    <span>Commands Library</span>
                  </button>
                </div>

                <div className="rounded-xl border border-slate-800/90 bg-[#0b1019]/85 divide-y divide-slate-800/80 overflow-hidden">
                  {QUICK_STARTERS.map((starter) => (
                    <button
                      key={starter.id}
                      onClick={() => handleSendMessage(starter.prompt, starter.mode)}
                      className="w-full text-left px-3.5 py-2.5 sm:py-3 hover:bg-[#101828] transition cursor-pointer group flex items-center justify-between gap-3 min-h-[46px]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-medium text-slate-100 group-hover:text-emerald-300 transition truncate">
                          {starter.label}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {starter.subtitle}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-mono text-slate-500 whitespace-nowrap">
                          {starter.mode === 'hardening' ? 'Linux · 4T' : 'OWASP · 1T'}
                        </span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-emerald-400 transition shrink-0" />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-5">
              {currentSession.messages.map((message) => {
                const isUser = message.role === 'user';
                return (
                  <div
                    key={message.id}
                    className={`flex gap-2.5 sm:gap-3.5 ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isUser && (
                      <div className="w-7 h-7 rounded-lg bg-[#0d1522] border border-emerald-500/35 shrink-0 mt-1 flex items-center justify-center">
                        <Shield className="w-3.5 h-3.5 text-emerald-400" />
                      </div>
                    )}

                    <div
                      className={`relative group min-w-0 max-w-[92%] sm:max-w-[84%] text-xs sm:text-sm leading-relaxed ${
                        isUser
                          ? 'bg-[#111927] border border-slate-700/80 text-slate-100 rounded-2xl px-3.5 sm:px-4 py-2.5'
                          : 'text-slate-200 pl-0.5 pt-0.5 flex-1'
                      }`}
                    >
                      {message.attachedDoc && (
                        <div className="mb-2 p-2 rounded-lg bg-[#080b12] border border-slate-700/80 flex items-center gap-2 text-xs text-cyan-300">
                          <FileText className="w-4 h-4 text-cyan-400 shrink-0" />
                          <div className="truncate flex-1">
                            <span className="font-medium font-mono">{message.attachedDoc.name}</span>
                            <span className="text-[10px] text-slate-400 ml-2 font-mono">
                              ({message.attachedDoc.size})
                            </span>
                          </div>
                        </div>
                      )}

                      {message.imageData && (
                        <div className="mb-2 rounded-lg overflow-hidden border border-slate-700/80 max-w-xs">
                          <img
                            src={message.imageData.base64}
                            alt="Uploaded attachment"
                            className="w-full max-h-48 object-cover"
                          />
                        </div>
                      )}

                      {isUser ? (
                        <div>
                          <p className="whitespace-pre-wrap break-words">{message.content}</p>
                          {message.tokensCost && (
                            <div className="text-[10px] text-slate-400 text-right mt-1.5 font-mono tabular-nums flex items-center justify-end gap-1.5">
                              {message.isIncognito && (
                                <span className="text-sky-400 flex items-center gap-0.5">
                                  <EyeOff className="w-2.5 h-2.5" /> Incognito
                                </span>
                              )}
                              {message.isSecurityAudit && (
                                <span className="text-emerald-400 font-semibold flex items-center gap-0.5">
                                  <ShieldCheck className="w-3 h-3" /> Security Audit
                                </span>
                              )}
                              <span>• {message.tokensCost}T</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="min-w-0">
                          {message.content ? (
                            <MarkdownRenderer content={message.content} />
                          ) : (
                            <div className="flex items-center gap-2 text-slate-400 py-1 text-xs font-mono">
                              <Loader2 className="w-3.5 h-3.5 text-emerald-400 animate-spin" />
                              <span>Auditing code &amp; generating secure patch...</span>
                            </div>
                          )}

                          {message.sources && message.sources.length > 0 && (
                            <div className="mt-2.5 pt-2 border-t border-slate-800 flex flex-wrap gap-1.5">
                              {message.sources.slice(0, 5).map((src, sIdx) => (
                                <a
                                  key={sIdx}
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0c121e] hover:bg-slate-800 border border-slate-800 text-[10px] text-cyan-300 max-w-[200px] truncate"
                                >
                                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                  <span className="truncate">{src.title || src.url}</span>
                                </a>
                              ))}
                            </div>
                          )}

                          {message.content && (
                            <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500">
                              <div className="flex items-center gap-1.5">
                                <button
                                  onClick={() => handleCopyMessage(message.content, message.id)}
                                  className="p-1.5 rounded-md hover:text-slate-200 hover:bg-slate-800/70 transition cursor-pointer flex items-center gap-1"
                                  title="Copy audit report"
                                >
                                  {copiedMessageId === message.id ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>

                                <button
                                  onClick={() => toggleSpeech(message.content, message.id)}
                                  className="p-1.5 rounded-md hover:text-slate-200 hover:bg-slate-800/70 transition cursor-pointer"
                                  title="Read aloud"
                                >
                                  {speakingMessageId === message.id ? (
                                    <VolumeX className="w-3.5 h-3.5 text-emerald-400" />
                                  ) : (
                                    <Volume2 className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>

                              {message.tokensCost && (
                                <span className="font-mono tabular-nums text-[10px] text-slate-500">
                                  {message.tokensCost}T
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Bottom Prompt Console */}
        <div className="shrink-0 px-2.5 pt-2 sm:px-4 sm:pt-3 bg-[#080b12]/95 border-t border-slate-800/80 safe-bottom">
          <div className="max-w-2xl mx-auto space-y-1.5 sm:space-y-2">
            {/* Single-Line Scrollable Mode Toolbar */}
            <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar px-0.5">
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d121c] border border-slate-800 text-[11px] sm:text-xs shrink-0">
                  <button
                    onClick={() => onChangeMode('audit')}
                    className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-md font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                      activeMode === 'audit'
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="hidden sm:inline">Code / OWASP</span>
                    <span className="sm:hidden">OWASP</span>
                    <span className="text-[10px] text-emerald-400/80 font-mono tabular-nums">1T</span>
                  </button>

                  <button
                    onClick={() => onChangeMode('hardening')}
                    className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-md font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                      activeMode === 'hardening'
                        ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/35'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    <Server className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span>Linux</span>
                    <span className="text-[10px] text-cyan-400/80 font-mono tabular-nums">4T</span>
                  </button>
                </div>

                <button
                  onClick={() => setShowSecurityCommands(true)}
                  className="flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg bg-[#0d1520] hover:bg-emerald-500/15 border border-emerald-500/35 text-[11px] sm:text-xs font-semibold text-emerald-300 transition cursor-pointer whitespace-nowrap shrink-0"
                  title="Browse & insert Linux hardening commands"
                >
                  <Terminal className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="hidden sm:inline">Security Commands</span>
                  <span className="sm:hidden">Commands</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 ml-auto shrink-0">
                {isIncognito && (
                  <button
                    onClick={onToggleIncognito}
                    className="inline-flex items-center gap-1 text-[10px] font-mono text-sky-300 bg-sky-500/10 border border-sky-500/30 px-2 py-0.5 rounded-md cursor-pointer whitespace-nowrap shrink-0"
                    title="Click to disable Incognito Mode"
                  >
                    <EyeOff className="w-3 h-3 shrink-0" />
                    <span>Incognito</span>
                  </button>
                )}

                <button
                  onClick={onOpenTokensModal}
                  className="hidden sm:flex items-center gap-1 text-[11px] text-slate-400 hover:text-emerald-300 transition font-mono tabular-nums cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <Coins className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{isUnlimited ? '∞' : `${tokenAccount.tokensRemaining}T`}</span>
                </button>
              </div>
            </div>

            {secretScan.hasSecrets && (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200">
                <div className="flex items-center gap-1.5 min-w-0">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">
                    Live secret detected ({secretScan.labels.slice(0, 2).join(', ')})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (input) setInput((prev) => redactSensitiveSecrets(prev));
                    if (attachedDoc) {
                      setAttachedDoc((prev) =>
                        prev ? { ...prev, content: redactSensitiveSecrets(prev.content) } : prev
                      );
                    }
                  }}
                  className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Mask Secrets
                </button>
              </div>
            )}

            {attachedDoc && (
              <div className="flex items-center gap-2 p-1.5 px-3 rounded-lg bg-[#0c1420] border border-cyan-500/35 text-xs text-cyan-200 w-fit max-w-full">
                <FileText className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="truncate font-mono">
                  {attachedDoc.name} ({attachedDoc.size})
                </span>
                <button
                  onClick={() => setAttachedDoc(null)}
                  className="p-0.5 hover:text-red-400 text-slate-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {selectedImage && (
              <div className="flex items-center gap-2 p-1.5 px-3 rounded-lg bg-[#0d121c] border border-slate-700 text-xs text-slate-200 w-fit max-w-full">
                <ImageIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate">{selectedImage.fileName}</span>
                <button
                  onClick={() => setSelectedImage(null)}
                  className="p-0.5 hover:text-red-400 text-slate-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {speechError && (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-red-500/10 border border-red-500/35 text-[11px] text-red-200"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <MicOff className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  <span className="truncate">{speechError}</span>
                </div>
                <button
                  type="button"
                  onClick={clearSpeechError}
                  className="p-0.5 text-red-300 hover:text-white cursor-pointer shrink-0"
                  aria-label="Dismiss voice error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {isListening && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-[11px] text-emerald-200"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate font-medium">
                    {interimTranscript
                      ? `Listening: "${interimTranscript}"`
                      : 'Listening — speak your security command...'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSpeechLang(speechLang === 'en-IN' ? 'en-US' : 'en-IN')}
                    className="px-1.5 py-0.5 rounded border border-emerald-500/35 bg-[#080b12]/70 text-[10px] font-mono text-emerald-300 hover:bg-emerald-500/20 transition cursor-pointer whitespace-nowrap"
                    title="Switch speech recognition accent"
                  >
                    {speechLang === 'en-IN' ? 'EN-IN' : 'EN-US'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutoSendVoice((prev) => !prev)}
                    aria-pressed={autoSendVoice}
                    className={`px-2 py-0.5 rounded border text-[10px] font-medium transition cursor-pointer whitespace-nowrap ${
                      autoSendVoice
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-semibold'
                        : 'bg-[#080b12]/70 text-slate-300 border-slate-700 hover:border-emerald-500/40'
                    }`}
                    title="Automatically submit command when voice stops"
                  >
                    Auto-send
                  </button>
                  <button
                    type="button"
                    onClick={stopListening}
                    className="px-2 py-0.5 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 text-red-200 font-semibold transition cursor-pointer whitespace-nowrap"
                  >
                    Stop
                  </button>
                </div>
              </div>
            )}

            {/* Main Input Capsule */}
            <div className="relative flex items-end bg-[#0d121c] rounded-xl border border-slate-800 focus-within:border-emerald-500/55 focus-within:ring-2 focus-within:ring-emerald-500/10 transition p-1.5 sm:p-2">
              <input
                type="file"
                ref={docInputRef}
                onChange={handleDocumentSelect}
                accept=".txt,.md,.json,.csv,.log,.sh,.py,.yml,.yaml,.html,.js,.ts,.env,.conf,.nginx,.sql,.php,.go,.rb,.java"
                className="hidden"
              />
              <button
                onClick={() => docInputRef.current?.click()}
                disabled={isStreaming}
                className="p-2 text-slate-400 hover:text-cyan-300 hover:bg-slate-800/70 rounded-lg transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                title="Attach code or config file"
                aria-label="Attach code or config file"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <input
                type="file"
                ref={fileInputRef}
                onChange={handleImageSelect}
                accept="image/*"
                className="hidden"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isStreaming}
                className="p-2 text-slate-400 hover:text-emerald-300 hover:bg-slate-800/70 rounded-lg transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                title="Attach screenshot"
                aria-label="Attach screenshot"
              >
                <ImageIcon className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={toggleVoiceInput}
                disabled={isStreaming}
                aria-pressed={isListening}
                aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
                className={`p-2 rounded-lg transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                  isListening
                    ? 'text-red-300 bg-red-500/15 border border-red-500/40'
                    : isSpeechSupported
                      ? 'text-slate-400 hover:text-emerald-300 hover:bg-slate-800/70 border border-transparent'
                      : 'text-slate-600 hover:text-slate-400 hover:bg-slate-800/40 border border-transparent'
                }`}
                title={
                  isListening
                    ? 'Stop voice input (Esc)'
                    : isSpeechSupported
                      ? 'Dictate security command with microphone'
                      : 'Voice input unavailable in this browser'
                }
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                placeholder={
                  isListening
                    ? 'Listening via microphone... speak your security command'
                    : activeMode === 'hardening' || isSecurityMode
                      ? 'Ask for Ubuntu/Debian SSH, UFW firewall, or VPS hardening (4T)...'
                      : 'Paste code, API route, or config file for OWASP audit & 0–100 score...'
                }
                rows={1}
                disabled={isStreaming}
                className="flex-1 min-w-0 bg-transparent py-1.5 sm:py-2 px-2 text-xs sm:text-sm text-slate-100 placeholder-slate-500 focus:outline-none resize-none max-h-36 min-h-[34px] leading-relaxed"
              />

              <div className="pb-0.5 pr-0.5 shrink-0">
                {isStreaming ? (
                  <button
                    onClick={stopGeneration}
                    className="p-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-100 transition cursor-pointer"
                    title="Stop audit"
                  >
                    <div className="w-3.5 h-3.5 bg-slate-100 rounded-xs" />
                  </button>
                ) : (
                  <button
                    onClick={() => handleSendMessage()}
                    disabled={!input.trim() && !selectedImage && !attachedDoc}
                    className={`p-2 rounded-lg transition cursor-pointer ${
                      input.trim() || selectedImage || attachedDoc
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold'
                        : 'bg-slate-800/70 text-slate-600 cursor-not-allowed'
                    }`}
                    aria-label="Send security audit"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <p className="hidden sm:block text-center text-[10px] font-mono text-slate-500">
              Aegis AI DevSecOps &bull; OWASP Code/Config Audit: 1T &bull; Linux/VPS Hardening: 4T &bull; All Modes Saved to Database
            </p>
          </div>
        </div>
      </main>

      {/* Custom Instructions Modal */}
      {showSettings && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => setShowSettings(false)}
        >
          <div
            className="w-full max-w-md bg-[#0c111b] border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-emerald-400" />
                <h3 className="font-semibold text-sm text-slate-100">Audit Instructions</h3>
              </div>
              <button
                onClick={() => setShowSettings(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-slate-300 font-medium">
                Custom guidelines for your security audit reports
              </label>
              <textarea
                value={currentSession.systemInstruction || ''}
                onChange={(e) =>
                  onUpdateSession({
                    ...currentSession,
                    systemInstruction: e.target.value,
                  })
                }
                rows={4}
                placeholder="e.g. Prioritize Node.js Express and PostgreSQL parameterized patches for Ubuntu 24.04."
                className="w-full bg-[#080b12] border border-slate-800 rounded-xl p-3 text-xs text-slate-200 focus:outline-none focus:border-emerald-500/50"
              />
            </div>

            <div className="flex justify-end pt-1">
              <button
                onClick={() => setShowSettings(false)}
                className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      <SecurityCommandsModal
        isOpen={showSecurityCommands}
        onClose={() => setShowSecurityCommands(false)}
        onInsertCommand={(cmd) => {
          onChangeMode('hardening');
          setInput((prev) => (prev.trim() ? `${prev.trimEnd()}\n${cmd}` : cmd));
          setTimeout(() => textareaRef.current?.focus(), 50);
        }}
      />
    </div>
  );
};
