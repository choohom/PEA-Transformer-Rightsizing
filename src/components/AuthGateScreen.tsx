import React, { useState } from 'react';
import {
  Zap,
  Lock,
  BadgeCheck,
  Mail,
  Building2,
  User as UserIcon,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  ExternalLink,
  LogIn,
  ShieldCheck
} from 'lucide-react';
import { USER_AFFILIATION_OFFICES } from '../data/mockTransformers';
import {
  loginWithEmployeeOrEmail,
  registerEmployeeAccount,
  sendEmployeePasswordReset,
  adminLoginWithIdentifierOrEmail,
  getDesignatedAdminByEmployeeId,
  DESIGNATED_ADMINS,
  EmployeeProfile
} from '../services/firebaseAuth';
import firebaseConfig from '../../firebase-applet-config.json';

type AuthViewMode = 'login' | 'register' | 'forgot' | 'admin';

interface AuthGateScreenProps {
  onLoginSuccess: (profile: EmployeeProfile | null) => void;
  onAdminLoginSuccess: (profile: EmployeeProfile | null) => void;
  onGoogleLogin: () => Promise<void>;
  onAdminGoogleLogin: () => Promise<void>;
  isGoogleLoggingIn: boolean;
  externalError?: string;
  onClearExternalError?: () => void;
}

export const AuthGateScreen: React.FC<AuthGateScreenProps> = ({
  onLoginSuccess,
  onAdminLoginSuccess,
  onGoogleLogin,
  onAdminGoogleLogin,
  isGoogleLoggingIn,
  externalError = '',
  onClearExternalError
}) => {
  const [mode, setMode] = useState<AuthViewMode>('login');

  // Login form state
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Admin login form state
  const [adminIdentifier, setAdminIdentifier] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);

  // Register form state
  const [regEmployeeId, setRegEmployeeId] = useState('');
  const [regFullName, setRegFullName] = useState('');
  const [regOffice, setRegOffice] = useState(USER_AFFILIATION_OFFICES[0]);
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Forgot password form state
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetSentEmail, setResetSentEmail] = useState('');

  // Shared UI status
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showProviderSetupHint, setShowProviderSetupHint] = useState(false);

  const activeError = errorMsg || externalError;
  const matchedAdminOnReg = getDesignatedAdminByEmployeeId(regEmployeeId);

  const switchMode = (nextMode: AuthViewMode) => {
    setMode(nextMode);
    setErrorMsg('');
    if (onClearExternalError) onClearExternalError();
    setShowProviderSetupHint(false);
    if (nextMode !== 'forgot') {
      setResetSentEmail('');
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setShowProviderSetupHint(false);
    setSubmitting(true);
    try {
      const result = await loginWithEmployeeOrEmail({
        identifier: loginIdentifier,
        password: loginPassword
      });
      onLoginSuccess(result.profile);
    } catch (err: any) {
      if (err?.code === 'auth/operation-not-allowed') {
        setShowProviderSetupHint(true);
      }
      setErrorMsg(err?.message || 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setShowProviderSetupHint(false);

    if (regPassword !== regConfirmPassword) {
      setErrorMsg('รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน');
      return;
    }

    setSubmitting(true);
    try {
      const result = await registerEmployeeAccount({
        employeeId: regEmployeeId,
        fullName: regFullName,
        feaOffice: regOffice,
        email: regEmail,
        password: regPassword
      });
      onLoginSuccess(result.profile);
    } catch (err: any) {
      if (err?.code === 'auth/operation-not-allowed') {
        setShowProviderSetupHint(true);
      }
      setErrorMsg(err?.message || 'ลงทะเบียนไม่สำเร็จ กรุณาตรวจสอบข้อมูลอีกครั้ง');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setShowProviderSetupHint(false);
    setResetSentEmail('');
    setSubmitting(true);
    try {
      await sendEmployeePasswordReset(forgotEmail);
      setResetSentEmail(forgotEmail.trim().toLowerCase());
    } catch (err: any) {
      if (err?.code === 'auth/operation-not-allowed') {
        setShowProviderSetupHint(true);
      }
      setErrorMsg(err?.message || 'ไม่สามารถส่งลิงก์รีเซ็ตรหัสผ่านได้');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignInClick = async () => {
    setErrorMsg('');
    if (onClearExternalError) onClearExternalError();
    setShowProviderSetupHint(false);
    try {
      await onGoogleLogin();
    } catch (err: any) {
      setErrorMsg(err?.message || 'เข้าสู่ระบบ Google ไม่สำเร็จ');
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (onClearExternalError) onClearExternalError();
    setShowProviderSetupHint(false);
    setSubmitting(true);
    try {
      const result = await adminLoginWithIdentifierOrEmail({
        identifier: adminIdentifier,
        password: adminPassword
      });
      onAdminLoginSuccess(result.profile);
    } catch (err: any) {
      if (err?.code === 'auth/operation-not-allowed') {
        setShowProviderSetupHint(true);
      }
      setErrorMsg(err?.message || 'เข้าสู่ระบบ Admin ไม่สำเร็จ');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminGoogleSignInClick = async () => {
    setErrorMsg('');
    if (onClearExternalError) onClearExternalError();
    setShowProviderSetupHint(false);
    try {
      await onAdminGoogleLogin();
    } catch (err: any) {
      setErrorMsg(err?.message || 'เข้าสู่ระบบ Admin ด้วย Google ไม่สำเร็จ');
    }
  };

  const handleRegEmployeeIdChange = (value: string) => {
    setRegEmployeeId(value);
    const matched = getDesignatedAdminByEmployeeId(value);
    if (matched) {
      setRegFullName(matched.fullName);
    }
  };

  const firebaseProvidersUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col lg:flex-row">
      {/* Left Brand & System Overview Panel */}
      <div className="lg:w-[46%] xl:w-[48%] bg-slate-900 text-white p-8 sm:p-12 lg:p-14 flex flex-col justify-between relative overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-15 pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, rgba(16,185,129,0.45), transparent 45%), radial-gradient(circle at 80% 80%, rgba(79,70,229,0.35), transparent 50%)'
          }}
        />

        <div className="relative z-10 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-500 flex items-center justify-center shadow-sm shrink-0">
            <Zap className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-lg tracking-tight text-white">PEA Transformer Rightsizing</h1>
            <p className="text-xs text-slate-400">การไฟฟ้าส่วนภูมิภาค · ระบบวิเคราะห์และวางแผนปรับลดขนาดหม้อแปลงจำหน่าย 34 กฟฟ.</p>
          </div>
        </div>

        <div className="relative z-10 my-10 lg:my-0 space-y-6 max-w-lg">
          <h2 className="text-2xl sm:text-3xl font-bold leading-snug text-white [text-wrap:balance]">
            บริหารจัดการโหลดหม้อแปลงระบบจำหน่ายอย่างแม่นยำ ครอบคลุม 34 กฟฟ.
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            เข้าสู่ระบบด้วยรหัสพนักงานเพื่อเข้าถึงแดชบอร์ดวิเคราะห์โหลดย้อนหลัง 3 ปี แผนที่ตำแหน่งหม้อแปลง และระบบจับคู่สับเปลี่ยนหม้อแปลง (TR Matching)
          </p>

          <div className="pt-4 border-t border-slate-800 space-y-3 text-sm text-slate-300">
            <div className="flex items-start gap-3">
              <span className="font-mono text-emerald-400 font-semibold">01.</span>
              <span>คัดกรองหม้อแปลงเข้าเกณฑ์ลดขนาด (100, 160, 250 kVA) อัตโนมัติจากฐานข้อมูลย้อนหลัง 3 ปี</span>
            </div>
            <div className="flex items-start gap-3">
              <span className="font-mono text-emerald-400 font-semibold">02.</span>
              <span>จับคู่ TR Matching ภายใน กฟฟ. เดียวกันและ กฟฟ.13 จุดรวมงาน ลดภาระหม้อแปลงโหลดเกิน</span>
            </div>
            <div className="flex items-start gap-3">
              <span className="font-mono text-emerald-400 font-semibold">03.</span>
              <span>ตรวจสอบพิกัด GPS หม้อแปลงและซิงค์ข้อมูลจาก Google Sheets ได้แบบเรียลไทม์</span>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-400 flex items-center gap-2">
          <span>PEA Distribution Transformer Analytics</span>
          <span aria-hidden="true">·</span>
          <span>34 กฟฟ.</span>
        </div>
      </div>

      {/* Right Authentication Form Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
          {/* Header & Segmented Switch */}
          {mode === 'login' || mode === 'register' ? (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  {mode === 'login' ? 'เข้าสู่ระบบพนักงาน' : 'ลงทะเบียนผู้ใช้งานใหม่'}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {mode === 'login'
                    ? 'กรอกรหัสพนักงานและรหัสผ่านเพื่อเข้าใช้งานระบบ'
                    : 'กรอกข้อมูลพนักงานและสังกัด กฟฟ. เพื่อสร้างบัญชีผู้ใช้งาน'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`py-2 px-3 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  เข้าสู่ระบบ
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`py-2 px-3 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ลงทะเบียน
                </button>
              </div>
            </div>
          ) : mode === 'admin' ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>กลับไปหน้าเข้าสู่ระบบพนักงาน</span>
              </button>
              <div className="flex items-center gap-2.5 pt-1">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5 text-amber-700" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900">เข้าสู่ระบบผู้ดูแลระบบ (Admin)</h2>
                  <p className="text-xs text-slate-500">
                    สำหรับผู้ดูแลระบบในการตรวจสอบสิทธิ์และจัดการระบบ
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>กลับไปหน้าเข้าสู่ระบบ</span>
              </button>
              <h2 className="text-xl font-bold text-slate-900">ลืมรหัสผ่าน</h2>
              <p className="text-xs text-slate-500">
                กรอกอีเมลที่ลงทะเบียนไว้ เพื่อรับลิงก์สำหรับตั้งรหัสผ่านใหม่
              </p>
            </div>
          )}

          {/* Inline Error Alert */}
          {activeError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{activeError}</span>
              </div>
              {showProviderSetupHint && (
                <div className="pt-2 border-t border-rose-200/80 text-[11px] text-rose-700 space-y-1.5">
                  <p className="font-semibold">วิธีเปิดใช้งานรหัสพนักงาน/อีเมลใน Firebase Console:</p>
                  <ol className="list-decimal list-inside space-y-0.5">
                    <li>เปิดหน้า Firebase Console Authentication</li>
                    <li>เลือก Sign-in method แล้วกด Add new provider &gt; Email/Password</li>
                    <li>เปิดสวิตช์ Enable และกด Save จากนั้นกลับมาลองใหม่อีกครั้ง</li>
                  </ol>
                  <a
                    href={firebaseProvidersUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold underline text-rose-900 hover:text-rose-700 pt-0.5"
                  >
                    <span>เปิด Firebase Console (Sign-in method)</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Mode 1: LOGIN */}
          {mode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="login-employee-id" className="block text-xs font-semibold text-slate-700">
                  รหัสพนักงาน
                </label>
                <div className="relative">
                  <BadgeCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-employee-id"
                    type="text"
                    required
                    value={loginIdentifier}
                    onChange={(e) => setLoginIdentifier(e.target.value)}
                    placeholder="กรอกรหัสพนักงาน (เช่น 501234) หรืออีเมล"
                    autoComplete="username"
                    className="w-full h-11 pl-9 pr-3 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700">
                    รหัสผ่าน
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline cursor-pointer"
                  >
                    ลืมรหัสผ่าน?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-password"
                    type={showLoginPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="กรอกรหัสผ่าน"
                    autoComplete="current-password"
                    className="w-full h-11 pl-9 pr-10 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={showLoginPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                  >
                    {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || isGoogleLoggingIn}
                className="w-full h-11 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold rounded-xl shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{submitting ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}</span>
              </button>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-3 text-slate-400">หรือ</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGoogleSignInClick}
                disabled={submitting || isGoogleLoggingIn}
                className="w-full h-10 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <span>{isGoogleLoggingIn ? 'กำลังเชื่อมต่อบัญชี Google...' : 'เข้าสู่ระบบด้วยบัญชี Google'}</span>
              </button>

              <button
                type="button"
                onClick={() => switchMode('admin')}
                disabled={submitting || isGoogleLoggingIn}
                className="w-full h-10 bg-amber-50 hover:bg-amber-100/80 border border-amber-200 text-amber-900 text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                <span>เข้าสู่ระบบสำหรับ Admin</span>
              </button>

              <div className="pt-2 text-center text-xs text-slate-500 flex items-center justify-center gap-3">
                <span>ยังไม่มีบัญชี?</span>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
                >
                  ลงทะเบียน
                </button>
                <span className="text-slate-300" aria-hidden="true">/</span>
                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  className="font-semibold text-indigo-600 hover:text-indigo-800 hover:underline cursor-pointer"
                >
                  ลืมรหัสผ่าน
                </button>
              </div>
            </form>
          )}

          {/* Mode 2: REGISTER */}
          {mode === 'register' && (
            <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
              {matchedAdminOnReg && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    พบรหัสพนักงานสิทธิ์ผู้ดูแลระบบ (Admin): <strong>{matchedAdminOnReg.fullName}</strong>
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="reg-employee-id" className="block text-xs font-semibold text-slate-700">
                    รหัสพนักงาน
                  </label>
                  <div className="relative">
                    <BadgeCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="reg-employee-id"
                      type="text"
                      required
                      value={regEmployeeId}
                      onChange={(e) => handleRegEmployeeIdChange(e.target.value)}
                      placeholder="เช่น 501234"
                      className="w-full h-10 pl-9 pr-3 text-xs border border-slate-200 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="reg-fullname" className="block text-xs font-semibold text-slate-700">
                    ชื่อ - นามสกุล
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="reg-fullname"
                      type="text"
                      required
                      value={regFullName}
                      onChange={(e) => setRegFullName(e.target.value)}
                      placeholder="ระบุชื่อ-นามสกุล"
                      className="w-full h-10 pl-9 pr-3 text-xs border border-slate-200 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="reg-office" className="block text-xs font-semibold text-slate-700">
                  สังกัด กฟฟ.
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    id="reg-office"
                    value={regOffice}
                    onChange={(e) => setRegOffice(e.target.value)}
                    className="w-full h-10 pl-9 pr-3 text-xs border border-slate-200 rounded-xl bg-white text-slate-900 focus:outline-none focus:border-emerald-600"
                  >
                    {USER_AFFILIATION_OFFICES.map((off) => (
                      <option key={off} value={off}>
                        {off}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="reg-email" className="block text-xs font-semibold text-slate-700">
                  อีเมล (สำหรับกู้คืนกรณีลืมรหัสผ่าน)
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="name@pea.co.th"
                    autoComplete="email"
                    className="w-full h-10 pl-9 pr-3 text-xs border border-slate-200 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="reg-password" className="block text-xs font-semibold text-slate-700">
                    รหัสผ่าน (อย่างน้อย 6 ตัว)
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="reg-password"
                      type={showRegPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="••••••"
                      autoComplete="new-password"
                      className="w-full h-10 pl-9 pr-9 text-xs border border-slate-200 rounded-xl bg-white text-slate-900 focus:outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword((prev) => !prev)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label={showRegPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                    >
                      {showRegPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="reg-confirm-password" className="block text-xs font-semibold text-slate-700">
                    ยืนยันรหัสผ่าน
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="reg-confirm-password"
                      type={showRegPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="••••••"
                      autoComplete="new-password"
                      className="w-full h-10 pl-9 pr-3 text-xs border border-slate-200 rounded-xl bg-white text-slate-900 focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                {submitting ? 'กำลังลงทะเบียน...' : 'ลงทะเบียนเข้าใช้งาน'}
              </button>
            </form>
          )}

          {/* Mode 3: FORGOT PASSWORD */}
          {mode === 'forgot' && (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              {resetSentEmail ? (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-2.5">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-bold">ส่งลิงก์รีเซ็ตรหัสผ่านเรียบร้อยแล้ว</p>
                      <p className="leading-relaxed text-emerald-800">
                        ระบบได้ส่งอีเมลตั้งรหัสผ่านใหม่ไปยัง <strong className="font-mono">{resetSentEmail}</strong> แล้ว กรุณาตรวจสอบกล่องจดหมาย (หรือโฟลเดอร์ Spam)
                      </p>
                      <p className="text-[11px] text-emerald-700">
                        หลังจากตั้งรหัสผ่านใหม่แล้ว สามารถกลับไปเข้าสู่ระบบด้วยอีเมลหรือรหัสพนักงานได้ทันที
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="w-full h-10 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    กลับไปหน้าเข้าสู่ระบบ
                  </button>
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <label htmlFor="forgot-email" className="block text-xs font-semibold text-slate-700">
                      อีเมลที่ลงทะเบียนไว้
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="forgot-email"
                        type="email"
                        required
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        placeholder="กรอกอีเมลที่ใช้ลงทะเบียน"
                        autoComplete="email"
                        className="w-full h-11 pl-9 pr-3 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-11 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-sm font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
                  >
                    {submitting ? 'กำลังส่งอีเมล...' : 'ส่งลิงก์รีเซ็ตรหัสผ่าน'}
                  </button>
                </>
              )}
            </form>
          )}

          {/* Mode 4: ADMIN LOGIN */}
          {mode === 'admin' && (
            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="text-[11px] font-bold text-slate-700">รายชื่อผู้ดูแลระบบที่กำหนดสิทธิ์ไว้ (Admin)</div>
                <div className="space-y-1 text-[11px] text-slate-600">
                  {DESIGNATED_ADMINS.map((adm) => (
                    <div key={adm.employeeId} className="flex items-center justify-between gap-2">
                      <span>{adm.fullName}</span>
                      <span className="font-mono font-semibold text-slate-800">{adm.employeeId}</span>
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={handleAdminGoogleSignInClick}
                disabled={submitting || isGoogleLoggingIn}
                className="w-full h-11 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{isGoogleLoggingIn ? 'กำลังตรวจสอบสิทธิ์ Admin...' : 'เข้าสู่ระบบ Admin ด้วยบัญชี Google'}</span>
              </button>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-3 text-slate-400">หรือเข้าสู่ระบบด้วยรหัสพนักงาน Admin</span>
                </div>
              </div>

              <form onSubmit={handleAdminSubmit} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="admin-identifier" className="block text-xs font-semibold text-slate-700">
                    รหัสพนักงาน Admin หรือ อีเมล
                  </label>
                  <div className="relative">
                    <BadgeCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="admin-identifier"
                      type="text"
                      required
                      value={adminIdentifier}
                      onChange={(e) => setAdminIdentifier(e.target.value)}
                      placeholder="เช่น 499965, 500412, 505759 หรืออีเมล"
                      autoComplete="username"
                      className="w-full h-11 pl-9 pr-3 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-600/15"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="admin-password" className="block text-xs font-semibold text-slate-700">
                      รหัสผ่าน
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline cursor-pointer"
                    >
                      ลืมรหัสผ่าน?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="admin-password"
                      type={showAdminPassword ? 'text' : 'password'}
                      required
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="กรอกรหัสผ่าน"
                      autoComplete="current-password"
                      className="w-full h-11 pl-9 pr-10 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-600/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label={showAdminPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                    >
                      {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || isGoogleLoggingIn}
                  className="w-full h-11 bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-sm font-semibold rounded-xl shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{submitting ? 'กำลังตรวจสอบสิทธิ์...' : 'เข้าสู่ระบบ Admin'}</span>
                </button>
              </form>

              <div className="pt-1 text-center text-[11px] text-slate-500">
                <span>หาก Admin ยังไม่เคยตั้งรหัสผ่านในระบบ </span>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
                >
                  ลงทะเบียนด้วยรหัสพนักงาน Admin
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
