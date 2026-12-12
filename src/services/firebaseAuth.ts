import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  User,
  signOut
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  updateDoc,
  writeBatch,
  serverTimestamp
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

const provider = new GoogleAuthProvider();
provider.addScope('https://www.googleapis.com/auth/spreadsheets.readonly');
provider.setCustomParameters({
  prompt: 'consent'
});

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
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export interface EmployeeProfile {
  uid: string;
  employeeId: string;
  fullName: string;
  feaOffice: string;
  email: string;
  role: 'employee';
}

const EMPLOYEE_ID_PATTERN = /^[a-zA-Z0-9_-]{3,32}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 100000,
      hash: 'SHA-256'
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptEmailWithPassword(email: string, password: string): Promise<{ encryptedEmail: string; iv: string; salt: string }> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    textEncoder.encode(email)
  );
  return {
    encryptedEmail: toBase64(new Uint8Array(ciphertext)),
    iv: toBase64(iv),
    salt: toBase64(salt)
  };
}

async function decryptEmailWithPassword(
  payload: { encryptedEmail: string; iv: string; salt: string },
  password: string
): Promise<string | null> {
  try {
    const salt = fromBase64(payload.salt);
    const iv = fromBase64(payload.iv);
    const ciphertext = fromBase64(payload.encryptedEmail);
    const key = await deriveAesKey(password, salt);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    return textDecoder.decode(decrypted);
  } catch {
    return null;
  }
}

export class AuthActionError extends Error {
  code: string;
  constructor(message: string, code = 'auth/custom-error') {
    super(message);
    this.name = 'AuthActionError';
    this.code = code;
  }
}

function mapFirebaseAuthError(error: any, fallbackMessage: string): AuthActionError {
  const code = error?.code || '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return new AuthActionError(
        'ระบบยังไม่ได้เปิดใช้งาน Email/Password Sign-In ใน Firebase Console กรุณาเปิดใช้งานในเมนู Authentication > Sign-in method ก่อนใช้งาน',
        code
      );
    case 'auth/email-already-in-use':
      return new AuthActionError('อีเมลนี้ถูกลงทะเบียนในระบบแล้ว กรุณาใช้อีเมลอื่นหรือกดลืมรหัสผ่าน', code);
    case 'auth/invalid-email':
      return new AuthActionError('รูปแบบอีเมลไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง', code);
    case 'auth/weak-password':
      return new AuthActionError('รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร', code);
    case 'auth/user-not-found':
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return new AuthActionError('รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง', code);
    case 'auth/too-many-requests':
      return new AuthActionError('มีการพยายามเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่', code);
    case 'auth/popup-closed-by-user':
      return new AuthActionError('ยกเลิกการเข้าสู่ระบบด้วยบัญชี Google', code);
    default:
      return new AuthActionError(error?.message || fallbackMessage, code || 'auth/unknown');
  }
}

let isSigningIn = false;
let cachedAccessToken: string | null = sessionStorage.getItem('g_sheets_access_token');

export const subscribeAuthState = (
  onChange: (state: { authReady: boolean; user: User | null; accessToken: string | null }) => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (!user) {
      cachedAccessToken = null;
      sessionStorage.removeItem('g_sheets_access_token');
      onChange({ authReady: true, user: null, accessToken: null });
      return;
    }
    const token = cachedAccessToken || sessionStorage.getItem('g_sheets_access_token');
    onChange({ authReady: true, user, accessToken: token });
  });
};

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      cachedAccessToken = null;
      sessionStorage.removeItem('g_sheets_access_token');
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const fetchUserProfile = async (uid: string): Promise<EmployeeProfile | null> => {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: String(data.uid || uid),
      employeeId: String(data.employeeId || ''),
      fullName: String(data.fullName || ''),
      feaOffice: String(data.feaOffice || ''),
      email: String(data.email || ''),
      role: 'employee'
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
};

export const registerEmployeeAccount = async (input: {
  employeeId: string;
  fullName: string;
  feaOffice: string;
  email: string;
  password: string;
}): Promise<{ user: User; profile: EmployeeProfile }> => {
  const employeeId = input.employeeId.trim();
  const fullName = input.fullName.trim();
  const feaOffice = input.feaOffice.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!EMPLOYEE_ID_PATTERN.test(employeeId)) {
    throw new AuthActionError('รหัสพนักงานต้องเป็นตัวอักษรภาษาอังกฤษหรือตัวเลข ความยาว 3–32 ตัวอักษร (รองรับ _ หรือ -)', 'auth/invalid-employee-id');
  }
  if (!fullName || fullName.length > 120) {
    throw new AuthActionError('กรุณากรอกชื่อ-นามสกุล (ไม่เกิน 120 ตัวอักษร)', 'auth/invalid-name');
  }
  if (!feaOffice || feaOffice.length > 80) {
    throw new AuthActionError('กรุณาเลือกสังกัด กฟฟ.', 'auth/invalid-office');
  }
  if (!EMAIL_PATTERN.test(email) || email.length > 160) {
    throw new AuthActionError('กรุณากรอกอีเมลให้ถูกต้อง', 'auth/invalid-email');
  }
  if (password.length < 6) {
    throw new AuthActionError('รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร', 'auth/weak-password');
  }

  // Check if employeeId already registered in vault
  const vaultPath = `employeeKeyVault/${employeeId}`;
  try {
    const existingVault = await getDoc(doc(db, 'employeeKeyVault', employeeId));
    if (existingVault.exists()) {
      throw new AuthActionError('รหัสพนักงานนี้ถูกลงทะเบียนในระบบแล้ว กรุณาเข้าสู่ระบบหรือกดลืมรหัสผ่าน', 'auth/employee-exists');
    }
  } catch (err) {
    if (err instanceof AuthActionError) throw err;
    handleFirestoreError(err, OperationType.GET, vaultPath);
  }

  let createdUser: User;
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    createdUser = cred.user;
    await updateProfile(createdUser, { displayName: `${fullName} (${employeeId})` });
  } catch (err: any) {
    throw mapFirebaseAuthError(err, 'ไม่สามารถสร้างบัญชีผู้ใช้งานได้');
  }

  const encrypted = await encryptEmailWithPassword(email, password);
  const userPath = `users/${createdUser.uid}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', createdUser.uid), {
      uid: createdUser.uid,
      employeeId,
      fullName,
      feaOffice,
      email,
      role: 'employee',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    batch.set(doc(db, 'employeeKeyVault', employeeId), {
      uid: createdUser.uid,
      employeeId,
      encryptedEmail: encrypted.encryptedEmail,
      iv: encrypted.iv,
      salt: encrypted.salt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  return {
    user: createdUser,
    profile: {
      uid: createdUser.uid,
      employeeId,
      fullName,
      feaOffice,
      email,
      role: 'employee'
    }
  };
};

export const loginWithEmployeeOrEmail = async (input: {
  identifier: string;
  password: string;
}): Promise<{ user: User; profile: EmployeeProfile | null }> => {
  const identifier = input.identifier.trim();
  const password = input.password;

  if (!identifier) {
    throw new AuthActionError('กรุณากรอกรหัสพนักงานหรืออีเมล', 'auth/missing-identifier');
  }
  if (!password) {
    throw new AuthActionError('กรุณากรอกรหัสผ่าน', 'auth/missing-password');
  }

  const isEmailLogin = identifier.includes('@');
  let resolvedEmail = '';

  if (isEmailLogin) {
    if (!EMAIL_PATTERN.test(identifier)) {
      throw new AuthActionError('รูปแบบอีเมลไม่ถูกต้อง', 'auth/invalid-email');
    }
    resolvedEmail = identifier.toLowerCase();
  } else {
    if (!EMPLOYEE_ID_PATTERN.test(identifier)) {
      throw new AuthActionError('รูปแบบรหัสพนักงานไม่ถูกต้อง (ใช้ตัวอักษรภาษาอังกฤษ/ตัวเลข 3–32 ตัวอักษร)', 'auth/invalid-employee-id');
    }
    const vaultPath = `employeeKeyVault/${identifier}`;
    let vaultSnap;
    try {
      vaultSnap = await getDoc(doc(db, 'employeeKeyVault', identifier));
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, vaultPath);
    }

    if (!vaultSnap.exists()) {
      throw new AuthActionError('ไม่พบรหัสพนักงานนี้ในระบบ กรุณาลงทะเบียนก่อนเข้าใช้งาน', 'auth/user-not-found');
    }

    const vaultData = vaultSnap.data();
    const decrypted = await decryptEmailWithPassword(
      {
        encryptedEmail: String(vaultData.encryptedEmail || ''),
        iv: String(vaultData.iv || ''),
        salt: String(vaultData.salt || '')
      },
      password
    );

    if (!decrypted || !EMAIL_PATTERN.test(decrypted)) {
      throw new AuthActionError(
        'รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง (หากคุณเพิ่งรีเซ็ตรหัสผ่านทางอีเมล กรุณาเข้าสู่ระบบด้วยอีเมล 1 ครั้งเพื่ออัปเดตข้อมูล)',
        'auth/wrong-password'
      );
    }
    resolvedEmail = decrypted.toLowerCase();
  }

  let user: User;
  try {
    const cred = await signInWithEmailAndPassword(auth, resolvedEmail, password);
    user = cred.user;
  } catch (err: any) {
    throw mapFirebaseAuthError(err, 'เข้าสู่ระบบไม่สำเร็จ');
  }

  const profile = await fetchUserProfile(user.uid);

  // If logged in via email (e.g., after password reset), sync encrypted vault with current password
  if (isEmailLogin && profile?.employeeId) {
    const vaultPath = `employeeKeyVault/${profile.employeeId}`;
    try {
      const encrypted = await encryptEmailWithPassword(resolvedEmail, password);
      await updateDoc(doc(db, 'employeeKeyVault', profile.employeeId), {
        encryptedEmail: encrypted.encryptedEmail,
        iv: encrypted.iv,
        salt: encrypted.salt,
        updatedAt: serverTimestamp()
      });
    } catch (err) {
      console.warn('Could not refresh employee key vault:', vaultPath, err);
    }
  }

  return { user, profile };
};

export const sendEmployeePasswordReset = async (email: string): Promise<void> => {
  const cleanEmail = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(cleanEmail)) {
    throw new AuthActionError('กรุณากรอกอีเมลที่ลงทะเบียนไว้ให้ถูกต้อง', 'auth/invalid-email');
  }
  try {
    await sendPasswordResetEmail(auth, cleanEmail);
  } catch (err: any) {
    throw mapFirebaseAuthError(err, 'ไม่สามารถส่งอีเมลรีเซ็ตรหัสผ่านได้');
  }
};

export const googleSignIn = async (): Promise<{ user: User; accessToken: string } | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('ไม่พบ Access Token จากการเข้าสู่ระบบ Google');
    }

    cachedAccessToken = credential.accessToken;
    sessionStorage.setItem('g_sheets_access_token', cachedAccessToken);
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error: any) {
    console.error('Sign in error:', error);
    throw mapFirebaseAuthError(error, 'เข้าสู่ระบบ Google ไม่สำเร็จ');
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = async (): Promise<string | null> => {
  if (!cachedAccessToken) {
    cachedAccessToken = sessionStorage.getItem('g_sheets_access_token');
  }
  return cachedAccessToken;
};

export const logout = async () => {
  await signOut(auth);
  cachedAccessToken = null;
  sessionStorage.removeItem('g_sheets_access_token');
};
