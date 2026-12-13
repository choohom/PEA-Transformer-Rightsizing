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
  collection,
  doc,
  getDoc,
  getDocs,
  getDocFromServer,
  setDoc,
  updateDoc,
  writeBatch,
  query,
  where,
  limit,
  serverTimestamp
} from 'firebase/firestore';
import type { PlanWorkStatus } from '../data/mockTransformers';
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

export const ADMIN_BOOTSTRAP_EMAIL = 'choohom@gmail.com';

export interface DesignatedAdminInfo {
  employeeId: string;
  fullName: string;
  positionNote: string;
}

export const DESIGNATED_ADMINS: ReadonlyArray<DesignatedAdminInfo> = [
  { employeeId: '499965', fullName: 'กิตติ ชูหอม', positionNote: 'ผู้ดูแลระบบ (Admin)' },
  { employeeId: '500412', fullName: 'อนุพงศ์ ตรังคนิเวศ', positionNote: 'ผู้ดูแลระบบ (Admin)' },
  { employeeId: '505759', fullName: 'ซุลกอรนัย ฮูลู', positionNote: 'ผู้ดูแลระบบ (Admin)' }
];

export function normalizeThaiName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

export function getDesignatedAdminByEmployeeId(employeeId: string): DesignatedAdminInfo | undefined {
  const cleanId = employeeId.trim();
  return DESIGNATED_ADMINS.find((a) => a.employeeId === cleanId);
}

export function isDesignatedAdminIdentity(employeeId?: string | null, fullName?: string | null): boolean {
  if (!employeeId || !fullName) return false;
  const admin = getDesignatedAdminByEmployeeId(employeeId);
  if (!admin) return false;
  return normalizeThaiName(fullName) === admin.fullName;
}

export interface EmployeeProfile {
  uid: string;
  employeeId: string;
  fullName: string;
  feaOffice: string;
  email: string;
  role: 'employee' | 'admin';
}

export interface SystemConfig {
  settingId: string;
  baseSheetTab: string;
  prior1SheetTab: string;
  prior2SheetTab: string;
  announcement: string;
  updatedByUid: string;
  updatedByName: string;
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
      return new AuthActionError('ยกเลิกการเข้าสู่ระบบด้วยบัญชี Google (ปิดหน้าต่างเข้าสู่ระบบ)', code);
    case 'auth/cancelled-popup-request':
      return new AuthActionError('มีการเปิดหน้าต่างเข้าสู่ระบบซ้อนกัน กรุณาลองกดอีกครั้ง', code);
    case 'auth/popup-blocked':
      return new AuthActionError('เบราว์เซอร์บล็อกหน้าต่าง Pop-up กรุณาอนุญาต Pop-up หรือเข้าสู่ระบบด้วยรหัสพนักงาน/รหัสผ่าน', code);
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
    const roleVal = data.role === 'admin' ? 'admin' : 'employee';
    return {
      uid: String(data.uid || uid),
      employeeId: String(data.employeeId || ''),
      fullName: String(data.fullName || ''),
      feaOffice: String(data.feaOffice || ''),
      email: String(data.email || ''),
      role: roleVal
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
  const fullName = normalizeThaiName(input.fullName);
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

  const designatedAdmin = getDesignatedAdminByEmployeeId(employeeId);
  if (designatedAdmin && fullName !== designatedAdmin.fullName) {
    throw new AuthActionError(
      `รหัสพนักงาน ${employeeId} เป็นบัญชีผู้ดูแลระบบ กรุณากรอกชื่อ-นามสกุลให้ตรงกับ "${designatedAdmin.fullName}"`,
      'auth/admin-name-mismatch'
    );
  }
  const assignedRole: 'employee' | 'admin' = designatedAdmin ? 'admin' : 'employee';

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
      role: assignedRole,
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
      role: assignedRole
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

export const checkIsAdminUser = async (
  user: User | null,
  knownProfile?: EmployeeProfile | null
): Promise<boolean> => {
  if (!user) return false;
  if (user.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL && user.emailVerified) {
    return true;
  }
  const profile = knownProfile !== undefined ? knownProfile : await fetchUserProfile(user.uid);
  if (profile && (profile.role === 'admin' || isDesignatedAdminIdentity(profile.employeeId, profile.fullName))) {
    return true;
  }
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
};

export const adminLoginWithIdentifierOrEmail = async (input: {
  identifier: string;
  password: string;
}): Promise<{ user: User; profile: EmployeeProfile | null }> => {
  const result = await loginWithEmployeeOrEmail({
    identifier: input.identifier,
    password: input.password
  });

  const isAdmin = await checkIsAdminUser(result.user, result.profile);
  if (!isAdmin) {
    await signOut(auth);
    throw new AuthActionError(
      'บัญชีนี้ไม่มีสิทธิ์ผู้ดูแลระบบ (Admin) — สิทธิ์ Admin กำหนดเฉพาะรหัสพนักงาน 499965, 500412, 505759 หรืออีเมลผู้ดูแลระบบ',
      'auth/not-admin'
    );
  }

  return result;
};

const adminGoogleProvider = new GoogleAuthProvider();
adminGoogleProvider.setCustomParameters({
  prompt: 'select_account'
});

export const adminGoogleSignIn = async (): Promise<{ user: User; profile: EmployeeProfile | null; accessToken: string | null }> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, adminGoogleProvider);
    const profile = await fetchUserProfile(result.user.uid);
    const isAdmin = await checkIsAdminUser(result.user, profile);
    if (!isAdmin) {
      await logout();
      throw new AuthActionError('บัญชี Google นี้ไม่มีสิทธิ์ผู้ดูแลระบบ (Admin)', 'auth/not-admin');
    }
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const token = credential?.accessToken || null;
    if (token) {
      cachedAccessToken = token;
      sessionStorage.setItem('g_sheets_access_token', token);
    }
    return { user: result.user, profile, accessToken: token };
  } catch (error: any) {
    if (error instanceof AuthActionError) {
      throw error;
    }
    const code = error?.code || '';
    if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
      console.warn('Admin Google sign-in warning:', code || error?.message);
    }
    throw mapFirebaseAuthError(error, 'เข้าสู่ระบบ Admin ด้วย Google ไม่สำเร็จ');
  } finally {
    isSigningIn = false;
  }
};

export const fetchAllEmployeeProfiles = async (): Promise<EmployeeProfile[]> => {
  const path = 'users';
  try {
    const q = query(collection(db, 'users'), limit(50));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => {
      const data = d.data();
      const roleVal = data.role === 'admin' || isDesignatedAdminIdentity(String(data.employeeId || ''), String(data.fullName || ''))
        ? 'admin'
        : 'employee';
      return {
        uid: String(data.uid || d.id),
        employeeId: String(data.employeeId || ''),
        fullName: String(data.fullName || ''),
        feaOffice: String(data.feaOffice || ''),
        email: String(data.email || ''),
        role: roleVal
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
};

export const adminUpdateEmployeeProfile = async (
  uid: string,
  updates: { fullName: string; feaOffice: string; role: 'employee' | 'admin' }
): Promise<void> => {
  const cleanName = normalizeThaiName(updates.fullName);
  const cleanOffice = updates.feaOffice.trim();
  if (!cleanName || cleanName.length > 120) {
    throw new AuthActionError('ชื่อ-นามสกุลต้องมีความยาว 1–120 ตัวอักษร', 'auth/invalid-name');
  }
  if (!cleanOffice || cleanOffice.length > 80) {
    throw new AuthActionError('กรุณาเลือกสังกัด กฟฟ.', 'auth/invalid-office');
  }
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      fullName: cleanName,
      feaOffice: cleanOffice,
      role: updates.role,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
};

export const fetchSystemConfig = async (): Promise<SystemConfig | null> => {
  const path = 'systemConfig/settings';
  try {
    const snap = await getDoc(doc(db, 'systemConfig', 'settings'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      settingId: String(data.settingId || 'settings'),
      baseSheetTab: String(data.baseSheetTab || 'ข้อมูลปีปัจจุบัน'),
      prior1SheetTab: String(data.prior1SheetTab || 'ข้อมูล 1 ปีก่อน'),
      prior2SheetTab: String(data.prior2SheetTab || 'ข้อมูล 2 ปีก่อน'),
      announcement: String(data.announcement || ''),
      updatedByUid: String(data.updatedByUid || ''),
      updatedByName: String(data.updatedByName || '')
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
};

export const saveSystemConfig = async (input: {
  baseSheetTab: string;
  prior1SheetTab: string;
  prior2SheetTab: string;
  announcement: string;
  updatedByUid: string;
  updatedByName: string;
}): Promise<SystemConfig> => {
  const baseSheetTab = input.baseSheetTab.trim().slice(0, 120);
  const prior1SheetTab = input.prior1SheetTab.trim().slice(0, 120);
  const prior2SheetTab = input.prior2SheetTab.trim().slice(0, 120);
  const announcement = input.announcement.trim().slice(0, 400);
  const updatedByUid = input.updatedByUid.trim();
  const updatedByName = (input.updatedByName.trim() || 'Admin').slice(0, 120);

  if (!baseSheetTab) {
    throw new AuthActionError('กรุณาระบุชื่อชีทหลัก (ปีปัจจุบัน)', 'config/invalid-base-tab');
  }

  const ref = doc(db, 'systemConfig', 'settings');
  const path = 'systemConfig/settings';
  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        settingId: 'settings',
        baseSheetTab,
        prior1SheetTab,
        prior2SheetTab,
        announcement,
        updatedByUid,
        updatedByName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      await updateDoc(ref, {
        baseSheetTab,
        prior1SheetTab,
        prior2SheetTab,
        announcement,
        updatedByUid,
        updatedByName,
        updatedAt: serverTimestamp()
      });
    }
    return {
      settingId: 'settings',
      baseSheetTab,
      prior1SheetTab,
      prior2SheetTab,
      announcement,
      updatedByUid,
      updatedByName
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
};

export interface PlanStatusRecord {
  planId: string;
  planType: 'rightsizing' | 'matching';
  trCode: string;
  targetTrCode: string;
  status: PlanWorkStatus;
  approvedByUid: string;
  approvedByName: string;
  updatedByUid: string;
  updatedByName: string;
}

const sanitizePlanIdPart = (val: string): string =>
  val.trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'unknown';

export const buildRightsizingPlanId = (trCode: string): string =>
  `rt_${sanitizePlanIdPart(trCode)}`.slice(0, 120);

export const buildMatchingPlanId = (sourceTrCode: string, targetTrCode: string): string =>
  `tm_${sanitizePlanIdPart(sourceTrCode)}__${sanitizePlanIdPart(targetTrCode)}`.slice(0, 120);

export const fetchAllPlanStatuses = async (): Promise<Record<string, PlanStatusRecord>> => {
  const path = 'planStatuses';
  try {
    const [rtSnap, tmSnap] = await Promise.all([
      getDocs(query(collection(db, 'planStatuses'), where('planType', '==', 'rightsizing'), limit(500))),
      getDocs(query(collection(db, 'planStatuses'), where('planType', '==', 'matching'), limit(500)))
    ]);
    const result: Record<string, PlanStatusRecord> = {};
    [...rtSnap.docs, ...tmSnap.docs].forEach((d) => {
      const data = d.data();
      const rawStatus = data.status;
      const validStatus: PlanWorkStatus =
        rawStatus === 'Pending' || rawStatus === 'Action Planned' || rawStatus === 'In Progress' || rawStatus === 'Completed'
          ? rawStatus
          : 'Action Planned';
      const rec: PlanStatusRecord = {
        planId: String(data.planId || d.id),
        planType: data.planType === 'matching' ? 'matching' : 'rightsizing',
        trCode: String(data.trCode || ''),
        targetTrCode: String(data.targetTrCode || ''),
        status: validStatus,
        approvedByUid: String(data.approvedByUid || ''),
        approvedByName: String(data.approvedByName || ''),
        updatedByUid: String(data.updatedByUid || ''),
        updatedByName: String(data.updatedByName || '')
      };
      result[rec.planId] = rec;
    });
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
};

export const approvePlanInFirestore = async (input: {
  planId: string;
  planType: 'rightsizing' | 'matching';
  trCode: string;
  targetTrCode?: string;
  actorUid: string;
  actorName: string;
}): Promise<PlanStatusRecord> => {
  const planId = input.planId.trim().slice(0, 120);
  const trCode = input.trCode.trim().slice(0, 64);
  const targetTrCode = (input.targetTrCode || '').trim().slice(0, 64);
  const actorUid = input.actorUid.trim();
  const actorName = (input.actorName.trim() || 'Admin').slice(0, 120);
  const ref = doc(db, 'planStatuses', planId);
  const path = `planStatuses/${planId}`;
  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        planId,
        planType: input.planType,
        trCode,
        targetTrCode,
        status: 'Action Planned',
        approvedByUid: actorUid,
        approvedByName: actorName,
        updatedByUid: actorUid,
        updatedByName: actorName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      return {
        planId,
        planType: input.planType,
        trCode,
        targetTrCode,
        status: 'Action Planned',
        approvedByUid: actorUid,
        approvedByName: actorName,
        updatedByUid: actorUid,
        updatedByName: actorName
      };
    }
    const existingData = existingSnap.data();
    return {
      planId,
      planType: existingData.planType === 'matching' ? 'matching' : 'rightsizing',
      trCode: String(existingData.trCode || trCode),
      targetTrCode: String(existingData.targetTrCode || targetTrCode),
      status: existingData.status === 'In Progress' || existingData.status === 'Completed' ? existingData.status : 'Action Planned',
      approvedByUid: String(existingData.approvedByUid || actorUid),
      approvedByName: String(existingData.approvedByName || actorName),
      updatedByUid: String(existingData.updatedByUid || actorUid),
      updatedByName: String(existingData.updatedByName || actorName)
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
};

export const updatePlanStatusInFirestore = async (input: {
  planId: string;
  status: PlanWorkStatus;
  actorUid: string;
  actorName: string;
}): Promise<void> => {
  const planId = input.planId.trim().slice(0, 120);
  const actorUid = input.actorUid.trim();
  const actorName = (input.actorName.trim() || 'Staff').slice(0, 120);
  const path = `planStatuses/${planId}`;
  try {
    await updateDoc(doc(db, 'planStatuses', planId), {
      status: input.status,
      updatedByUid: actorUid,
      updatedByName: actorName,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
};

export const googleSignIn = async (): Promise<{ user: User; accessToken: string } | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new AuthActionError('ไม่พบ Access Token จากการเข้าสู่ระบบ Google', 'auth/missing-access-token');
    }

    cachedAccessToken = credential.accessToken;
    sessionStorage.setItem('g_sheets_access_token', cachedAccessToken);
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error: any) {
    if (error instanceof AuthActionError) {
      throw error;
    }
    const code = error?.code || '';
    if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
      console.warn('Google sign-in warning:', code || error?.message);
    }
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
