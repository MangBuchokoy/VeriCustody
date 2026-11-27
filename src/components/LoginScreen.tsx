import { useState, type FormEvent } from 'react';
import {
  ShieldCheck,
  Mail,
  Lock,
  KeyRound,
  ArrowRight,
  AlertCircle,
  QrCode,
  ArrowLeft,
  UserCheck,
} from 'lucide-react';
import { authService } from '../services/authService';
import type {
  AuthUserSession,
  OfficeSettings,
  UserRole,
} from '../types/document';

interface LoginScreenProps {
  officeSettings: OfficeSettings;
  notice?: string;
  onLoginSuccess: (session: AuthUserSession) => void;
  onOpenPublicVerify: () => void;
}

const DEMO_ACCOUNTS = [
  {
    email: 'admin@office.gov.ph',
    label: 'Super Admin (OD)',
    subtitle: 'Full Agency Control',
  },
  {
    email: 'head.fbd@office.gov.ph',
    label: 'Unit Admin (FBD)',
    subtitle: 'Finance & Budget Div.',
  },
  {
    email: 'records@office.gov.ph',
    label: 'Unit Clerk (RCU)',
    subtitle: 'Records & Comm. Unit',
  },
  {
    email: 'clerk.od@office.gov.ph',
    label: 'Unit Clerk (OD)',
    subtitle: 'Office of the Director',
  },
];

export function LoginScreen({
  officeSettings,
  notice,
  onLoginSuccess,
  onOpenPublicVerify,
}: LoginScreenProps) {
  const [step, setStep] = useState<'credentials' | 'otp'>('credentials');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [simulatedOtp, setSimulatedOtp] = useState('');
  const [recognizedRole, setRecognizedRole] = useState<UserRole>('STAFF');
  const [error, setError] = useState('');

  function handleCredentialsSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const challenge = authService.initiateLogin(email, password);
      setEmail(challenge.email);
      setRecognizedRole(challenge.role);
      setSimulatedOtp(challenge.simulatedOtp);
      setOtpInput('');
      setStep('otp');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to verify credentials. Please try again.'
      );
    }
  }

  function handleOtpSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const session = authService.verifyOtpAndCompleteLogin(email, otpInput);
      onLoginSuccess(session);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'OTP verification failed.'
      );
    }
  }

  function handleDemoEmailLogin(demoEmail: string) {
    setError('');
    try {
      const session = authService.demoLoginByEmail(demoEmail);
      onLoginSuccess(session);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Demo login unavailable.'
      );
    }
  }

  return (
    <div className="min-h-[calc(100vh-52px)] flex items-center justify-center px-4 py-10 bg-[#F8FAFC]">
      <div className="w-full max-w-md space-y-5">
        {/* Institutional Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-slate-900 text-white shadow-sm">
            <ShieldCheck className="w-6 h-6 text-emerald-400" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            VeriCustody Staff Sign In
          </h1>
          <p className="text-xs text-slate-600">
            {officeSettings.officeName}
            {officeSettings.unitTitle.trim() ? ` · ${officeSettings.unitTitle.trim()}` : ''}
          </p>
        </div>

        {/* Main Auth Card */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 space-y-5">
          {notice && !error && (
            <div
              role="status"
              className="px-3.5 py-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg"
            >
              {notice}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 px-3.5 py-3 text-xs text-rose-900 bg-rose-50 border border-rose-200 rounded-lg"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="leading-relaxed font-medium">{error}</span>
            </div>
          )}

          {step === 'credentials' ? (
            <form onSubmit={handleCredentialsSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Official Email Address
                </label>
                <div className="relative">
                  <Mail
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@office.gov.ph"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Account Password
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter office password"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Continue to 6-Digit OTP</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleOtpSubmit} className="space-y-4">
              <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-emerald-900">
                    Simulated GovMail OTP Dispatched
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-900">
                    {recognizedRole}
                  </span>
                </div>
                <p className="text-xs text-emerald-800">
                  To <span className="font-mono font-semibold">{email}</span>: use verification code{' '}
                  <strong
                    data-testid="simulated-otp-code"
                    className="font-mono text-sm tracking-widest bg-white px-1.5 py-0.5 rounded border border-emerald-300 text-slate-900 tabular-nums"
                  >
                    {simulatedOtp}
                  </strong>
                </p>
              </div>

              <div>
                <label
                  htmlFor="login-otp"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  6-Digit One-Time Password (OTP)
                </label>
                <div className="relative">
                  <KeyRound
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="login-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="Enter 6-digit OTP"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm font-mono tracking-widest border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 tabular-nums"
                    required
                  />
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setStep('credentials');
                    setError('');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Back</span>
                </button>
                <button
                  type="submit"
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Verify OTP & Enter Portal</span>
                </button>
              </div>
            </form>
          )}

          {/* One-Click Multi-Unit Demo Login */}
          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              One-Click Multi-Division Demo Login
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => handleDemoEmailLogin(acc.email)}
                  className="flex flex-col items-start px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 hover:border-slate-300 text-left transition-colors cursor-pointer"
                >
                  <span className="text-xs font-bold text-slate-900">
                    {acc.label}
                  </span>
                  <span className="text-[11px] font-mono text-slate-600 truncate w-full mt-0.5">
                    {acc.email}
                  </span>
                  <span className="text-[10px] text-slate-500 truncate w-full">
                    {acc.subtitle}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Public Route Notice */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-2 text-xs text-slate-500">
          <span>
            External QR verifications require zero sign-in.
          </span>
          <button
            type="button"
            onClick={onOpenPublicVerify}
            className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 hover:text-emerald-950 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open Public QR Verification</span>
          </button>
        </div>
      </div>
    </div>
  );
}
