import React, { useCallback, useEffect, useState } from 'react';
import { Delete, Fingerprint, Lock, LogOut, ShieldCheck } from 'lucide-react';
import {
  PIN_MAX_ATTEMPTS,
  clearFailedPinAttempts,
  getLockoutRemainingMs,
  recordFailedPinAttempt,
  verifyPinAgainstConfig,
  type AppLockConfig,
} from '../domain/appLockEngine';
import { verifyPlatformBiometric } from '../lib/biometricAuth';

interface AppLockScreenProps {
  config: AppLockConfig;
  userDisplayName: string;
  userEmail: string;
  onUpdateConfig: (next: AppLockConfig) => void;
  onUnlock: () => void;
  onForgotPinSignOut: () => Promise<void>;
}

export const AppLockScreen: React.FC<AppLockScreenProps> = ({
  config,
  userDisplayName,
  userEmail,
  onUpdateConfig,
  onUnlock,
  onForgotPinSignOut,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const lockoutMs = getLockoutRemainingMs(config, nowMs);
  const lockoutSec = Math.ceil(lockoutMs / 1000);
  const isLockedOut = lockoutMs > 0;

  useEffect(() => {
    if (!isLockedOut) return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(interval);
  }, [isLockedOut]);

  const submitPin = useCallback(
    async (candidate: string) => {
      const currentNow = Date.now();
      if (getLockoutRemainingMs(config, currentNow) > 0) {
        setPin('');
        return;
      }
      const ok = await verifyPinAgainstConfig(candidate, config);
      if (ok) {
        onUpdateConfig(clearFailedPinAttempts(config, currentNow));
        setPin('');
        setError(null);
        onUnlock();
        return;
      }
      const nextCfg = recordFailedPinAttempt(config, currentNow);
      onUpdateConfig(nextCfg);
      setNowMs(currentNow);
      setPin('');
      if (getLockoutRemainingMs(nextCfg, currentNow) > 0) {
        setError('Terlalu banyak percobaan salah. Silakan tunggu 30 detik.');
      } else {
        const remainingTries = Math.max(1, PIN_MAX_ATTEMPTS - nextCfg.failedAttempts);
        setError(`PIN 4 digit salah. Sisa ${remainingTries} percobaan sebelum jeda keamanan.`);
      }
    },
    [config, onUnlock, onUpdateConfig]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (isLockedOut || biometricBusy) return;
      setError(null);
      setPin((prev) => {
        if (prev.length >= 4) return prev;
        const next = `${prev}${digit}`;
        if (next.length === 4) {
          void submitPin(next);
        }
        return next;
      });
    },
    [biometricBusy, isLockedOut, submitPin]
  );

  const handleBackspace = useCallback(() => {
    if (isLockedOut || biometricBusy) return;
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }, [biometricBusy, isLockedOut]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (confirmResetOpen) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmResetOpen, handleBackspace, handleDigit]);

  const handleBiometricUnlock = async () => {
    if (!config.biometricEnabled || !config.biometricCredentialId || isLockedOut) return;
    setBiometricBusy(true);
    setError(null);
    try {
      const ok = await verifyPlatformBiometric(config.biometricCredentialId);
      if (ok) {
        onUpdateConfig(clearFailedPinAttempts(config));
        onUnlock();
      } else {
        setError('Verifikasi biometrik belum berhasil. Masukkan PIN 4 digit Anda.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verifikasi biometrik gagal.');
    } finally {
      setBiometricBusy(false);
    }
  };

  const keypadDigits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="min-h-screen bg-[#FAFAF7] dark:bg-[#0B1117] text-[#0F172A] dark:text-[#F1F5F9] flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5">
        <div className="text-center space-y-2">
          <div className="w-16 h-16 mx-auto flex items-center justify-center overflow-hidden bg-transparent rounded-2xl dark:bg-[#F4EDE3] dark:border dark:border-slate-700">
            <img
              src="/assets/logo-kopi-light.png"
              alt="Buku Pakar Kopi"
              className="w-full h-full object-contain dark:hidden"
            />
            <img
              src="/assets/aistudio/Gemini_Generated_Image_51f58b50a311c037_8bd1541f.jpeg"
              alt="Buku Pakar Kopi"
              className="hidden dark:block w-full h-full object-cover"
            />
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-[#1B4332] dark:text-emerald-300 text-[11px] font-bold">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            Keamanan Aplikasi Aktif
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">Masukkan Kode PIN 4 Digit</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {userDisplayName} · {userEmail}
            </p>
          </div>
        </div>

        {/* 4-dot PIN indicator */}
        <div className="flex items-center justify-center gap-3.5 py-1" aria-label={`PIN terisi ${pin.length} dari 4 digit`}>
          {[0, 1, 2, 3].map((idx) => (
            <span
              key={idx}
              className={`w-4 h-4 rounded-full border-2 transition-all ${
                idx < pin.length
                  ? 'bg-[#1B4332] border-[#1B4332] dark:bg-emerald-400 dark:border-emerald-400 scale-110'
                  : 'border-slate-300 dark:border-slate-600 bg-transparent'
              }`}
            />
          ))}
        </div>

        {(error || isLockedOut) && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-center text-xs font-medium text-red-700 dark:text-red-300"
          >
            {isLockedOut ? `Terlalu banyak percobaan salah. Coba lagi dalam ${lockoutSec} detik.` : error}
          </div>
        )}

        {config.biometricEnabled && config.biometricCredentialId && (
          <button
            type="button"
            disabled={biometricBusy || isLockedOut}
            onClick={() => void handleBiometricUnlock()}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#143326] text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
          >
            <Fingerprint className="w-4 h-4" aria-hidden="true" />
            <span>{biometricBusy ? 'Memverifikasi Biometrik...' : 'Buka dengan Face ID / Sidik Jari'}</span>
          </button>
        )}

        {/* Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2.5">
          {keypadDigits.map((d) => (
            <button
              key={d}
              type="button"
              disabled={isLockedOut || biometricBusy}
              onClick={() => handleDigit(d)}
              className="min-h-[52px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-lg font-bold font-mono text-slate-900 dark:text-white active:scale-95 transition disabled:opacity-50"
            >
              {d}
            </button>
          ))}
          <div className="flex items-center justify-center">
            {config.biometricEnabled && config.biometricCredentialId ? (
              <button
                type="button"
                disabled={isLockedOut || biometricBusy}
                onClick={() => void handleBiometricUnlock()}
                aria-label="Verifikasi Face ID atau Sidik Jari"
                className="w-full min-h-[52px] rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-[#1B4332] dark:text-emerald-300 flex items-center justify-center hover:bg-emerald-100 dark:hover:bg-emerald-950/50 transition disabled:opacity-50"
              >
                <Fingerprint className="w-5 h-5" aria-hidden="true" />
              </button>
            ) : (
              <span className="text-slate-300 dark:text-slate-700 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={isLockedOut || biometricBusy}
            onClick={() => handleDigit('0')}
            className="min-h-[52px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-lg font-bold font-mono text-slate-900 dark:text-white active:scale-95 transition disabled:opacity-50"
          >
            0
          </button>
          <button
            type="button"
            disabled={isLockedOut || biometricBusy || pin.length === 0}
            onClick={handleBackspace}
            aria-label="Hapus 1 digit PIN"
            className="min-h-[52px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center active:scale-95 transition disabled:opacity-40"
          >
            <Delete className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-center space-y-2">
          {!confirmResetOpen ? (
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 underline"
            >
              Lupa PIN? Keluar &amp; Reset Kunci Perangkat
            </button>
          ) : (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-2 text-xs text-left">
              <p className="text-amber-900 dark:text-amber-200 font-medium">
                Keluar akun akan menghapus kunci PIN di perangkat ini. Anda harus masuk ulang dengan akun Google Anda.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  className="flex-1 min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => void onForgotPinSignOut()}
                  className="flex-1 min-h-[36px] px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold flex items-center justify-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Keluar &amp; Reset
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
