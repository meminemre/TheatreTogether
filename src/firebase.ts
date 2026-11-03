import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  collection,
  getDocs,
  query,
  where,
  serverTimestamp
} from 'firebase/firestore';

const rawApiKey = import.meta.env.VITE_FIREBASE_API_KEY || '';
const rawProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || '';

export const isFirebaseConfigured = Boolean(
  rawApiKey &&
    rawApiKey !== 'your_api_key' &&
    rawProjectId &&
    rawProjectId !== 'your_project_id'
);

const firebaseConfig = {
  apiKey: rawApiKey || 'demo-api-key',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'demo-project.firebaseapp.com',
  projectId: rawProjectId || 'demo-project',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'demo-project.appspot.com',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '000000000000',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:000000000000:web:000000000000'
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: boolean | string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Validate connection to Firestore on boot only when external Firebase env vars are configured
async function testConnection() {
  if (!isFirebaseConfigured) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export type UserRole = 'admin' | 'moderator' | 'user';

export interface FirestoreUserProfile {
  uid: string;
  username: string;
  role: UserRole;
  avatarColor: string;
  universityDomain: string;
  isMutedChat: boolean;
  isMutedVoice: boolean;
  isBanned: boolean;
}

export const BOOTSTRAPPED_ADMIN_EMAIL = (
  import.meta.env.VITE_ADMIN_EMAIL || 'admin@example.com'
)
  .trim()
  .toLowerCase();

export function extractEmailDomain(emailOrUsername?: string | null): string {
  if (!emailOrUsername) return 'theatretogether.app';
  const clean = emailOrUsername.trim().toLowerCase();
  if (clean.includes('@')) {
    const parts = clean.split('@');
    return parts.length === 2 && parts[1] ? parts[1].slice(0, 64) : 'theatretogether.app';
  }
  return 'theatretogether.app';
}

export function sanitizeUsername(raw: string): string {
  const cleaned = raw.trim().slice(0, 24);
  if (cleaned.length < 2) {
    return `Player_${Math.floor(100 + Math.random() * 900)}`;
  }
  return cleaned;
}

/**
 * Signs in with Google (allows any valid email address, no domain restriction).
 */
export async function signInWithGoogleAccount(): Promise<{
  user: User;
  existingProfile: FirestoreUserProfile | null;
}> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({
    prompt: 'select_account'
  });

  const result = await signInWithPopup(auth, provider);
  const user = result.user;

  const existingProfile = await fetchUserPublicProfile(user.uid);
  return { user, existingProfile };
}

export async function fetchUserPublicProfile(uid: string): Promise<FirestoreUserProfile | null> {
  if (!isFirebaseConfigured) return null;
  const path = `users_public/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users_public', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: data.uid,
      username: data.username,
      role: (data.role as UserRole) || 'user',
      avatarColor: data.avatarColor || '#3b82f6',
      universityDomain: data.universityDomain || 'theatretogether.app',
      isMutedChat: !!data.isMutedChat,
      isMutedVoice: !!data.isMutedVoice,
      isBanned: !!data.isBanned
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createOrRegisterUserProfile(params: {
  uid: string;
  email: string;
  username: string;
  avatarColor: string;
}): Promise<FirestoreUserProfile> {
  const cleanUsername = sanitizeUsername(params.username);
  const cleanColor = (params.avatarColor || '#3b82f6').slice(0, 16);
  const isBootstrapAdmin = params.email.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
  const role: UserRole = isBootstrapAdmin ? 'admin' : 'user';
  const universityDomain = extractEmailDomain(params.email);

  if (!isFirebaseConfigured) {
    return {
      uid: params.uid,
      username: cleanUsername,
      role,
      avatarColor: cleanColor,
      universityDomain,
      isMutedChat: false,
      isMutedVoice: false,
      isBanned: false
    };
  }

  const publicPath = `users_public/${params.uid}`;
  try {
    await setDoc(doc(db, 'users_public', params.uid), {
      uid: params.uid,
      username: cleanUsername,
      role,
      avatarColor: cleanColor,
      universityDomain,
      isMutedChat: false,
      isMutedVoice: false,
      isBanned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, publicPath);
  }

  // Isolate private email PII into /users_private/{uid}
  if (params.email) {
    const privatePath = `users_private/${params.uid}`;
    try {
      const privSnap = await getDoc(doc(db, 'users_private', params.uid));
      if (!privSnap.exists()) {
        await setDoc(doc(db, 'users_private', params.uid), {
          uid: params.uid,
          email: params.email.trim().slice(0, 120),
          createdAt: serverTimestamp()
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, privatePath);
    }
  }

  if (isBootstrapAdmin) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', params.uid));
      if (!adminSnap.exists()) {
        await setDoc(doc(db, 'admins', params.uid), {
          uid: params.uid,
          createdAt: serverTimestamp()
        });
      }
    } catch {
      // Ignore if already exists
    }
  }

  return {
    uid: params.uid,
    username: cleanUsername,
    role,
    avatarColor: cleanColor,
    universityDomain,
    isMutedChat: false,
    isMutedVoice: false,
    isBanned: false
  };
}

export async function updateCustomUsernameInFirestore(
  uid: string,
  newUsername: string,
  avatarColor: string
): Promise<string> {
  const cleanUsername = sanitizeUsername(newUsername);
  const cleanColor = (avatarColor || '#3b82f6').slice(0, 16);
  if (!isFirebaseConfigured) return cleanUsername;
  const path = `users_public/${uid}`;

  try {
    await updateDoc(doc(db, 'users_public', uid), {
      username: cleanUsername,
      avatarColor: cleanColor,
      updatedAt: serverTimestamp()
    });
    return cleanUsername;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserRoleInFirestore(
  targetUid: string,
  newRole: 'moderator' | 'user'
): Promise<void> {
  if (!isFirebaseConfigured) return;
  const path = `users_public/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users_public', targetUid), {
      role: newRole,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserModerationInFirestore(
  targetUid: string,
  updates: { isMutedChat?: boolean; isMutedVoice?: boolean; isBanned?: boolean }
): Promise<void> {
  if (!isFirebaseConfigured) return;
  const path = `users_public/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users_public', targetUid), {
      ...updates,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAllRegisteredUsersFromFirestore(): Promise<FirestoreUserProfile[]> {
  if (!isFirebaseConfigured || !auth.currentUser) return [];
  const path = 'users_public';
  try {
    const q = query(collection(db, 'users_public'), where('isBanned', '==', false));
    const snap = await getDocs(q);
    const list: FirestoreUserProfile[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      list.push({
        uid: d.uid,
        username: d.username,
        role: (d.role as UserRole) || 'user',
        avatarColor: d.avatarColor || '#3b82f6',
        universityDomain: d.universityDomain || 'theatretogether.app',
        isMutedChat: !!d.isMutedChat,
        isMutedVoice: !!d.isMutedVoice,
        isBanned: !!d.isBanned
      });
    });
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export { onAuthStateChanged, signOut };
export type { User };
