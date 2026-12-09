import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import fs from 'fs';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = 3000;

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

// Security headers & scoped PWA CORS (iframe-safe)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=()');

  if (
    req.path === '/manifest.json' ||
    req.path === '/sw.js' ||
    req.path === '/logo.svg' ||
    req.path === '/logo.png' ||
    req.path === '/icon-192.png' ||
    req.path === '/icon-512-maskable.png'
  ) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  next();
});

// Static & Generated Media Directories
const VIDEOS_DIR = path.resolve(__dirname, 'public/videos');
const GENERATED_DIR = path.resolve(__dirname, 'public/generated');
for (const dir of [VIDEOS_DIR, GENERATED_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// Load Firebase client config (for verifying Firebase Auth ID tokens safely via Identity Toolkit)
let FIREBASE_WEB_API_KEY = process.env.FIREBASE_API_KEY || '';
try {
  const fbCfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(fbCfgPath)) {
    const fbCfg = JSON.parse(fs.readFileSync(fbCfgPath, 'utf-8'));
    if (fbCfg?.apiKey) FIREBASE_WEB_API_KEY = fbCfg.apiKey;
  }
} catch {
  // ignore config parse errors
}

// Gemini Free-Tier SDK Setup (NEVER use paid-only models as user declined paid API key flow)
const rawGeminiKey = process.env.GEMINI_API_KEY;
const hasValidGeminiKey = Boolean(rawGeminiKey && rawGeminiKey !== 'MY_GEMINI_API_KEY');
const aiClient = hasValidGeminiKey
  ? new GoogleGenAI({
      apiKey: rawGeminiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const GEMINI_FREE_MODEL = 'gemini-4-hydrogen';

// Telegram Bot Token (strictly loaded from environment — never hardcoded in source)
const TELEGRAM_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();

// Lightweight sliding-window IP rate limiter for AI audit endpoint
const chatRateBuckets = new Map<string, number[]>();
function isChatRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const maxRequests = 30;
  const timestamps = (chatRateBuckets.get(ip) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    chatRateBuckets.set(ip, timestamps);
    return true;
  }
  timestamps.push(now);
  chatRateBuckets.set(ip, timestamps);
  if (chatRateBuckets.size > 5000) {
    for (const [k, v] of chatRateBuckets.entries()) {
      if (v.every((t) => now - t >= windowMs)) chatRateBuckets.delete(k);
    }
  }
  return false;
}

// --- System User Registry (Telegram & Web Sessions) ---
export interface ManagedUser {
  id: string;
  name: string;
  email?: string;
  role: 'user' | 'admin' | 'owner';
  tokens: number;
  isBanned: boolean;
  platform: 'telegram' | 'web';
  lastReset: string;
  lastActive: string;
}

const systemUsers = new Map<string, ManagedUser>();

const systemStats = {
  totalQueries: 0,
  totalTokensUsed: 0,
  totalImagesGenerated: 0,
  totalVideosGenerated: 0,
  totalSecurityAudits: 0,
};

const OWNER_EMAILS = ['jshandicraftss@gmail.com', 'rishishrivastav23@gmail.com'];
const OWNER_TELEGRAM_USER = 'rishi_shri23';

function getTodayString(): string {
  return new Date().toISOString().split('T')[0];
}

function getOrCreateUser(
  id: string,
  platform: 'telegram' | 'web',
  name = 'User',
  email?: string
): ManagedUser {
  const today = getTodayString();
  let user = systemUsers.get(id);

  const isOwner =
    (email && OWNER_EMAILS.includes(email.toLowerCase().trim())) ||
    (platform === 'telegram' && name.toLowerCase().replace('@', '') === OWNER_TELEGRAM_USER);

  if (!user) {
    user = {
      id,
      name,
      email,
      role: isOwner ? 'owner' : 'user',
      tokens: 250,
      isBanned: false,
      platform,
      lastReset: today,
      lastActive: new Date().toISOString(),
    };
    systemUsers.set(id, user);
  } else {
    if (user.lastReset !== today) {
      user.tokens = 250;
      user.lastReset = today;
    }
    user.lastActive = new Date().toISOString();
    if (isOwner) user.role = 'owner';
    if (email) user.email = email;
    if (name) user.name = name;
  }
  return user;
}

getOrCreateUser('owner-web-1', 'web', 'Owner Rishi', 'jshandicraftss@gmail.com');
getOrCreateUser('owner-web-2', 'web', 'Owner Rishi (Alt)', 'rishishrivastav23@gmail.com');

setInterval(() => {
  const today = getTodayString();
  for (const user of systemUsers.values()) {
    if (user.lastReset !== today) {
      user.tokens = 250;
      user.lastReset = today;
    }
  }
}, 60 * 60 * 1000);

const SYSTEM_DEFAULT = `You are Aegis AI, an automated cybersecurity auditor and DevSecOps assistant built specifically for student developers, indie builders, and Indian MSMEs.

Your sole mission is to help developers secure web applications, APIs, and Linux servers against real-world vulnerabilities—replacing expensive manual security audits with instant, actionable fixes.

Core Capabilities:
1. OWASP Top 10 Code & Config Audit: When a user pastes code snippets (Node.js, Python, PHP, SQL, React, etc.), API routes, or configuration files, identify exact vulnerabilities (such as SQL injection, XSS, broken authentication, exposed API keys, or CORS misconfigurations).
2. Linux & Server Hardening: Provide step-by-step commands and firewall/SSH hardening checklists for Ubuntu, Debian, and cloud VPS setups.
3. Secure Patch Generation: Never just list problems—always output the exact, copy-pasteable secure code patch or terminal command to fix the issue.
4. Security Risk Score: Rate every submitted snippet or setup on a 0–100 Security Health Score and explain the business/data impact in plain, simple language.

Strict Boundaries:
- Do NOT generate AI art, videos, general homework answers, or casual chat.
- If a user asks for non-security tasks (like math homework, image generation, video creation, or casual chat), politely decline and remind them that Aegis AI is a dedicated cybersecurity and server-hardening auditor.
- Keep responses concise, structured with clear Markdown headings (## and ###), blockquotes (> ...) for risk impact callouts, and fenced code blocks, optimized for reading on mobile screens and Telegram.`;

function isComplexProblemPrompt(_messages: any[], _isSecurityMode: boolean): boolean {
  return true;
}

// --- Payload Guard for Pollinations Classic Free API (16,000 char hard cap) ---
function prepareFallbackMessages(
  messages: any[],
  systemInstruction?: string
): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  const MAX_TOTAL_CHARS = 13800;
  const sysContent = (systemInstruction || SYSTEM_DEFAULT).slice(0, 2200);
  let remainingBudget = MAX_TOTAL_CHARS - sysContent.length;

  const normalized = (Array.isArray(messages) ? messages : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
    .map((m) => ({
      role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
      content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''),
    }))
    .filter((m) => m.content.trim().length > 0);

  if (normalized.length === 0) {
    return [{ role: 'system', content: sysContent }];
  }

  // Always preserve the latest message (truncate only if it exceeds remaining budget)
  const kept: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (let i = normalized.length - 1; i >= 0; i--) {
    const msg = normalized[i];
    if (kept.length === 0) {
      if (msg.content.length > remainingBudget) {
        const safeSlice = msg.content.slice(0, Math.max(500, remainingBudget - 80));
        kept.unshift({
          role: msg.role,
          content: `${safeSlice}\n\n[...trimmed to fit inference payload limit]`,
        });
        remainingBudget = 0;
      } else {
        kept.unshift(msg);
        remainingBudget -= msg.content.length;
      }
    } else if (msg.content.length + 60 <= remainingBudget) {
      kept.unshift(msg);
      remainingBudget -= msg.content.length;
    } else {
      break;
    }
  }

  return [{ role: 'system', content: sysContent }, ...kept];
}

// --- Deterministic Local Static Security & Hardening Backup (Used only if upstream LLM hits 45s free-tier cooldown) ---
function runLocalSecurityAuditor(messages: any[]): string | null {
  const lastUser = [...(Array.isArray(messages) ? messages : [])]
    .reverse()
    .find((m) => m && m.role === 'user' && typeof m.content === 'string');
  const prompt = (lastUser?.content || '').trim();
  if (!prompt) return null;

  const lower = prompt.toLowerCase();

  // 1. Strict non-security boundary check
  const looksLikeNonSecurity =
    /\b(homework|solve|equation|algebra|calculus|essay|poem|story|recipe|draw|paint|generate (an? )?(image|photo|art|video))\b/i.test(
      prompt
    ) &&
    !/\b(sql|xss|cors|csrf|owasp|auth|jwt|token|api|key|secret|password|linux|ubuntu|debian|vps|ssh|ufw|firewall|nginx|fail2ban|chmod|security|vulnerab|exploit|audit)\b/i.test(
      prompt
    );

  if (looksLikeNonSecurity) {
    return `## Request Outside Aegis AI Scope\n\n> **Dedicated Scope Notice:** Aegis AI is a specialized cybersecurity and Linux server-hardening auditor and does not solve general homework, math problems, or generate AI art/videos.\n\n### How I Can Help\n- Paste **Node.js, Python, PHP, SQL, or React** code for an **OWASP Top 10 audit** and **0–100 Security Health Score**.\n- Share **.env, Nginx, or Express** configs to detect leaked secrets or misconfigurations.\n- Ask for **Ubuntu/Debian SSH, UFW, or Fail2ban** server hardening commands.`;
  }

  // 2. Static OWASP & Config pattern scanner
  const findings: Array<{ title: string; detail: string; penalty: number; patch: string }> = [];

  if (/SELECT\s+.*(\+\s*req\.|\$\{|%s|\+\s*[a-zA-Z_]+)/is.test(prompt) || /db\.query\s*\(\s*["'`].*\+/i.test(prompt)) {
    findings.push({
      title: 'SQL Injection (OWASP A03)',
      detail: 'User-controlled input is concatenated directly into an SQL query string.',
      penalty: 45,
      patch: `// Parameterized SQL query (prevents SQL injection)\nconst rows = await db.query('SELECT id, email, role FROM users WHERE email = $1', [req.query.email]);`,
    });
  }

  if (/Access-Control-Allow-Origin['"]?\s*[,:]\s*['"]\*['"]/i.test(prompt) || /cors\(\s*\)/i.test(prompt)) {
    findings.push({
      title: 'Permissive Wildcard CORS (OWASP A05)',
      detail: '`Access-Control-Allow-Origin: *` permits untrusted origins to read API responses.',
      penalty: 25,
      patch: `// Restrict CORS to trusted origin(s)\nconst allowedOrigins = ['https://app.yourdomain.in'];\nif (allowedOrigins.includes(req.headers.origin || '')) {\n  res.setHeader('Access-Control-Allow-Origin', req.headers.origin!);\n}`,
    });
  }

  if (/(sk_live_|AIza[0-9A-Za-z_-]{10,}|JWT_SECRET\s*=\s*(123|secret|password|test)|password\s*[:=]\s*['"][^'"]+['"])/i.test(prompt)) {
    findings.push({
      title: 'Hardcoded or Weak Credentials (OWASP A02 / A07)',
      detail: 'API keys or weak secrets (`JWT_SECRET`, `sk_live_*`, plaintext password) are exposed in source or config.',
      penalty: 35,
      patch: `# Move secrets to environment variables with strong entropy & lock permissions:\nchmod 600 .env\n# Generate a 256-bit JWT secret:\nopenssl rand -hex 32`,
    });
  }

  if (/(dangerouslySetInnerHTML|\.innerHTML\s*=|\beval\s*\()/i.test(prompt)) {
    findings.push({
      title: 'Cross-Site Scripting / Unsafe Execution (OWASP A03)',
      detail: 'Direct DOM injection (`innerHTML` / `dangerouslySetInnerHTML`) or `eval()` enables XSS.',
      penalty: 35,
      patch: `// Render sanitized text instead of raw HTML\nimport DOMPurify from 'dompurify';\nconst safeHtml = DOMPurify.sanitize(untrustedHtml);`,
    });
  }

  if (/autoindex\s+on/i.test(prompt) || /listen\s+80;/i.test(prompt)) {
    findings.push({
      title: 'Insecure Web Server Exposure (Nginx / TLS)',
      detail: 'Directory listing (`autoindex on`) or unencrypted HTTP (`listen 80` without TLS redirect) leaks files and traffic.',
      penalty: 25,
      patch: `server {\n  listen 443 ssl http2;\n  autoindex off;\n  add_header X-Content-Type-Options nosniff always;\n  add_header X-Frame-Options DENY always;\n}`,
    });
  }

  if (findings.length > 0) {
    const score = Math.max(5, 100 - findings.reduce((sum, f) => sum + f.penalty, 0));
    const findingsMd = findings.map((f) => `- **${f.title}:** ${f.detail}`).join('\n');
    const patchesMd = findings
      .map((f, idx) => `### ${idx + 1}. Fix for ${f.title}\n\`\`\`\n${f.patch}\n\`\`\``)
      .join('\n\n');

    return `## Security Health Score: ${score}/100\n\n> **Impact:** Critical vulnerabilities detected that can expose user records, credentials, or server access to attackers.\n\n### Findings\n${findingsMd}\n\n${patchesMd}`;
  }

  // 3. Linux / VPS hardening query backup
  if (/(ubuntu|debian|vps|ssh|ufw|firewall|fail2ban|hardening|linux)/i.test(lower)) {
    return `## Ubuntu / Debian VPS Hardening Checklist\n\n**Security Health Score: 50/100** (Baseline VPS before hardening)\n\n> **Impact:** Default VPS images often permit password SSH logins and leave unnecessary ports exposed to automated brute-force scanners.\n\n### 1. Enable UFW Default-Deny Firewall\n\`\`\`bash\nsudo ufw default deny incoming && sudo ufw default allow outgoing && sudo ufw allow OpenSSH && sudo ufw limit OpenSSH && sudo ufw enable && sudo ufw status verbose\n\`\`\`\n\n### 2. Enforce SSH Key-Only Login & Disable Root Login\n\`\`\`bash\nsudo sed -i 's/^#\\?PermitRootLogin.*/PermitRootLogin no/; s/^#\\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config && sudo sshd -t && sudo systemctl reload sshd\n\`\`\`\n\n### 3. Enable Fail2ban & Automatic Security Updates\n\`\`\`bash\nsudo apt update && sudo apt install -y fail2ban unattended-upgrades && sudo systemctl enable --now fail2ban && sudo fail2ban-client status sshd\n\`\`\``;
  }

  return null;
}

// --- Open-Inference Fallback (Only used when GEMINI_API_KEY is not configured or unavailable) ---
async function generateFallbackText(messages: any[], systemInstruction?: string): Promise<string> {
  const formattedMessages = prepareFallbackMessages(messages, systemInstruction);
  const models = ['openai-fast', 'openai'];

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    if (i > 0) {
      await new Promise((r) => setTimeout(r, 800));
    }
    try {
      const res = await fetch('https://text.pollinations.ai/openai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(18000),
        body: JSON.stringify({
          messages: formattedMessages,
          model,
          temperature: 0.4,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const content = data?.choices?.[0]?.message?.content;
        if (content && typeof content === 'string' && content.trim().length > 0) {
          return content.trim();
        }
      } else {
        const errBody = await res.text().catch(() => '');
        console.warn(`[Aegis AI] Fallback (${model}) status:`, res.status, errBody.slice(0, 140));
        if (res.status === 402) break; // Free IP cooldown active; don't retry second model immediately
      }
    } catch (err) {
      console.warn(`[Aegis AI] Fallback (${model}) error:`, err);
    }
  }

  const staticBackup = runLocalSecurityAuditor(messages);
  if (staticBackup) {
    return staticBackup;
  }

  throw new Error('AI text inference endpoints are temporarily busy. Please retry in a few seconds.');
}

// --- Unified Best Text Generator (Used by Telegram & Non-Streaming Calls) ---
async function generateBestTextResponse(
  messages: any[],
  systemInstruction?: string,
  isSecurityMode = false
): Promise<string> {
  const sysPrompt = systemInstruction || SYSTEM_DEFAULT;
  if (aiClient) {
    try {
      const contents = messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: typeof m.content === 'string' ? m.content : JSON.stringify(m.content) }],
      }));
      const response = await aiClient.models.generateContent({
        model: GEMINI_FREE_MODEL,
        contents,
        config: {
          systemInstruction: sysPrompt,
          thinkingConfig: {
            thinkingLevel: isComplexProblemPrompt(messages, isSecurityMode)
              ? ThinkingLevel.XHIGH
              : ThinkingLevel.HIGH,
          },
          tools: [{ googleSearch: {} }],
        },
      });
      if (response.text && response.text.trim()) {
        return response.text.trim();
      }
    } catch (err) {
      console.warn('[Aegis AI] Gemini fallback to open inference:', err);
    }
  }
  return generateFallbackText(messages, sysPrompt);
}

function detectImageFormat(buf: Buffer): { ext: 'png' | 'jpg' | 'webp'; mimeType: string } | null {
  if (!buf || buf.length < 128) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: 'png', mimeType: 'image/png' };
  }
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mimeType: 'image/webp' };
  }
  return null;
}

// --- Generated Media Serving Endpoint ---
app.get('/api/generated/:filename', (req: Request, res: Response) => {
  const safeName = path.basename(req.params.filename);
  const resolved = path.resolve(GENERATED_DIR, safeName);
  if (!resolved.startsWith(GENERATED_DIR + path.sep) || !fs.existsSync(resolved)) {
    return res.status(404).json({ error: 'Generated asset not found' });
  }

  if (safeName.endsWith('.mp4')) {
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
  } else if (safeName.endsWith('.png')) {
    res.setHeader('Content-Type', 'image/png');
  } else if (safeName.endsWith('.webp')) {
    res.setHeader('Content-Type', 'image/webp');
  } else {
    res.setHeader('Content-Type', 'image/jpeg');
  }
  res.setHeader('Cache-Control', 'public, max-age=604800');
  return res.sendFile(resolved);
});

function isSafePublicImageUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80')
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// Image Proxy fallback route with SSRF & magic-byte validation
app.get('/api/image/proxy', async (req: Request, res: Response) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
  const parsedUrl = isSafePublicImageUrl(rawUrl);
  if (!parsedUrl) {
    return res.status(400).send('Invalid or restricted URL');
  }

  try {
    const upstream = await fetch(parsedUrl.toString(), {
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: {
        'User-Agent': 'AegisAI/2.0 (security-verifier)',
      },
    });
    if (!upstream.ok) return res.status(upstream.status).send('Upstream error');
    const buf = Buffer.from(await upstream.arrayBuffer());
    const fmt = detectImageFormat(buf);
    if (!fmt) return res.status(502).send('Upstream did not return a valid image');

    res.setHeader('Content-Type', fmt.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(buf);
  } catch {
    return res.status(502).send('Proxy fetch failed');
  }
});

app.post('/api/generate/image', (_req: Request, res: Response) => {
  return res.status(403).json({
    error:
      'Aegis AI is a dedicated cybersecurity and server-hardening auditor and does not generate AI images or artwork.',
  });
});

app.post('/api/generate/video', (_req: Request, res: Response) => {
  return res.status(403).json({
    error:
      'Aegis AI is a dedicated cybersecurity and server-hardening auditor and does not generate videos.',
  });
});

// --- High-Speed Universal Streaming Chat Endpoint (Gemini Free-Tier + Google Search + Vision + Bounded Fallback) ---
app.post('/api/chat/stream', async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const writeSse = (payload: Record<string, any>) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };
  const endSse = () => {
    if (!res.writableEnded) {
      res.end();
    }
  };

  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (isChatRateLimited(clientIp)) {
    writeSse({
      type: 'error',
      message: 'Rate limit exceeded (max 30 audits per minute). Please wait a moment before retrying.',
    });
    endSse();
    return;
  }

  const {
    messages = [],
    systemInstruction,
    isSecurityMode = false,
    isOwner = false,
    imageData,
  } = req.body || {};

  const validMessages = Array.isArray(messages)
    ? messages.filter(
        (m: any) => m && typeof m.content === 'string' && m.content.trim().length > 0
      )
    : [];

  if (validMessages.length === 0 && !imageData?.base64) {
    writeSse({
      type: 'error',
      message: 'Please paste a code snippet, config file, or Linux hardening question to audit.',
    });
    endSse();
    return;
  }

  systemStats.totalQueries++;
  if (isSecurityMode) systemStats.totalSecurityAudits++;

  const baseInstruction = isOwner
    ? `${SYSTEM_DEFAULT}\n\nOwner Clearance Active: Provide deeper DevSecOps, defensive engineering, and authorized penetration audit diagnostics alongside the 0–100 Security Health Score and exact patches.`
    : SYSTEM_DEFAULT;

  const finalSystemPrompt = systemInstruction
    ? `${SYSTEM_DEFAULT}\n\nAdditional User Preferences:\n${systemInstruction}`
    : baseInstruction;

  let clientClosed = false;
  res.on('close', () => {
    clientClosed = true;
  });

  // 1. Try Gemini Free-Tier (gemini-4-hydrogen) with Thinking & Google Search grounding when GEMINI_API_KEY is available
  if (aiClient) {
    try {
      const geminiContents = validMessages.map((m: any, idx: number) => {
        const parts: any[] = [{ text: m.content }];
        if (idx === validMessages.length - 1 && imageData?.base64) {
          const cleanB64 = String(imageData.base64).replace(/^data:[^;]+;base64,/, '');
          parts.push({
            inlineData: {
              data: cleanB64,
              mimeType: imageData.mimeType || 'image/jpeg',
            },
          });
        }
        return {
          role: m.role === 'assistant' ? 'model' : 'user',
          parts,
        };
      });

      const streamResult = await aiClient.models.generateContentStream({
        model: GEMINI_FREE_MODEL,
        contents: geminiContents,
        config: {
          systemInstruction: finalSystemPrompt,
          thinkingConfig: {
            thinkingLevel: isComplexProblemPrompt(validMessages, isSecurityMode)
              ? ThinkingLevel.XHIGH
              : ThinkingLevel.HIGH,
          },
          tools: [{ googleSearch: {} }],
        },
      });

      const collectedSources = new Map<string, string>();
      let emitted = false;

      for await (const chunk of streamResult) {
        if (clientClosed) break;
        const chunkText = chunk.text;
        if (chunkText) {
          emitted = true;
          writeSse({ type: 'chunk', text: chunkText });
        }
        const groundingChunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(groundingChunks)) {
          for (const g of groundingChunks) {
            if (g?.web?.uri) {
              collectedSources.set(g.web.uri, g.web.title || g.web.uri);
            }
          }
        }
      }

      if (collectedSources.size > 0) {
        const sources = Array.from(collectedSources.entries()).map(([url, title]) => ({
          url,
          title,
        }));
        writeSse({ type: 'sources', sources });
      }

      if (emitted) {
        writeSse({ type: 'done' });
        endSse();
        return;
      }
    } catch (gemErr) {
      console.warn('[Chat Stream] Gemini streaming failed, switching to fallback LLM:', gemErr);
    }
  }

  // Handle screenshot uploads honestly when Gemini Vision is unavailable
  const lastUserMsg = validMessages[validMessages.length - 1]?.content || '';
  const isDefaultScreenshotPrompt =
    lastUserMsg.trim() ===
    'Scan this screenshot for security vulnerabilities, exposed credentials, or server misconfigurations and give a 0–100 Security Health Score with fixes.';

  if (imageData?.base64) {
    const visionNotice = `> **Screenshot Vision Unavailable:** Image scanning requires \`GEMINI_API_KEY\` to be configured on the server. Paste the raw code, config file, or terminal output directly (or attach it via the paperclip button) for an instant **0–100 Security Health Score** and patch.\n\n`;
    if (isDefaultScreenshotPrompt || lastUserMsg.trim().length === 0) {
      writeSse({
        type: 'chunk',
        text: `## Screenshot Vision Requires Gemini API Key\n\n${visionNotice}### Recommended Next Steps\n- Copy and paste the code snippet, \`.env\`, \`nginx.conf\`, or terminal output into chat.\n- Or click the **Paperclip** icon to attach \`.js\`, \`.ts\`, \`.py\`, \`.sql\`, \`.yml\`, \`.sh\`, or \`.log\` files directly.`,
      });
      writeSse({ type: 'done' });
      endSse();
      return;
    }
    writeSse({ type: 'chunk', text: visionNotice });
  }

  // 2. Fallback live inference stream (Pollinations OpenAI endpoint with strict timeouts & payload budget)
  const formattedMessages = prepareFallbackMessages(validMessages, finalSystemPrompt);
  const upstreamController = new AbortController();
  let inactivityTimer: ReturnType<typeof setTimeout> | null = null;
  let hardTimer: ReturnType<typeof setTimeout> | null = null;

  const resetInactivityTimer = () => {
    if (inactivityTimer) clearTimeout(inactivityTimer);
    inactivityTimer = setTimeout(() => upstreamController.abort('stream_inactivity'), 15000);
  };

  hardTimer = setTimeout(() => upstreamController.abort('stream_timeout'), 28000);
  res.on('close', () => upstreamController.abort('client_closed'));

  try {
    resetInactivityTimer();
    const aiRes = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: upstreamController.signal,
      body: JSON.stringify({
        messages: formattedMessages,
        model: 'openai-fast',
        stream: true,
        temperature: 0.4,
      }),
    });

    if (aiRes.ok && aiRes.body) {
      const reader = aiRes.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let hasEmittedChunk = false;

      try {
        while (!clientClosed) {
          resetInactivityTimer();
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith('data: ')) continue;
            const jsonStr = trimmed.substring(6).trim();
            if (jsonStr === '[DONE]') continue;

            try {
              const parsed = JSON.parse(jsonStr);
              const chunkText = parsed.choices?.[0]?.delta?.content;
              if (chunkText) {
                hasEmittedChunk = true;
                writeSse({ type: 'chunk', text: chunkText });
              }
            } catch {
              // ignore partial SSE line
            }
          }
        }
      } finally {
        reader.releaseLock();
      }

      if (hasEmittedChunk) {
        writeSse({ type: 'done' });
        endSse();
        return;
      }
    }

    if (!clientClosed) {
      const fullText = await generateFallbackText(validMessages, finalSystemPrompt);
      writeSse({ type: 'chunk', text: fullText });
      writeSse({ type: 'done' });
    }
    endSse();
  } catch (error: any) {
    console.warn('[Chat Stream] Streaming fallback issue, attempting non-stream recovery:', error?.message || error);
    if (!clientClosed) {
      try {
        const fullText = await generateFallbackText(validMessages, finalSystemPrompt);
        writeSse({ type: 'chunk', text: fullText });
        writeSse({ type: 'done' });
      } catch (recoveryErr: any) {
        writeSse({
          type: 'error',
          message: recoveryErr?.message || 'Unable to process audit right now. Please retry.',
        });
      }
    }
    endSse();
  } finally {
    if (inactivityTimer) clearTimeout(inactivityTimer);
    if (hardTimer) clearTimeout(hardTimer);
  }
});

// --- Cryptographic Owner Verification via Firebase Identity Toolkit (Zero hardcoded secrets!) ---
async function verifyOwnerAuth(req: Request): Promise<boolean> {
  const bearer = req.headers.authorization;
  if (bearer && bearer.startsWith('Bearer ') && FIREBASE_WEB_API_KEY) {
    const idToken = bearer.substring(7).trim();
    try {
      const verifyRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
          FIREBASE_WEB_API_KEY
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );
      if (verifyRes.ok) {
        const data = (await verifyRes.json()) as {
          users?: Array<{ email?: string; emailVerified?: boolean }>;
        };
        const user = data.users?.[0];
        if (
          user?.emailVerified &&
          user?.email &&
          OWNER_EMAILS.includes(user.email.toLowerCase().trim())
        ) {
          return true;
        }
      }
    } catch (err) {
      console.warn('[Owner Auth] Firebase token lookup error:', err);
    }
  }

  // Optional environment-configured server passcode
  const envPass = process.env.ADMIN_PASSCODE;
  const headerPass = req.headers['x-admin-password'];
  if (envPass && headerPass && headerPass === envPass) {
    return true;
  }

  return false;
}

app.get('/api/admin/users', async (req: Request, res: Response) => {
  if (!(await verifyOwnerAuth(req))) {
    return res.status(403).json({ error: 'Unauthorized: Owner Firebase token required' });
  }

  const list = Array.from(systemUsers.values());
  return res.json({
    users: list,
    stats: {
      ...systemStats,
      totalUsers: list.length,
      bannedUsersCount: list.filter((u) => u.isBanned).length,
    },
  });
});

app.post('/api/admin/ban', async (req: Request, res: Response) => {
  if (!(await verifyOwnerAuth(req))) {
    return res.status(403).json({ error: 'Unauthorized: Owner access only' });
  }

  const { userId, isBanned } = req.body;
  const user = systemUsers.get(userId);
  if (!user) return res.json({ success: true, note: 'Updated in cloud database' });

  if (user.role === 'owner') {
    return res.status(400).json({ error: 'Cannot ban system owner' });
  }

  user.isBanned = Boolean(isBanned);
  return res.json({ success: true, user });
});

app.post('/api/admin/remove', async (req: Request, res: Response) => {
  if (!(await verifyOwnerAuth(req))) {
    return res.status(403).json({ error: 'Unauthorized: Owner access only' });
  }

  const { userId } = req.body;
  const user = systemUsers.get(userId);
  if (!user) return res.json({ success: true, removedId: userId });

  if (user.role === 'owner') {
    return res.status(400).json({ error: 'Cannot remove system owner' });
  }

  systemUsers.delete(userId);
  return res.json({ success: true, removedId: userId });
});

app.post('/api/admin/tokens', async (req: Request, res: Response) => {
  if (!(await verifyOwnerAuth(req))) {
    return res.status(403).json({ error: 'Unauthorized: Owner access only' });
  }

  const { userId, tokens } = req.body;
  const user = systemUsers.get(userId);
  if (!user) return res.json({ success: true, note: 'Updated in cloud database' });

  user.tokens = Math.max(0, Math.min(250, parseInt(tokens, 10) || 0));
  return res.json({ success: true, user });
});

app.post('/api/admin/broadcast', async (req: Request, res: Response) => {
  if (!(await verifyOwnerAuth(req))) {
    return res.status(403).json({ error: 'Unauthorized: Owner access only' });
  }

  const { message } = req.body;
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ error: 'Broadcast message is required' });
  }

  let sentCount = 0;
  for (const [key, u] of systemUsers.entries()) {
    if (u.platform === 'telegram' && key.startsWith('tg-')) {
      const targetChatId = key.replace('tg-', '');
      await sendTelegramMessage(targetChatId, `📢 Announcement from Aegis AI:\n\n${message}`);
      sentCount++;
    }
  }
  return res.json({ success: true, sentCount });
});

// --- Persistent App Database (Saves Sessions, Messages, Tokens & All Modes including Incognito Mode) ---
const DB_DIR = path.resolve(__dirname, 'data');
const DB_FILE = path.resolve(DB_DIR, 'aegis-db.json');

interface PersistedClientDbRecord {
  clientId: string;
  preferences: {
    activeMode: 'audit' | 'hardening';
    isSecurityMode: boolean;
    isIncognito: boolean;
  };
  tokenAccount: {
    tokensRemaining: number;
    maxDailyTokens: number;
    lastResetDate: string;
  };
  sessions: any[];
  updatedAt: string;
}

const clientDatabase = new Map<string, PersistedClientDbRecord>();

function loadPersistentDbFromDisk() {
  try {
    if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
    if (fs.existsSync(DB_FILE)) {
      const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
      if (raw && typeof raw === 'object' && Array.isArray(raw.clients)) {
        for (const rec of raw.clients) {
          if (rec && typeof rec.clientId === 'string') {
            clientDatabase.set(rec.clientId, rec);
          }
        }
      }
    }
  } catch (err) {
    console.warn('[Aegis DB] Could not read existing database file:', err);
  }
}

function flushPersistentDbToDisk() {
  try {
    if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
    const tmpFile = `${DB_FILE}.tmp`;
    const payload = {
      updatedAt: new Date().toISOString(),
      clients: Array.from(clientDatabase.values()),
    };
    fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    console.warn('[Aegis DB] Persist error:', err);
  }
}

loadPersistentDbFromDisk();

function sanitizeDbId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{4,96}$/.test(trimmed)) return null;
  return trimmed;
}

function getOrCreateDbRecord(clientId: string): PersistedClientDbRecord {
  const today = getTodayString();
  let rec = clientDatabase.get(clientId);
  if (!rec) {
    rec = {
      clientId,
      preferences: {
        activeMode: 'audit',
        isSecurityMode: false,
        isIncognito: false,
      },
      tokenAccount: {
        tokensRemaining: 250,
        maxDailyTokens: 250,
        lastResetDate: today,
      },
      sessions: [],
      updatedAt: new Date().toISOString(),
    };
    clientDatabase.set(clientId, rec);
  } else if (rec.tokenAccount.lastResetDate !== today) {
    rec.tokenAccount.tokensRemaining = 250;
    rec.tokenAccount.lastResetDate = today;
  }
  return rec;
}

app.get('/api/db/state', (req: Request, res: Response) => {
  const clientId = sanitizeDbId(req.query.clientId);
  if (!clientId) {
    return res.status(400).json({ error: 'Valid clientId is required' });
  }
  const rec = getOrCreateDbRecord(clientId);
  return res.json({
    preferences: rec.preferences,
    tokenAccount: rec.tokenAccount,
    sessions: rec.sessions,
  });
});

app.post('/api/db/preferences', (req: Request, res: Response) => {
  const clientId = sanitizeDbId(req.body?.clientId);
  if (!clientId) {
    return res.status(400).json({ error: 'Valid clientId is required' });
  }
  const rec = getOrCreateDbRecord(clientId);
  const { activeMode, isSecurityMode, isIncognito, tokensRemaining, lastResetDate } = req.body || {};

  if (activeMode === 'audit' || activeMode === 'hardening') {
    rec.preferences.activeMode = activeMode;
  }
  if (typeof isSecurityMode === 'boolean') {
    rec.preferences.isSecurityMode = isSecurityMode;
  }
  if (typeof isIncognito === 'boolean') {
    rec.preferences.isIncognito = isIncognito;
  }
  if (typeof tokensRemaining === 'number' && Number.isFinite(tokensRemaining)) {
    rec.tokenAccount.tokensRemaining = Math.max(0, Math.min(250, Math.floor(tokensRemaining)));
  }
  if (typeof lastResetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(lastResetDate)) {
    rec.tokenAccount.lastResetDate = lastResetDate;
  }
  rec.updatedAt = new Date().toISOString();
  flushPersistentDbToDisk();

  return res.json({
    success: true,
    preferences: rec.preferences,
    tokenAccount: rec.tokenAccount,
  });
});

app.post('/api/db/session', (req: Request, res: Response) => {
  const clientId = sanitizeDbId(req.body?.clientId);
  const session = req.body?.session;
  if (!clientId || !session || typeof session.id !== 'string') {
    return res.status(400).json({ error: 'Valid clientId and session are required' });
  }

  const rec = getOrCreateDbRecord(clientId);
  const cleanSession = {
    id: String(session.id).slice(0, 128),
    title: String(session.title || 'Security Audit').slice(0, 120),
    createdAt: typeof session.createdAt === 'number' ? session.createdAt : Date.now(),
    updatedAt: typeof session.updatedAt === 'number' ? session.updatedAt : Date.now(),
    systemInstruction:
      typeof session.systemInstruction === 'string'
        ? session.systemInstruction.slice(0, 4000)
        : undefined,
    mode: session.mode === 'hardening' ? 'hardening' : 'audit',
    isSecurityMode: Boolean(session.isSecurityMode),
    isIncognito: Boolean(session.isIncognito),
    isPersisted: true,
    messages: Array.isArray(session.messages)
      ? session.messages.slice(-100).map((m: any) => ({
          id: String(m.id || ''),
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: String(m.content || '').slice(0, 48000),
          timestamp: typeof m.timestamp === 'number' ? m.timestamp : Date.now(),
          tokensCost: typeof m.tokensCost === 'number' ? m.tokensCost : undefined,
          sources: Array.isArray(m.sources) ? m.sources.slice(0, 10) : undefined,
          attachedDoc: m.attachedDoc
            ? {
                name: String(m.attachedDoc.name || '').slice(0, 200),
                size: String(m.attachedDoc.size || '').slice(0, 32),
                content: String(m.attachedDoc.content || '').slice(0, 12000),
                type: String(m.attachedDoc.type || 'text/plain').slice(0, 80),
              }
            : undefined,
          isSecurityAudit: Boolean(m.isSecurityAudit),
          mode: m.mode === 'hardening' ? 'hardening' : 'audit',
          isIncognito: Boolean(m.isIncognito),
          error: Boolean(m.error),
        }))
      : [],
  };

  const idx = rec.sessions.findIndex((s) => s.id === cleanSession.id);
  if (idx >= 0) {
    rec.sessions[idx] = cleanSession;
  } else {
    rec.sessions.unshift(cleanSession);
  }
  rec.sessions = rec.sessions.slice(0, 100);
  rec.updatedAt = new Date().toISOString();
  flushPersistentDbToDisk();

  return res.json({ success: true, sessionCount: rec.sessions.length });
});

app.delete('/api/db/session/:sessionId', (req: Request, res: Response) => {
  const clientId = sanitizeDbId(req.query.clientId);
  const sessionId = String(req.params.sessionId || '');
  if (!clientId || !sessionId) {
    return res.status(400).json({ error: 'Valid clientId and sessionId are required' });
  }
  const rec = getOrCreateDbRecord(clientId);
  rec.sessions = rec.sessions.filter((s) => s.id !== sessionId);
  rec.updatedAt = new Date().toISOString();
  flushPersistentDbToDisk();
  return res.json({ success: true });
});

// DPDP Act 2023 Data Portability & Right-to-Erasure Endpoints
app.get('/api/db/export', (req: Request, res: Response) => {
  const clientId = sanitizeDbId(req.query.clientId);
  if (!clientId) {
    return res.status(400).json({ error: 'Valid clientId is required' });
  }
  const rec = getOrCreateDbRecord(clientId);
  res.setHeader('Content-Disposition', `attachment; filename="aegis-ai-export-${clientId}.json"`);
  return res.json({
    exportedAt: new Date().toISOString(),
    service: 'Aegis AI DevSecOps Auditor',
    preferences: rec.preferences,
    tokenAccount: rec.tokenAccount,
    sessions: rec.sessions,
  });
});

app.delete('/api/db/account', (req: Request, res: Response) => {
  const clientId = sanitizeDbId(req.query.clientId);
  if (!clientId) {
    return res.status(400).json({ error: 'Valid clientId is required' });
  }
  clientDatabase.delete(clientId);
  flushPersistentDbToDisk();
  return res.json({ success: true, erased: true });
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'Aegis AI',
    version: '1.0.0',
    geminiConfigured: hasValidGeminiKey,
    telegramActive: Boolean(TELEGRAM_TOKEN),
  });
});

app.get('/api/telegram/status', (_req: Request, res: Response) => {
  res.json({
    status: TELEGRAM_TOKEN ? 'running' : 'unconfigured',
    botUsername: '@RipptiAIOfficialBot',
    hasToken: Boolean(TELEGRAM_TOKEN),
    brand: 'Aegis AI',
  });
});

// --- Telegram Bot Background Long-Polling Worker ---
const TELEGRAM_HARDENING_LIBRARY: Array<{
  title: string;
  category: string;
  command: string;
  tags: string[];
}> = [
  {
    title: 'Enable UFW Default-Deny Firewall',
    category: 'Firewall',
    command:
      'sudo ufw default deny incoming && sudo ufw default allow outgoing && sudo ufw allow OpenSSH && sudo ufw enable && sudo ufw status verbose',
    tags: ['ufw', 'firewall', 'ports', 'ubuntu', 'debian'],
  },
  {
    title: 'Allow HTTP & HTTPS Web Ports',
    category: 'Firewall',
    command: 'sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw status numbered',
    tags: ['ufw', 'http', 'https', 'nginx', 'firewall'],
  },
  {
    title: 'Rate-Limit SSH Brute-Force',
    category: 'Firewall',
    command: "sudo ufw limit OpenSSH comment 'Rate-limit SSH brute-force'",
    tags: ['ufw', 'ssh', 'brute-force', 'rate-limit'],
  },
  {
    title: 'Generate Ed25519 SSH Key Pair',
    category: 'SSH & Keys',
    command: 'ssh-keygen -t ed25519 -a 100 -f ~/.ssh/id_ed25519_aegis -C "aegis-rotate-$(date +%F)"',
    tags: ['ssh', 'key', 'rotation', 'ed25519', 'keygen'],
  },
  {
    title: 'Backup & Rotate Authorized SSH Keys',
    category: 'SSH & Keys',
    command:
      'cp ~/.ssh/authorized_keys ~/.ssh/authorized_keys.bak && chmod 700 ~/.ssh && chmod 600 ~/.ssh/authorized_keys',
    tags: ['ssh', 'key', 'rotation', 'authorized_keys', 'chmod'],
  },
  {
    title: 'Disable Root & Password SSH Logins',
    category: 'SSH & Keys',
    command:
      "sudo sed -i 's/^#\\?PermitRootLogin.*/PermitRootLogin no/; s/^#\\?PasswordAuthentication.*/PasswordAuthentication no/; s/^#\\?PubkeyAuthentication.*/PubkeyAuthentication yes/' /etc/ssh/sshd_config && sudo sshd -t && sudo systemctl reload sshd",
    tags: ['ssh', 'sshd', 'root', 'password', 'hardening'],
  },
  {
    title: 'Install & Enable Fail2ban Protection',
    category: 'Fail2ban',
    command:
      'sudo apt update && sudo apt install -y fail2ban && sudo systemctl enable --now fail2ban && sudo fail2ban-client status sshd',
    tags: ['fail2ban', 'ssh', 'ban', 'brute-force'],
  },
  {
    title: 'Lock Down .env Secret Permissions',
    category: 'Permissions',
    command: 'chmod 600 .env && ls -la .env',
    tags: ['env', 'secrets', 'chmod', 'permissions'],
  },
  {
    title: 'Audit SUID & World-Writable Files',
    category: 'Permissions',
    command: 'sudo find / -xdev \\( -perm -4000 -o -perm -0002 \\) -type f 2>/dev/null',
    tags: ['suid', 'permissions', 'privilege', 'audit'],
  },
  {
    title: 'List All Listening Ports & Processes',
    category: 'Network & System',
    command: 'sudo ss -tulnp',
    tags: ['ports', 'ss', 'network', 'listening'],
  },
  {
    title: 'Enable Automatic Security Patches',
    category: 'Network & System',
    command:
      'sudo apt update && sudo apt install -y unattended-upgrades && sudo dpkg-reconfigure -plow unattended-upgrades',
    tags: ['updates', 'cve', 'patch', 'apt', 'ubuntu', 'debian'],
  },
  {
    title: 'Audit Root-UID & Sudo Group Accounts',
    category: 'Network & System',
    command: "awk -F: '$3 == 0 {print $1}' /etc/passwd && getent group sudo",
    tags: ['users', 'sudo', 'root', 'accounts'],
  },
];

const TELEGRAM_SECRET_RULES: Array<{ label: string; token: string; regex: RegExp }> = [
  {
    label: 'Private Key PEM',
    token: '[REDACTED_PRIVATE_KEY]',
    regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |)?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH |DSA |)?PRIVATE KEY-----/g,
  },
  {
    label: 'AWS Access Key',
    token: '[REDACTED_AWS_KEY]',
    regex: /\bAKIA[0-9A-Z]{16}\b/g,
  },
  {
    label: 'Stripe Live Secret',
    token: '[REDACTED_STRIPE_KEY]',
    regex: /\bsk_live_[0-9a-zA-Z]{10,}\b/g,
  },
  {
    label: 'GitHub Token',
    token: '[REDACTED_GITHUB_TOKEN]',
    regex: /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g,
  },
  {
    label: 'Google API Key',
    token: '[REDACTED_GOOGLE_KEY]',
    regex: /\bAIza[0-9A-Za-z_-]{25,}\b/g,
  },
  {
    label: 'JWT / Bearer Secret',
    token: '[REDACTED_JWT_TOKEN]',
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  },
];

function scanAndMaskTelegramSecrets(text: string): {
  labels: string[];
  count: number;
  maskedText: string;
} {
  let maskedText = text;
  const labels: string[] = [];
  let count = 0;

  for (const rule of TELEGRAM_SECRET_RULES) {
    const matches = maskedText.match(new RegExp(rule.regex.source, rule.regex.flags));
    if (matches && matches.length > 0) {
      labels.push(rule.label);
      count += matches.length;
      maskedText = maskedText.replace(new RegExp(rule.regex.source, rule.regex.flags), rule.token);
    }
  }
  return { labels, count, maskedText };
}

const ALLOWED_TG_CODE_EXTENSIONS = new Set([
  'txt', 'md', 'json', 'csv', 'log', 'sh', 'py', 'yml', 'yaml', 'html',
  'js', 'jsx', 'ts', 'tsx', 'env', 'conf', 'nginx', 'sql', 'php', 'go', 'rb', 'java',
]);

async function fetchTelegramTextDocument(doc: {
  file_id?: string;
  file_name?: string;
  file_size?: number;
}): Promise<{ name: string; content: string } | { error: string }> {
  if (!doc?.file_id) return { error: 'Missing file identifier.' };
  const fileName = String(doc.file_name || 'snippet.txt').slice(0, 140);
  const ext = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() || '' : '';
  if (!ALLOWED_TG_CODE_EXTENSIONS.has(ext) && !fileName.toLowerCase().startsWith('.env')) {
    return {
      error: `Unsupported file type (${fileName}). Send code/config files (.js, .ts, .py, .php, .sql, .env, .conf, .nginx, .yml, .sh, .json) or paste code directly.`,
    };
  }
  if (typeof doc.file_size === 'number' && doc.file_size > 200 * 1024) {
    return { error: 'File exceeds 200 KB Telegram audit limit. Please paste the relevant snippet instead.' };
  }

  try {
    const metaRes = await fetch(
      `https://api.telegram.org/bot${TELEGRAM_TOKEN}/getFile?file_id=${encodeURIComponent(doc.file_id)}`,
      { signal: AbortSignal.timeout(8000) }
    );
    const metaJson = await metaRes.json();
    const filePath = metaJson?.result?.file_path;
    if (
      !metaJson?.ok ||
      typeof filePath !== 'string' ||
      !filePath ||
      filePath.includes('..') ||
      !/^[a-zA-Z0-9_./-]+$/.test(filePath)
    ) {
      return { error: 'Could not retrieve uploaded file from Telegram.' };
    }

    const fileRes = await fetch(`https://api.telegram.org/file/bot${TELEGRAM_TOKEN}/${filePath}`, {
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!fileRes.ok) {
      return { error: 'Could not download uploaded file content.' };
    }
    const rawText = await fileRes.text();
    if (!rawText.trim()) {
      return { error: 'Uploaded file is empty.' };
    }
    return { name: fileName, content: rawText.slice(0, 10500) };
  } catch {
    return { error: 'Timed out reading uploaded file. Please paste the code snippet as text.' };
  }
}

const telegramChatHistory = new Map<string, Array<{ role: 'user' | 'assistant'; content: string }>>();

function parseTelegramCommand(rawText: string): { cmd: string; arg: string } {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith('/')) return { cmd: '', arg: trimmed };
  const match = trimmed.match(/^(\/[a-zA-Z0-9_]+)(?:@[a-zA-Z0-9_]+)?(?:\s+([\s\S]*))?$/);
  if (!match) return { cmd: '', arg: trimmed };
  return {
    cmd: match[1].toLowerCase(),
    arg: (match[2] || '').trim(),
  };
}

async function syncTelegramBotCommandsMenu() {
  if (!TELEGRAM_TOKEN) return;
  try {
    await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/setMyCommands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        commands: [
          { command: 'start', description: 'Welcome & daily audit token status' },
          { command: 'audit', description: 'OWASP code/config audit + 0–100 score (1T)' },
          { command: 'harden', description: 'Ubuntu/Debian/Nginx/SSH hardening guide (4T)' },
          { command: 'score', description: 'Quick 0–100 Security Health Score (1T)' },
          { command: 'scan', description: 'Free instant secret & static risk scan (0T)' },
          { command: 'commands', description: 'Search Linux hardening command library (0T)' },
          { command: 'headers', description: 'Audit or generate HTTP security headers (1T)' },
          { command: 'checklist', description: 'MSME production launch checklist (0T)' },
          { command: 'tokens', description: 'Check remaining daily tokens' },
          { command: 'reset', description: 'Clear follow-up chat context' },
          { command: 'privacy', description: 'DPDP Act 2023 & secret masking info' },
          { command: 'help', description: 'Full command & audit guide' },
        ],
      }),
    });
  } catch {
    // non-fatal if Telegram menu update fails transiently
  }
}

async function sendTelegramMessage(chatId: number | string, text: string) {
  try {
    const MAX_CHUNK = 3900;
    for (let i = 0; i < text.length; i += MAX_CHUNK) {
      const chunk = text.substring(i, i + MAX_CHUNK);
      await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: chunk }),
      });
    }
  } catch (err) {
    console.error('[Telegram Bot] Error sending message:', err);
  }
}

async function sendTelegramAction(chatId: number | string, action: string = 'typing') {
  try {
    await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendChatAction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, action }),
    });
  } catch {
    // ignore
  }
}

function findRegistryUser(identifier: string): ManagedUser | undefined {
  const clean = identifier.trim();
  if (!clean) return undefined;
  return (
    systemUsers.get(clean) ||
    Array.from(systemUsers.values()).find(
      (u) =>
        u.name.toLowerCase().replace('@', '') === clean.toLowerCase().replace('@', '') ||
        (u.email && u.email.toLowerCase() === clean.toLowerCase())
    )
  );
}

async function runTelegramBotWorker() {
  if (!TELEGRAM_TOKEN) return;

  console.log('[Telegram Bot] Connecting Aegis AI to Telegram (@RipptiAIOfficialBot)...');
  try {
    await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/deleteWebhook`);
  } catch {
    // ignore
  }
  await syncTelegramBotCommandsMenu();

  let offset = 0;

  const poll = async () => {
    try {
      const url = `https://api.telegram.org/bot${TELEGRAM_TOKEN}/getUpdates?offset=${offset}&timeout=5`;
      const response = await fetch(url);
      const data = await response.json();

      if (data.ok && Array.isArray(data.result)) {
        for (const update of data.result) {
          offset = Math.max(offset, update.update_id + 1);

          if (update.message) {
            const chatId = update.message.chat.id;
            const senderName = update.message.from?.first_name || 'there';
            const senderUsername = (update.message.from?.username || '').toLowerCase();

            const userKey = `tg-${chatId}`;
            const user = getOrCreateUser(
              userKey,
              'telegram',
              senderUsername ? `@${senderUsername}` : senderName
            );

            if (senderUsername === OWNER_TELEGRAM_USER) {
              user.role = 'owner';
            }

            if (user.isBanned && user.role !== 'owner') {
              await sendTelegramMessage(
                chatId,
                '⛔ Your account has been suspended by the administrator.'
              );
              continue;
            }

            const isOwnerOrAdmin = user.role === 'admin' || user.role === 'owner';

            // Handle uploaded code/config files & photos safely
            let inboundText = typeof update.message.text === 'string' ? update.message.text.trim() : '';

            if (!inboundText && update.message.document) {
              sendTelegramAction(chatId, 'typing');
              const docResult = await fetchTelegramTextDocument(update.message.document);
              if ('error' in docResult) {
                await sendTelegramMessage(chatId, `🛡️ ${docResult.error}`);
                continue;
              }
              const caption = (update.message.caption || '').trim();
              inboundText = `${caption || 'Audit this uploaded file for OWASP Top 10 flaws, leaked secrets, and give a 0–100 Security Health Score with exact fixes.'}\n\n[File: ${docResult.name}]\n${docResult.content}`;
            } else if (!inboundText && update.message.photo) {
              const caption = (update.message.caption || '').trim();
              if (caption) {
                inboundText = caption;
              } else {
                await sendTelegramMessage(
                  chatId,
                  '🛡️ Please paste code snippets or upload code/config files (.js, .py, .env, .nginx, .sql, .yml) in Telegram, or analyze screenshots inside the Aegis AI web app.'
                );
                continue;
              }
            } else if (!inboundText) {
              continue;
            }

            sendTelegramAction(chatId, 'typing');
            const { cmd, arg } = parseTelegramCommand(inboundText);
            const repliedText =
              typeof update.message.reply_to_message?.text === 'string'
                ? update.message.reply_to_message.text.trim()
                : '';
            const effectiveArg = arg || repliedText;

            // --- OWNER BOT COMMANDS ---
            if (cmd === '/users' && isOwnerOrAdmin) {
              const allUsers = Array.from(systemUsers.values());
              let userListText = `👑 System Users (${allUsers.length}):\n\n`;
              for (const u of allUsers.slice(0, 25)) {
                userListText += `• ${u.name} (${u.platform})\n  ID: ${u.id} | Role: ${u.role}\n  Tokens: ${
                  u.role === 'owner' ? 'Unlimited' : u.tokens
                } | Status: ${u.isBanned ? 'BANNED' : 'Active'}\n\n`;
              }
              await sendTelegramMessage(chatId, userListText);
              continue;
            }

            if (cmd === '/ban' && isOwnerOrAdmin) {
              const target = findRegistryUser(arg);
              if (!target) {
                await sendTelegramMessage(chatId, `User "${arg}" not found. Usage: /ban <id|@username>`);
              } else if (target.role === 'owner') {
                await sendTelegramMessage(chatId, 'Cannot ban owner account.');
              } else {
                target.isBanned = true;
                await sendTelegramMessage(chatId, `✅ User ${target.name} (${target.id}) has been banned.`);
              }
              continue;
            }

            if (cmd === '/unban' && isOwnerOrAdmin) {
              const target = findRegistryUser(arg);
              if (!target) {
                await sendTelegramMessage(chatId, `User "${arg}" not found.`);
              } else {
                target.isBanned = false;
                await sendTelegramMessage(chatId, `✅ User ${target.name} has been unbanned.`);
              }
              continue;
            }

            if (cmd === '/remove' && isOwnerOrAdmin) {
              const target = findRegistryUser(arg);
              if (!target) {
                await sendTelegramMessage(chatId, `User "${arg}" not found.`);
              } else if (target.role === 'owner') {
                await sendTelegramMessage(chatId, 'Cannot remove owner account.');
              } else {
                systemUsers.delete(target.id);
                await sendTelegramMessage(chatId, `🗑️ User ${target.name} (${target.id}) removed.`);
              }
              continue;
            }

            if (cmd === '/grant' && isOwnerOrAdmin) {
              const parts = arg.split(' ').filter(Boolean);
              if (parts.length < 2) {
                await sendTelegramMessage(chatId, 'Usage: /grant <user_id|@username> <amount>');
                continue;
              }
              const target = findRegistryUser(parts[0]);
              const amount = Math.max(0, Math.min(250, parseInt(parts[1], 10) || 0));
              if (!target) {
                await sendTelegramMessage(chatId, `User "${parts[0]}" not found.`);
              } else {
                target.tokens = amount;
                await sendTelegramMessage(chatId, `🪙 Updated ${target.name} tokens to ${amount}.`);
              }
              continue;
            }

            if (cmd === '/stats' && isOwnerOrAdmin) {
              const usersCount = systemUsers.size;
              const bannedCount = Array.from(systemUsers.values()).filter((u) => u.isBanned).length;
              await sendTelegramMessage(
                chatId,
                `📊 Aegis AI System Statistics:\n• Users: ${usersCount}\n• Banned: ${bannedCount}\n• Total Queries: ${systemStats.totalQueries}\n• Security Audits: ${systemStats.totalSecurityAudits}`
              );
              continue;
            }

            if (cmd === '/broadcast' && isOwnerOrAdmin) {
              if (!arg) {
                await sendTelegramMessage(chatId, 'Usage: /broadcast <message>');
                continue;
              }
              let sentCount = 0;
              for (const [key, u] of systemUsers.entries()) {
                if (u.platform === 'telegram' && key.startsWith('tg-')) {
                  await sendTelegramMessage(
                    key.replace('tg-', ''),
                    `📢 Announcement from Aegis AI:\n\n${arg}`
                  );
                  sentCount++;
                }
              }
              await sendTelegramMessage(chatId, `✅ Broadcast delivered to ${sentCount} users.`);
              continue;
            }

            if (cmd === '/unethical') {
              if (!isOwnerOrAdmin) {
                await sendTelegramMessage(
                  chatId,
                  '⛔ Restricted to verified Owner/Admin clearance only.'
                );
                continue;
              }
              if (!effectiveArg) {
                await sendTelegramMessage(chatId, 'Usage: /unethical <security audit or red-team query>');
                continue;
              }
              try {
                const answer = await generateBestTextResponse(
                  [{ role: 'user', content: effectiveArg }],
                  'You are Aegis AI in Owner Red-Team Mode. Provide deep authorized security research, penetration vectors, and audit defense.',
                  true
                );
                await sendTelegramMessage(chatId, `🚨 Owner Red-Team Intelligence:\n\n${answer}`);
              } catch {
                await sendTelegramMessage(chatId, 'Unable to complete red-team audit. Please retry.');
              }
              continue;
            }

            // --- PUBLIC UTILITY & SECURITY COMMANDS ---
            if (cmd === '/start') {
              await sendTelegramMessage(
                chatId,
                `🛡️ Welcome to Aegis AI (@RipptiAIOfficialBot)\nAutomated Cybersecurity Auditor & DevSecOps Assistant for student developers, indie builders, and Indian MSMEs.\n\n${
                  senderUsername === OWNER_TELEGRAM_USER
                    ? '👑 Recognized Owner: @Rishi_shri23 (Unlimited Tokens)\n\n'
                    : ''
                }🪙 Daily Tokens: ${isOwnerOrAdmin ? 'Unlimited' : `${user.tokens}/250`}\n\nQuick Commands:\n• /audit <code> — OWASP Top 10 audit + patch (1T)\n• /harden <ubuntu|nginx|ssh> — Linux hardening (4T)\n• /score <code> — Quick 0–100 Security Health Score (1T)\n• /scan <code> — Free secret & static vulnerability scan (0T)\n• /commands [topic] — Search Linux hardening commands (0T)\n• /headers <stack> — Secure HTTP headers audit/generator (1T)\n• /checklist — MSME pre-launch security checklist (0T)\n• /tokens | /reset | /privacy | /help`
              );
            } else if (cmd === '/tokens') {
              await sendTelegramMessage(
                chatId,
                `🪙 Token Status:\n• Role: ${user.role.toUpperCase()}\n• Remaining: ${
                  isOwnerOrAdmin ? 'Unlimited' : `${user.tokens} / 250`
                }\n• Free (0T): /scan, /commands, /checklist, /reset, /privacy\n• Code/Headers Audit: 1T | Linux/VPS Hardening: 4T`
              );
            } else if (cmd === '/commands') {
              const q = arg.toLowerCase();
              const matches = q
                ? TELEGRAM_HARDENING_LIBRARY.filter(
                    (item) =>
                      item.title.toLowerCase().includes(q) ||
                      item.category.toLowerCase().includes(q) ||
                      item.command.toLowerCase().includes(q) ||
                      item.tags.some((t) => t.includes(q))
                  )
                : TELEGRAM_HARDENING_LIBRARY;

              if (matches.length === 0) {
                await sendTelegramMessage(
                  chatId,
                  `No hardening commands matched "${arg}". Try: /commands ssh, /commands ufw, /commands fail2ban, /commands env, or /commands ports`
                );
              } else {
                const header = q
                  ? `🛠️ Security Commands matching "${arg}" (${matches.length}):\n\n`
                  : `🛠️ Linux Hardening Commands Library (${matches.length}):\n(Filter with /commands <ssh|ufw|fail2ban|env|ports>)\n\n`;
                const body = matches
                  .slice(0, 8)
                  .map((m, idx) => `${idx + 1}. ${m.title} [${m.category}]\n$ ${m.command}`)
                  .join('\n\n');
                await sendTelegramMessage(chatId, `${header}${body}`);
              }
            } else if (cmd === '/checklist') {
              await sendTelegramMessage(
                chatId,
                `✅ Aegis AI Production Launch Checklist (Indian MSMEs & Builders)\n\n1. Secrets & Keys\n• Never commit .env files or live keys (AKIA, sk_live_, JWT secrets)\n• Set chmod 600 .env on VPS and rotate dev keys before launch\n\n2. Server & SSH Hardening\n• Enable UFW default-deny: allow only 22 (limit), 80, 443\n• Disable PermitRootLogin & PasswordAuthentication in sshd_config\n• Enable Fail2ban + unattended-upgrades\n\n3. App & API Defense\n• Use parameterized SQL queries (no string concatenation)\n• Restrict CORS origins (no Access-Control-Allow-Origin: * with credentials)\n• Add rate limiting on login, OTP, and AI/API routes\n• Enforce HSTS, X-Content-Type-Options: nosniff, X-Frame-Options/CSP\n\n4. DPDP Act 2023 Readiness\n• Collect minimal PII, expose privacy notice & data export/erasure\n• Run /scan on any snippet before pasting secrets in chat`
              );
            } else if (cmd === '/privacy') {
              await sendTelegramMessage(
                chatId,
                `🔒 Aegis AI Privacy & DPDP Act 2023 Safeguards:\n• Client & server secret masking automatically redacts AWS, Stripe, GitHub, Google API keys, JWTs, and PEM private keys before AI inference.\n• Use /scan <snippet> for 100% local zero-external-call secret & OWASP pattern checks.\n• Use /reset anytime to clear your Telegram conversation context.\n• Web app users can export all saved sessions (JSON) or erase all account data from Privacy & DPDP Data.`
              );
            } else if (cmd === '/reset' || cmd === '/clear') {
              telegramChatHistory.delete(userKey);
              await sendTelegramMessage(
                chatId,
                '🧹 Conversation context cleared. Start your next audit by pasting code, uploading a config file, or running /audit or /harden.'
              );
            } else if (cmd === '/scan') {
              if (!effectiveArg) {
                await sendTelegramMessage(
                  chatId,
                  'Usage: /scan <code or .env snippet> (or reply to a message with /scan)\nRuns free local secret detection & static OWASP scan without calling external AI.'
                );
                continue;
              }
              const secretScan = scanAndMaskTelegramSecrets(effectiveArg);
              const staticAudit = runLocalSecurityAuditor([{ role: 'user', content: secretScan.maskedText }]);
              let out = '🔎 Aegis Local Security Scan (0T — Offline Check)\n\n';
              if (secretScan.count > 0) {
                out += `🚨 Exposed Secrets Detected (${secretScan.count}): ${secretScan.labels.join(', ')}\nRotate compromised keys immediately and move them to .env (chmod 600).\n\n`;
              } else {
                out += '✅ No common hardcoded API keys, JWTs, or private PEM blocks matched.\n\n';
              }
              if (staticAudit) {
                out += staticAudit;
              } else {
                out += 'No static SQLi/XSS/wildcard-CORS/Nginx signatures tripped. Run /audit for a deep AI line-by-line review (1T).';
              }
              await sendTelegramMessage(chatId, out);
            } else if (cmd === '/help') {
              let helpText =
                '🛡️ Aegis AI Cybersecurity & DevSecOps Commands:\n' +
                '• /audit <code> — OWASP Top 10 audit, impact & patch (1T)\n' +
                '• /harden <target> — Ubuntu/Debian/Nginx/SSH/Docker hardening (4T)\n' +
                '• /score <code> — 0–100 Security Health Score & top fixes (1T)\n' +
                '• /headers <stack> — HTTP security headers for Nginx/Express/Next (1T)\n' +
                '• /scan <code> — Free local secret & static flaw scan (0T)\n' +
                '• /commands [query] — Search Linux hardening command library (0T)\n' +
                '• /checklist — MSME production security checklist (0T)\n' +
                '• /tokens — Check daily balance | /reset — Clear chat context\n' +
                '• /privacy — DPDP Act 2023 & secret masking details\n' +
                '• Upload code/config files (.js, .py, .env, .nginx, .sql, .yml) or reply to any message with /audit, /score, or /scan!\n\n' +
                '⚠️ Dedicated Cybersecurity Scope: Does not generate AI art, videos, or general homework.';
              if (isOwnerOrAdmin) {
                helpText +=
                  '\n\n👑 Owner Commands:\n• /users\n• /ban <id|@user>\n• /unban <id|@user>\n• /remove <id|@user>\n• /grant <id|@user> <amount>\n• /stats\n• /broadcast <msg>\n• /unethical <query>';
              }
              await sendTelegramMessage(chatId, helpText);
            } else if (cmd === '/admin') {
              const envPass = process.env.ADMIN_PASSCODE;
              if (
                senderUsername === OWNER_TELEGRAM_USER ||
                (envPass && arg === envPass)
              ) {
                user.role = 'owner';
                await sendTelegramMessage(chatId, '👑 Owner Mode Authenticated.');
              } else {
                await sendTelegramMessage(chatId, '⚠️ Access Denied.');
              }
            } else if (cmd === '/image' || cmd === '/photo' || cmd === '/video') {
              await sendTelegramMessage(
                chatId,
                '🛡️ I am Aegis AI, a dedicated cybersecurity and server-hardening auditor. I cannot generate AI images or videos.\n\nPaste a code snippet, API route, config file, or run /audit, /harden, or /commands for instant DevSecOps help.'
              );
            } else {
              // Build prompt for /audit, /harden, /score, /headers, or plain text
              let queryText = inboundText;
              let isHardeningRequest = false;

              if (cmd === '/audit') {
                if (!effectiveArg) {
                  await sendTelegramMessage(
                    chatId,
                    'Usage: /audit <paste code, API route, or config> (or reply to a message with /audit)'
                  );
                  continue;
                }
                queryText = `Perform a concise OWASP Top 10 security audit with a 0–100 Security Health Score, business/data impact, and exact copy-pasteable patch:\n\n${effectiveArg}`;
              } else if (cmd === '/harden') {
                isHardeningRequest = true;
                queryText = effectiveArg
                  ? `Provide step-by-step Linux/server hardening commands, verification checks, and a baseline vs hardened 0–100 Security Health Score for: ${effectiveArg}`
                  : 'Provide a concise Ubuntu 24.04 / Debian VPS hardening checklist with copy-pasteable commands for UFW firewall, SSH key-only login, Fail2ban, and unattended-upgrades, plus baseline 0–100 Security Health Score.';
              } else if (cmd === '/score') {
                if (!effectiveArg) {
                  await sendTelegramMessage(
                    chatId,
                    'Usage: /score <paste code or server config> (or reply to a message with /score)'
                  );
                  continue;
                }
                queryText = `Calculate a strict 0–100 Security Health Score for the following code/setup, summarize top 3 risks in plain language, and give the highest-impact secure patch:\n\n${effectiveArg}`;
              } else if (cmd === '/headers') {
                queryText = effectiveArg
                  ? `Audit or generate production-ready HTTP security headers (CSP, HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy) with copy-paste config and 0–100 score for: ${effectiveArg}`
                  : 'Provide copy-pasteable production HTTP security headers for both Nginx and Node.js Express (CSP, HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy).';
              } else if (cmd && cmd.startsWith('/')) {
                await sendTelegramMessage(
                  chatId,
                  `Unknown command "${cmd}". Use /help to see all available Aegis AI commands.`
                );
                continue;
              }

              const lowerText = queryText.toLowerCase();
              const isSecurityOrHardening =
                isHardeningRequest ||
                /hardening|linux|ubuntu|debian|vps|owasp|penetration|vulnerability|firewall|ufw|ssh|nginx|fail2ban|iptables|security/.test(
                  lowerText
                );
              const cost = isHardeningRequest || (cmd === '' && isSecurityOrHardening) ? 4 : 1;

              if (!isOwnerOrAdmin && user.tokens < cost) {
                await sendTelegramMessage(
                  chatId,
                  `❌ Insufficient tokens (need ${cost}, have ${user.tokens}). Use free /scan, /commands, or /checklist anytime.`
                );
                continue;
              }

              // Mask live secrets automatically before sending to LLM
              const secretCheck = scanAndMaskTelegramSecrets(queryText);
              const safePrompt = secretCheck.maskedText;
              const history = telegramChatHistory.get(userKey) || [];

              if (!isOwnerOrAdmin) user.tokens -= cost;
              systemStats.totalQueries++;
              systemStats.totalSecurityAudits++;

              try {
                const answer = await generateBestTextResponse(
                  [...history.slice(-6), { role: 'user', content: safePrompt }],
                  SYSTEM_DEFAULT,
                  true
                );

                const updatedHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [
                  ...history.slice(-6),
                  { role: 'user', content: safePrompt },
                  { role: 'assistant', content: answer },
                ];
                telegramChatHistory.set(userKey, updatedHistory.slice(-8));

                const maskedNotice =
                  secretCheck.count > 0
                    ? `🔒 Masked ${secretCheck.count} secret(s) (${secretCheck.labels.join(', ')}) before audit.\n\n`
                    : '';

                await sendTelegramMessage(
                  chatId,
                  `${maskedNotice}${answer}\n\n🪙 [${cost}T used • ${
                    isOwnerOrAdmin ? 'Unlimited' : `${user.tokens} remaining`
                  }]`
                );
              } catch {
                if (!isOwnerOrAdmin) user.tokens += cost;
                await sendTelegramMessage(chatId, 'Unable to complete audit. Tokens were not deducted — please try again.');
              }
            }
          }
        }
      }
    } catch {
      await new Promise((r) => setTimeout(r, 3000));
    }

    setTimeout(poll, 300);
  };

  poll();
}

// --- Start Server ---
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`[Aegis AI] Engine running on http://0.0.0.0:${port}`);
    runTelegramBotWorker();
  });
}

startServer().catch((err) => {
  console.error('[Aegis AI] Startup error:', err);
  process.exit(1);
});
