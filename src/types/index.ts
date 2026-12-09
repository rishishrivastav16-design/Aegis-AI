export type UserRole = 'user' | 'admin' | 'owner';
export type AuditMode = 'audit' | 'hardening';

export interface UserProfile {
  uid?: string;
  email: string;
  name: string;
  role: UserRole;
  isLoggedIn: boolean;
  isBanned?: boolean;
  isIncognito?: boolean;
}

export interface TokenAccount {
  role: UserRole;
  tokensRemaining: number;
  maxDailyTokens: number;
  lastResetDate: string;
  authenticatedId?: string;
  userEmail?: string;
}

export interface GeneratedMedia {
  type: 'image' | 'video';
  url: string;
  thumbnailUrl?: string;
  prompt: string;
  title?: string;
  aspectRatio?: string;
  durationSec?: number;
}

export interface GroundingSource {
  title: string;
  url: string;
}

export interface AttachedDocument {
  name: string;
  size: string;
  content: string;
  type: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  tokensCost?: number;
  media?: GeneratedMedia;
  sources?: GroundingSource[];
  imageData?: {
    base64: string;
    mimeType: string;
    fileName?: string;
  };
  attachedDoc?: AttachedDocument;
  isSecurityAudit?: boolean;
  mode?: AuditMode;
  isIncognito?: boolean;
  error?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
  systemInstruction?: string;
  isPersisted?: boolean;
  mode?: AuditMode;
  isSecurityMode?: boolean;
  isIncognito?: boolean;
}

export interface UserRecord {
  id: string;
  name?: string;
  email?: string;
  role: UserRole;
  tokens: number;
  isBanned?: boolean;
  platform: 'telegram' | 'web';
  lastActive: string;
}

export interface AdminStats {
  totalUsers: number;
  totalQueries: number;
  totalTokensUsed: number;
  totalImagesGenerated: number;
  totalVideosGenerated: number;
  totalSecurityAudits: number;
  bannedUsersCount: number;
}
