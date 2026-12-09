import React, { useState } from 'react';
import { Copy, Check, Terminal } from 'lucide-react';

interface MarkdownRendererProps {
  content: string;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
}) => {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const handleCopy = (code: string, index: number) => {
    navigator.clipboard.writeText(code);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  // Split by code blocks ```lang ... ```
  const codeBlockRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let blockIdx = 0;

  while ((match = codeBlockRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      const textChunk = content.substring(lastIndex, match.index);
      parts.push(
        <span key={`text-${lastIndex}`}>{renderFormattedText(textChunk)}</span>
      );
    }

    const lang = match[1] || 'text';
    const code = match[2].trimEnd();
    const currentBlockIdx = blockIdx++;

    parts.push(
      <div
        key={`code-${currentBlockIdx}`}
        className="my-3 rounded-xl overflow-hidden border border-slate-700/70 bg-[#05080f] text-xs sm:text-sm font-mono max-w-full"
      >
        <div className="flex items-center justify-between px-3 py-1.5 bg-[#0c121e] border-b border-slate-800 text-xs text-slate-400">
          <div className="flex items-center gap-1.5 font-medium text-emerald-400">
            <Terminal className="w-3.5 h-3.5 text-emerald-400" />
            <span>{lang || 'code'}</span>
          </div>
          <button
            onClick={() => handleCopy(code, currentBlockIdx)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-xs transition border border-slate-700 cursor-pointer"
            title="Copy code"
          >
            {copiedIndex === currentBlockIdx ? (
              <>
                <Check className="w-3 h-3 text-emerald-400" />
                <span className="text-emerald-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
        <div className="p-3 overflow-x-auto text-slate-200 leading-relaxed font-mono text-[12px] sm:text-[13px] bg-[#05080f]">
          <pre className="whitespace-pre">{code}</pre>
        </div>
      </div>
    );

    lastIndex = codeBlockRegex.lastIndex;
  }

  if (lastIndex < content.length) {
    const remaining = content.substring(lastIndex);
    parts.push(
      <span key={`text-end-${lastIndex}`}>{renderFormattedText(remaining)}</span>
    );
  }

  return <div className="space-y-1.5 leading-relaxed break-words min-w-0">{parts}</div>;
};

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');

  return lines.map((line, lIdx) => {
    const trimmed = line.trim();

    // Horizontal rule
    if (trimmed === '---' || trimmed === '***') {
      return <hr key={lIdx} className="my-3 border-slate-800" />;
    }

    // Headers
    if (line.startsWith('### ')) {
      return (
        <h4 key={lIdx} className="text-sm sm:text-base font-bold text-cyan-200 mt-3 mb-1 flex items-center gap-2">
          <span className="w-1.5 h-1.5 bg-cyan-400 rounded-sm inline-block shrink-0" />
          <span>{formatInline(line.substring(4))}</span>
        </h4>
      );
    }
    if (line.startsWith('## ')) {
      return (
        <h3 key={lIdx} className="text-base sm:text-lg font-bold text-slate-100 mt-3.5 mb-1.5 border-b border-slate-800 pb-1.5 flex items-center gap-2">
          <span className="w-1.5 h-3.5 bg-emerald-400 rounded-sm inline-block shrink-0" />
          <span>{formatInline(line.substring(3))}</span>
        </h3>
      );
    }
    if (line.startsWith('# ')) {
      return (
        <h2 key={lIdx} className="text-lg sm:text-xl font-extrabold text-emerald-300 mt-3 mb-2 tracking-tight">
          {formatInline(line.substring(2))}
        </h2>
      );
    }

    // Blockquote / Risk Impact Callout
    if (trimmed.startsWith('>')) {
      const quoteBody = trimmed.replace(/^>\s?/, '');
      return (
        <blockquote
          key={lIdx}
          className="border border-emerald-500/25 bg-emerald-950/20 px-3.5 py-2 my-2 text-slate-200 text-xs sm:text-sm rounded-xl"
        >
          {formatInline(quoteBody)}
        </blockquote>
      );
    }

    // Bullet points
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      const bulletContent = trimmed.substring(2);
      return (
        <div key={lIdx} className="flex items-start gap-2 ml-1.5 sm:ml-2 my-0.5">
          <span className="text-cyan-400 font-bold select-none text-[10px] mt-1.5 shrink-0">◆</span>
          <span className="text-slate-200 min-w-0 flex-1">{formatInline(bulletContent)}</span>
        </div>
      );
    }

    // Numbered lists
    const numMatch = line.match(/^\s*(\d+)\.\s+(.*)/);
    if (numMatch) {
      return (
        <div key={lIdx} className="flex items-start gap-2 ml-1.5 sm:ml-2 my-0.5">
          <span className="text-cyan-400 font-mono text-xs font-semibold select-none mt-0.5 shrink-0">
            {numMatch[1]}.
          </span>
          <span className="text-slate-200 min-w-0 flex-1">{formatInline(numMatch[2])}</span>
        </div>
      );
    }

    if (!trimmed) {
      return <div key={lIdx} className="h-1.5" />;
    }

    return (
      <p key={lIdx} className="text-slate-200 my-0.5 leading-relaxed">
        {formatInline(line)}
      </p>
    );
  });
}

function formatInline(str: string): React.ReactNode {
  const codeRegex = /`([^`]+)`/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = codeRegex.exec(str)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <span key={`t-${key++}`}>
          {formatRichInline(str.substring(lastIndex, match.index))}
        </span>
      );
    }
    parts.push(
      <code
        key={`code-${key++}`}
        className="px-1.5 py-0.5 mx-0.5 rounded bg-cyan-950/60 text-cyan-300 border border-cyan-800/40 font-mono text-xs break-all"
      >
        {match[1]}
      </code>
    );
    lastIndex = codeRegex.lastIndex;
  }

  if (lastIndex < str.length) {
    parts.push(
      <span key={`t-end-${key++}`}>
        {formatRichInline(str.substring(lastIndex))}
      </span>
    );
  }

  return parts.length > 0 ? parts : str;
}

function formatRichInline(text: string): React.ReactNode {
  // Handle markdown links [label](https://...)
  const linkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  const segments: React.ReactNode[] = [];
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  let key = 0;

  while ((m = linkRegex.exec(text)) !== null) {
    if (m.index > lastIdx) {
      segments.push(
        <React.Fragment key={`seg-${key++}`}>
          {formatBoldAndItalic(text.substring(lastIdx, m.index))}
        </React.Fragment>
      );
    }
    segments.push(
      <a
        key={`lnk-${key++}`}
        href={m[2]}
        target="_blank"
        rel="noopener noreferrer"
        className="text-cyan-300 underline decoration-cyan-500/50 hover:text-cyan-200"
      >
        {m[1]}
      </a>
    );
    lastIdx = linkRegex.lastIndex;
  }

  if (lastIdx < text.length) {
    segments.push(
      <React.Fragment key={`seg-end-${key++}`}>
        {formatBoldAndItalic(text.substring(lastIdx))}
      </React.Fragment>
    );
  }

  return segments.length > 0 ? segments : formatBoldAndItalic(text);
}

function formatBoldAndItalic(text: string): React.ReactNode {
  const boldRegex = /\*\*([^*]+)\*\*/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let k = 0;

  while ((match = boldRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <React.Fragment key={`i-${k++}`}>
          {formatItalic(text.substring(lastIndex, match.index))}
        </React.Fragment>
      );
    }
    parts.push(
      <strong key={`b-${k++}`} className="font-semibold text-cyan-100">
        {match[1]}
      </strong>
    );
    lastIndex = boldRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(
      <React.Fragment key={`i-end-${k++}`}>
        {formatItalic(text.substring(lastIndex))}
      </React.Fragment>
    );
  }

  return parts.length > 0 ? parts : text;
}

function formatItalic(text: string): React.ReactNode {
  const italicRegex = /\*([^*]+)\*/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let k = 0;

  while ((match = italicRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.substring(lastIndex, match.index));
    }
    parts.push(
      <em key={`em-${k++}`} className="italic text-zinc-300">
        {match[1]}
      </em>
    );
    lastIndex = italicRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.substring(lastIndex));
  }

  return parts.length > 0 ? parts : text;
}
