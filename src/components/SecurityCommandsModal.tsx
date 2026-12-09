import React, { useState, useEffect, useMemo } from 'react';
import {
  Terminal,
  Search,
  X,
  Copy,
  Check,
  CornerDownLeft,
  ShieldCheck,
  KeyRound,
  Flame,
  Lock,
  Activity,
} from 'lucide-react';

export interface HardeningCommand {
  id: string;
  title: string;
  category: 'Firewall' | 'SSH & Keys' | 'Fail2ban' | 'Permissions' | 'Network & System';
  summary: string;
  command: string;
  tags: string[];
}

const HARDENING_COMMANDS: HardeningCommand[] = [
  {
    id: 'ufw-baseline',
    title: 'Enable UFW Default-Deny Firewall',
    category: 'Firewall',
    summary: 'Block all unsolicited inbound traffic while keeping SSH open.',
    command:
      'sudo ufw default deny incoming && sudo ufw default allow outgoing && sudo ufw allow OpenSSH && sudo ufw enable && sudo ufw status verbose',
    tags: ['ufw', 'firewall', 'ports', 'ubuntu', 'debian'],
  },
  {
    id: 'ufw-web',
    title: 'Allow HTTP & HTTPS Web Ports',
    category: 'Firewall',
    summary: 'Open standard web ports 80 and 443 cleanly on Ubuntu/Debian.',
    command: 'sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw status numbered',
    tags: ['ufw', 'http', 'https', 'nginx', 'firewall'],
  },
  {
    id: 'ufw-ssh-limit',
    title: 'Rate-Limit SSH Brute-Force',
    category: 'Firewall',
    summary: 'Throttle repeated SSH login attempts from the same IP address.',
    command: "sudo ufw limit OpenSSH comment 'Rate-limit SSH brute-force'",
    tags: ['ufw', 'ssh', 'brute-force', 'rate-limit', 'firewall'],
  },
  {
    id: 'ssh-ed25519',
    title: 'Generate Ed25519 SSH Key Pair',
    category: 'SSH & Keys',
    summary: 'Create a modern high-strength SSH key for key rotation or deploy access.',
    command: 'ssh-keygen -t ed25519 -a 100 -f ~/.ssh/id_ed25519_aegis -C "aegis-rotate-$(date +%F)"',
    tags: ['ssh', 'key', 'rotation', 'ed25519', 'keygen'],
  },
  {
    id: 'ssh-rotate-keys',
    title: 'Backup & Rotate Authorized SSH Keys',
    category: 'SSH & Keys',
    summary: 'Back up authorized_keys, append a new public key, and lock file permissions.',
    command:
      'cp ~/.ssh/authorized_keys ~/.ssh/authorized_keys.bak && chmod 700 ~/.ssh && chmod 600 ~/.ssh/authorized_keys',
    tags: ['ssh', 'key rotation', 'authorized_keys', 'chmod'],
  },
  {
    id: 'ssh-harden-config',
    title: 'Disable Root & Password SSH Logins',
    category: 'SSH & Keys',
    summary: 'Enforce SSH key-only authentication and block direct root login.',
    command:
      "sudo sed -i 's/^#\\?PermitRootLogin.*/PermitRootLogin no/; s/^#\\?PasswordAuthentication.*/PasswordAuthentication no/; s/^#\\?PubkeyAuthentication.*/PubkeyAuthentication yes/' /etc/ssh/sshd_config && sudo sshd -t && sudo systemctl reload sshd",
    tags: ['ssh', 'sshd', 'root', 'password', 'hardening'],
  },
  {
    id: 'fail2ban-setup',
    title: 'Install & Enable Fail2ban Protection',
    category: 'Fail2ban',
    summary: 'Automatically ban attacker IPs after repeated failed auth attempts.',
    command:
      'sudo apt update && sudo apt install -y fail2ban && sudo systemctl enable --now fail2ban && sudo fail2ban-client status sshd',
    tags: ['fail2ban', 'ssh', 'ban', 'brute-force', 'intrusion'],
  },
  {
    id: 'fail2ban-unban',
    title: 'Inspect or Unban IP in Fail2ban',
    category: 'Fail2ban',
    summary: 'View currently banned IPs in the SSH jail and unban a specific IP if needed.',
    command: 'sudo fail2ban-client status sshd && sudo fail2ban-client set sshd unbanip <IP_ADDRESS>',
    tags: ['fail2ban', 'unban', 'sshd', 'ip'],
  },
  {
    id: 'env-permissions',
    title: 'Lock Down .env Secret File Permissions',
    category: 'Permissions',
    summary: 'Restrict .env secrets so other local users or processes cannot read API keys.',
    command: 'chmod 600 .env && ls -la .env',
    tags: ['env', 'secrets', 'api key', 'chmod', 'permissions'],
  },
  {
    id: 'suid-audit',
    title: 'Audit SUID Binaries & World-Writable Files',
    category: 'Permissions',
    summary: 'Spot risky privilege-escalation binaries or world-writable files on Linux.',
    command: 'sudo find / -xdev \\( -perm -4000 -o -perm -0002 \\) -type f 2>/dev/null',
    tags: ['suid', 'permissions', 'privilege', 'audit', 'find'],
  },
  {
    id: 'open-ports',
    title: 'List All Listening Ports & Processes',
    category: 'Network & System',
    summary: 'Check which services are exposed externally (0.0.0.0) on your VPS.',
    command: 'sudo ss -tulnp',
    tags: ['ports', 'ss', 'netstat', 'network', 'listening'],
  },
  {
    id: 'unattended-upgrades',
    title: 'Enable Automatic Security Patches',
    category: 'Network & System',
    summary: 'Keep Ubuntu/Debian patched automatically against critical CVEs.',
    command:
      'sudo apt update && sudo apt install -y unattended-upgrades && sudo dpkg-reconfigure -plow unattended-upgrades',
    tags: ['updates', 'cve', 'patch', 'apt', 'ubuntu', 'debian'],
  },
  {
    id: 'sudo-audit',
    title: 'Audit Root-UID & Sudo Group Accounts',
    category: 'Network & System',
    summary: 'Verify no unauthorized backdoor accounts have UID 0 or sudo privileges.',
    command: "awk -F: '$3 == 0 {print $1}' /etc/passwd && getent group sudo",
    tags: ['users', 'sudo', 'root', 'accounts', 'audit'],
  },
];

const CATEGORIES = ['All', 'Firewall', 'SSH & Keys', 'Fail2ban', 'Permissions', 'Network & System'] as const;

interface SecurityCommandsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertCommand: (commandText: string) => void;
}

export const SecurityCommandsModal: React.FC<SecurityCommandsModalProps> = ({
  isOpen,
  onClose,
  onInsertCommand,
}) => {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<(typeof CATEGORIES)[number]>('All');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return HARDENING_COMMANDS.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.command.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [search, selectedCategory]);

  if (!isOpen) return null;

  const handleCopy = (item: HardeningCommand) => {
    navigator.clipboard.writeText(item.command);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const getCategoryIcon = (cat: HardeningCommand['category']) => {
    switch (cat) {
      case 'Firewall':
        return <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
      case 'SSH & Keys':
        return <KeyRound className="w-3.5 h-3.5 text-cyan-400 shrink-0" />;
      case 'Fail2ban':
        return <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
      case 'Permissions':
        return <Lock className="w-3.5 h-3.5 text-purple-400 shrink-0" />;
      default:
        return <Activity className="w-3.5 h-3.5 text-blue-400 shrink-0" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88dvh] flex flex-col bg-[#0c111b] border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-3.5 sm:p-5 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-[#080b12]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 shrink-0">
              <Terminal className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-base text-slate-100 truncate">
                Security Commands Library
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                Search Linux hardening commands &amp; insert directly into chat
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
            aria-label="Close Security Commands"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        {/* Search & Category Filters */}
        <div className="p-3 sm:p-4 border-b border-slate-800 space-y-2.5 shrink-0 bg-[#0a0f18]">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search firewall, SSH key rotation, fail2ban, ports, chmod..."
              className="w-full bg-[#05080f] border border-slate-800 focus:border-emerald-500/50 rounded-xl pl-9 pr-8 py-2 text-xs sm:text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-2.5 p-0.5 text-slate-500 hover:text-slate-200 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                    : 'bg-[#080b12] text-slate-400 border border-slate-800 hover:text-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Command List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-2.5">
          {filtered.length === 0 ? (
            <div className="text-center py-10 text-xs text-slate-500">
              No matching hardening commands found for &ldquo;{search}&rdquo;.
            </div>
          ) : (
            filtered.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-xl bg-[#080b12] border border-slate-800 hover:border-emerald-500/35 transition space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {getCategoryIcon(item.category)}
                      <span className="font-semibold text-xs sm:text-sm text-slate-100">
                        {item.title}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-800/80 text-slate-400">
                        {item.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">{item.summary}</p>
                  </div>
                </div>

                <pre className="p-2.5 rounded-lg bg-[#05080f] border border-slate-800/80 text-[11px] font-mono text-emerald-300 overflow-x-auto whitespace-pre-wrap break-all">
                  <code>{item.command}</code>
                </pre>

                <div className="flex items-center justify-end gap-2 pt-0.5">
                  <button
                    onClick={() => handleCopy(item)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-200 font-medium transition cursor-pointer"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        <span className="text-emerald-300">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => {
                      onInsertCommand(item.command);
                      onClose();
                    }}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-[11px] text-emerald-300 font-semibold transition cursor-pointer"
                  >
                    <CornerDownLeft className="w-3 h-3" />
                    <span>Insert in Chat</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
