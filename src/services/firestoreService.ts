import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { ChatSession, Message, UserRecord, UserRole } from '../types';

export const OWNER_EMAILS = ['jshandicraftss@gmail.com', 'rishishrivastav23@gmail.com'];

export interface StoredMediaCreation {
  id: string;
  userId: string;
  type: 'image' | 'video';
  prompt: string;
  url: string;
  thumbnailUrl?: string;
  tokensCost: number;
  createdAtMs: number;
}

export interface PersistedUserDoc {
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  tokensRemaining: number;
  maxDailyTokens: number;
  lastResetDate: string;
  isBanned: boolean;
  platform: 'web' | 'telegram';
}

export function getTodayUtcString(): string {
  return new Date().toISOString().split('T')[0];
}

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `id-${Date.now()}`;
}

export function isOwnerEmailAddress(email?: string | null): boolean {
  if (!email) return false;
  return OWNER_EMAILS.includes(email.toLowerCase().trim());
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? Date.now() : parsed;
  }
  return Date.now();
}

export async function syncOrCreateUserProfile(firebaseUser: User): Promise<PersistedUserDoc> {
  const uid = sanitizeFirestoreId(firebaseUser.uid);
  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  const todayUtc = getTodayUtcString();
  const isOwner = Boolean(firebaseUser.emailVerified && isOwnerEmailAddress(firebaseUser.email));

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const displayName = (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'User').slice(0, 100);
      const email = (firebaseUser.email || '').slice(0, 254);
      const initialDoc = {
        uid,
        email,
        name: displayName,
        role: isOwner ? 'owner' : 'user',
        tokensRemaining: 250,
        maxDailyTokens: 250,
        lastResetDate: todayUtc,
        isBanned: false,
        platform: 'web' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, initialDoc);
      return {
        uid,
        email,
        name: displayName,
        role: initialDoc.role as UserRole,
        tokensRemaining: 250,
        maxDailyTokens: 250,
        lastResetDate: todayUtc,
        isBanned: false,
        platform: 'web',
      };
    }

    const data = snap.data();
    const role: UserRole = isOwner ? 'owner' : (data.role as UserRole) || 'user';
    let tokensRemaining = typeof data.tokensRemaining === 'number' ? data.tokensRemaining : 250;
    let lastResetDate = typeof data.lastResetDate === 'string' ? data.lastResetDate : todayUtc;

    // Server-validated daily UTC reset
    if (lastResetDate !== todayUtc && !data.isBanned) {
      tokensRemaining = 250;
      lastResetDate = todayUtc;
      await updateDoc(userRef, {
        tokensRemaining: 250,
        lastResetDate: todayUtc,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      uid,
      email: data.email || firebaseUser.email || '',
      name: data.name || firebaseUser.displayName || 'User',
      role,
      tokensRemaining,
      maxDailyTokens: 250,
      lastResetDate,
      isBanned: Boolean(data.isBanned),
      platform: data.platform || 'web',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateTokensInFirestore(
  uid: string,
  newTokens: number,
  lastResetDate: string
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `users/${safeUid}`;
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      tokensRemaining: Math.max(0, Math.min(250, Math.floor(newTokens))),
      lastResetDate,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function ensureSessionInFirestore(
  uid: string,
  session: ChatSession
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeSessionId = sanitizeFirestoreId(session.id);
  const path = `users/${safeUid}/sessions/${safeSessionId}`;
  const sessionRef = doc(db, 'users', safeUid, 'sessions', safeSessionId);
  const safeTitle = (session.title || 'New chat').trim().slice(0, 120) || 'New chat';

  try {
    const existing = await getDoc(sessionRef);
    const payload: Record<string, unknown> = {
      id: safeSessionId,
      userId: safeUid,
      title: safeTitle,
      mode: session.mode === 'hardening' ? 'hardening' : 'audit',
      isSecurityMode: Boolean(session.isSecurityMode),
      isIncognito: Boolean(session.isIncognito),
      updatedAt: serverTimestamp(),
    };
    if (session.systemInstruction && session.systemInstruction.trim()) {
      payload.systemInstruction = session.systemInstruction.slice(0, 4000);
    }

    if (!existing.exists()) {
      await setDoc(sessionRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      const updatePayload: Record<string, unknown> = {
        title: safeTitle,
        mode: session.mode === 'hardening' ? 'hardening' : 'audit',
        isSecurityMode: Boolean(session.isSecurityMode),
        isIncognito: Boolean(session.isIncognito),
        updatedAt: serverTimestamp(),
      };
      if (session.systemInstruction !== undefined) {
        updatePayload.systemInstruction = session.systemInstruction.slice(0, 4000);
      }
      await updateDoc(sessionRef, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveMessageInFirestore(
  uid: string,
  sessionId: string,
  message: Message
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeSessionId = sanitizeFirestoreId(sessionId);
  const safeMsgId = sanitizeFirestoreId(message.id);
  const path = `users/${safeUid}/sessions/${safeSessionId}/messages/${safeMsgId}`;
  const msgRef = doc(db, 'users', safeUid, 'sessions', safeSessionId, 'messages', safeMsgId);

  try {
    const existing = await getDoc(msgRef);
    const safeContent = (message.content || '').slice(0, 48000);

    if (!existing.exists()) {
      const createDoc: Record<string, unknown> = {
        id: safeMsgId,
        userId: safeUid,
        sessionId: safeSessionId,
        role: message.role,
        content: safeContent,
        createdAt: serverTimestamp(),
      };
      if (typeof message.tokensCost === 'number') {
        createDoc.tokensCost = Math.max(0, Math.min(50, message.tokensCost));
      }
      if (message.media) {
        createDoc.mediaType = message.media.type;
        createDoc.mediaUrl = message.media.url.slice(0, 2000);
        createDoc.mediaPrompt = message.media.prompt.slice(0, 1000);
      }
      if (typeof message.isSecurityAudit === 'boolean') {
        createDoc.isSecurityAudit = message.isSecurityAudit;
      }
      if (message.mode === 'audit' || message.mode === 'hardening') {
        createDoc.mode = message.mode;
      }
      if (typeof message.isIncognito === 'boolean') {
        createDoc.isIncognito = message.isIncognito;
      }
      await setDoc(msgRef, createDoc);
    } else {
      const updateDocData: Record<string, unknown> = {
        content: safeContent,
      };
      if (typeof message.tokensCost === 'number') {
        updateDocData.tokensCost = Math.max(0, Math.min(50, message.tokensCost));
      }
      if (message.media) {
        updateDocData.mediaType = message.media.type;
        updateDocData.mediaUrl = message.media.url.slice(0, 2000);
        updateDocData.mediaPrompt = message.media.prompt.slice(0, 1000);
      }
      if (typeof message.isSecurityAudit === 'boolean') {
        updateDocData.isSecurityAudit = message.isSecurityAudit;
      }
      if (message.mode === 'audit' || message.mode === 'hardening') {
        updateDocData.mode = message.mode;
      }
      if (typeof message.isIncognito === 'boolean') {
        updateDocData.isIncognito = message.isIncognito;
      }
      await updateDoc(msgRef, updateDocData);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadMessagesFromFirestore(
  uid: string,
  sessionId: string
): Promise<Message[]> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeSessionId = sanitizeFirestoreId(sessionId);
  const path = `users/${safeUid}/sessions/${safeSessionId}/messages`;

  try {
    const q = query(
      collection(db, 'users', safeUid, 'sessions', safeSessionId, 'messages'),
      orderBy('createdAt', 'asc')
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const msg: Message = {
        id: data.id || d.id,
        role: data.role === 'assistant' ? 'assistant' : 'user',
        content: data.content || '',
        timestamp: timestampToMs(data.createdAt),
        tokensCost: typeof data.tokensCost === 'number' ? data.tokensCost : undefined,
        isSecurityAudit: Boolean(data.isSecurityAudit),
        mode: data.mode === 'hardening' ? 'hardening' : data.mode === 'audit' ? 'audit' : undefined,
        isIncognito: typeof data.isIncognito === 'boolean' ? data.isIncognito : undefined,
      };
      if (data.mediaType && data.mediaType !== 'none' && data.mediaUrl) {
        msg.media = {
          type: data.mediaType === 'video' ? 'video' : 'image',
          url: data.mediaUrl,
          prompt: data.mediaPrompt || '',
        };
      }
      return msg;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeToSessionsFirestore(
  uid: string,
  onSessions: (sessions: ChatSession[]) => void
): () => void {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `users/${safeUid}/sessions`;
  const q = query(
    collection(db, 'users', safeUid, 'sessions'),
    orderBy('updatedAt', 'desc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: ChatSession[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id || d.id,
          title: data.title || 'Chat',
          createdAt: timestampToMs(data.createdAt),
          updatedAt: timestampToMs(data.updatedAt),
          systemInstruction: data.systemInstruction,
          mode: data.mode === 'hardening' ? 'hardening' : 'audit',
          isSecurityMode: Boolean(data.isSecurityMode),
          isIncognito: Boolean(data.isIncognito),
          messages: [],
          isPersisted: true,
        };
      });
      onSessions(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function deleteSessionInFirestore(uid: string, sessionId: string): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeSessionId = sanitizeFirestoreId(sessionId);
  const path = `users/${safeUid}/sessions/${safeSessionId}`;
  try {
    // Delete child messages first to avoid orphaned subcollection documents
    const msgsSnap = await getDocs(collection(db, 'users', safeUid, 'sessions', safeSessionId, 'messages'));
    await Promise.all(msgsSnap.docs.map((m) => deleteDoc(m.ref)));
    await deleteDoc(doc(db, 'users', safeUid, 'sessions', safeSessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteAllUserSessionsInFirestore(uid: string): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `users/${safeUid}/sessions`;
  try {
    const sessSnap = await getDocs(collection(db, 'users', safeUid, 'sessions'));
    await Promise.all(sessSnap.docs.map((d) => deleteSessionInFirestore(safeUid, d.id)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCreationInFirestore(
  uid: string,
  creation: Omit<StoredMediaCreation, 'userId' | 'createdAtMs'>
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeCreationId = sanitizeFirestoreId(creation.id);
  const path = `users/${safeUid}/creations/${safeCreationId}`;

  try {
    const payload: Record<string, unknown> = {
      id: safeCreationId,
      userId: safeUid,
      type: creation.type,
      prompt: (creation.prompt || 'AI Creation').slice(0, 1000),
      url: creation.url.slice(0, 2000),
      tokensCost: Math.max(0, Math.min(50, creation.tokensCost)),
      createdAt: serverTimestamp(),
    };
    if (creation.thumbnailUrl) {
      payload.thumbnailUrl = creation.thumbnailUrl.slice(0, 2000);
    }
    await setDoc(doc(db, 'users', safeUid, 'creations', safeCreationId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeToCreationsFirestore(
  uid: string,
  onCreations: (items: StoredMediaCreation[]) => void
): () => void {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `users/${safeUid}/creations`;
  const q = query(
    collection(db, 'users', safeUid, 'creations'),
    orderBy('createdAt', 'desc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: StoredMediaCreation[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id || d.id,
          userId: data.userId || safeUid,
          type: data.type === 'video' ? 'video' : 'image',
          prompt: data.prompt || '',
          url: data.url || '',
          thumbnailUrl: data.thumbnailUrl,
          tokensCost: typeof data.tokensCost === 'number' ? data.tokensCost : 0,
          createdAtMs: timestampToMs(data.createdAt),
        };
      });
      onCreations(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function deleteCreationInFirestore(uid: string, creationId: string): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const safeId = sanitizeFirestoreId(creationId);
  const path = `users/${safeUid}/creations/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'creations', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listAllUsersFromFirestore(): Promise<UserRecord[]> {
  const path = 'users';
  try {
    const snap = await getDocs(collection(db, 'users'));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.uid || d.id,
        name: data.name || 'User',
        email: data.email || '',
        role: (data.role as UserRole) || 'user',
        tokens: typeof data.tokensRemaining === 'number' ? data.tokensRemaining : 250,
        isBanned: Boolean(data.isBanned),
        platform: data.platform === 'telegram' ? 'telegram' : 'web',
        lastActive: data.updatedAt ? new Date(timestampToMs(data.updatedAt)).toISOString() : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpdateUserInFirestore(
  userId: string,
  updates: { isBanned?: boolean; tokensRemaining?: number; role?: UserRole }
): Promise<void> {
  const safeUid = sanitizeFirestoreId(userId);
  const path = `users/${safeUid}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.isBanned === 'boolean') payload.isBanned = updates.isBanned;
    if (typeof updates.tokensRemaining === 'number') {
      payload.tokensRemaining = Math.max(0, Math.min(250, Math.floor(updates.tokensRemaining)));
    }
    if (updates.role) payload.role = updates.role;
    await updateDoc(doc(db, 'users', safeUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteUserInFirestore(userId: string): Promise<void> {
  const safeUid = sanitizeFirestoreId(userId);
  const path = `users/${safeUid}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
