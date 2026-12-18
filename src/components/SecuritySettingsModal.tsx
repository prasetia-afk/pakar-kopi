import React, { useEffect, useState } from 'react';
import { CheckCircle2, Fingerprint, KeyRound, Lock, ShieldCheck, Unlock, X } from 'lucide-react';
import {
  derivePinHash,
  generateSaltHex,
  isValidPin,
  verifyPinAgainstConfig,
  type AppLockConfig,
} from '../domain/appLockEngine';
import { enrollPlatformBiometric, isPlatformBiometricSupported } from '../lib/biometricAuth';

interface SecuritySettingsModalProps {
  uid: string;
  userEmail: string;
  displayName: string;
  config: AppLockConfig | null;
  onSaveConfig: (next: AppLockConfig | null) => void;
  onLockNow: () => void;
  onClose: () => void;
}

export const SecuritySettingsModal: React.FC<SecuritySettingsModalProps> = ({
  uid,
  userEmail,
  displayName,
  config,
  onSaveConfig,
  onLockNow,
  onClose,
}) => {
  const isEnabled = Boolean(config?.enabled);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [lockOnBackground, setLockOnBackground] = useState(Boolean(config?.lockOnBackground));
  const [biometricSupported, setBiometricSupported] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    setLockOnBackground(Boolean(config?.lockOnBackground));
  }, [config?.enabled, config?.lockOnBackground]);

  useEffect(() => {
    void isPlatformBiometricSupported().then(setBiometricSupported);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const sanitizePinInput = (val: string) => val.replace(/\D/g, '').slice(0, 4);

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (isEnabled && config) {
      const ok = await verifyPinAgainstConfig(currentPin, config);
      if (!ok) {
        setError('PIN saat ini salah.');
        return;
      }
    }

    if (!isValidPin(newPin)) {
      setError('PIN baru harus terdiri dari 4 angka (0–9).');
      return;
    }
    if (newPin !== confirmPin) {
      setError('Konfirmasi PIN tidak cocok dengan PIN baru.');
      return;
    }

    setBusy(true);
    try {
      const salt = generateSaltHex();
      const pinHash = await derivePinHash(newPin, salt);
      const next: AppLockConfig = {
        enabled: true,
        pinHash,
        pinSalt: salt,
        biometricEnabled: Boolean(config?.biometricEnabled && config?.biometricCredentialId),
        ...(config?.biometricCredentialId ? { biometricCredentialId: config.biometricCredentialId } : {}),
        lockOnBackground,
        failedAttempts: 0,
        lockedUntilMs: 0,
        updatedAtIso: new Date().toISOString(),
      };
      onSaveConfig(next);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setSuccess(isEnabled ? 'PIN 4 digit berhasil diperbarui.' : 'Kunci keamanan PIN 4 digit berhasil diaktifkan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan PIN.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBiometric = async () => {
    setError(null);
    setSuccess(null);
    if (!config?.enabled) {
      setError('Aktifkan PIN 4 digit terlebih dahulu sebagai kunci utama & cadangan lapangan sebelum mendaftarkan Face ID / Sidik Jari.');
      return;
    }

    if (config.biometricEnabled) {
      onSaveConfig({
        ...config,
        biometricEnabled: false,
        biometricCredentialId: undefined,
        updatedAtIso: new Date().toISOString(),
      });
      setSuccess('Kunci Face ID / Sidik Jari dinonaktifkan. PIN 4 digit tetap aktif.');
      return;
    }

    setBusy(true);
    try {
      const { credentialId } = await enrollPlatformBiometric({ uid, userEmail, displayName });
      onSaveConfig({
        ...config,
        biometricEnabled: true,
        biometricCredentialId: credentialId,
        updatedAtIso: new Date().toISOString(),
      });
      setSuccess('Face ID / Sidik Jari berhasil didaftarkan untuk membuka aplikasi!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendaftarkan sensor biometrik.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBackgroundLock = () => {
    const nextVal = !lockOnBackground;
    setLockOnBackground(nextVal);
    if (config?.enabled) {
      onSaveConfig({
        ...config,
        lockOnBackground: nextVal,
        updatedAtIso: new Date().toISOString(),
      });
      setSuccess(nextVal ? 'Kunci otomatis saat pindah aplikasi diaktifkan.' : 'Kunci otomatis saat pindah aplikasi dimatikan.');
    }
  };

  const handleDisableLock = async () => {
    setError(null);
    setSuccess(null);
    if (!config) return;
    if (!isValidPin(currentPin)) {
      setError('Masukkan PIN 4 digit saat ini pada kolom "PIN Saat Ini" untuk menonaktifkan kunci.');
      return;
    }
    const ok = await verifyPinAgainstConfig(currentPin, config);
    if (!ok) {
      setError('PIN saat ini salah. Gagal menonaktifkan kunci.');
      return;
    }
    onSaveConfig(null);
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setSuccess('Kunci keamanan aplikasi telah dinonaktifkan.');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="security-modal-title"
      className="fixed inset-0 z-50 bg-black/55 p-3 sm:p-4 flex items-start sm:items-center justify-center overflow-y-auto"
    >
      <div className="w-full max-w-md my-auto max-h-[92dvh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xl text-[#0F172A] dark:text-[#F1F5F9]">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
            <h2 id="security-modal-title" className="text-base font-bold">
              Keamanan &amp; Privasi Aplikasi
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan keamanan"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
          {/* Status Summary */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 flex items-center justify-between gap-3">
            <div>
              <p className="font-bold text-slate-900 dark:text-white">
                Status Kunci Perangkat: {isEnabled ? 'Aktif' : 'Nonaktif'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isEnabled
                  ? config?.biometricEnabled
                    ? 'Menggunakan Face ID / Sidik Jari + PIN 4 Digit cadangan.'
                    : 'Menggunakan Kunci PIN 4 Digit.'
                  : 'Aktifkan PIN 4 digit atau Face ID / Sidik Jari agar data kebun & kas tetap privat.'}
              </p>
            </div>
            {isEnabled && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLockNow();
                }}
                className="min-h-[34px] px-3 py-1 rounded-lg bg-[#1B4332] text-white font-semibold flex items-center gap-1 shrink-0"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                Kunci
              </button>
            )}
          </div>

          {error && (
            <div role="alert" className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-red-700 dark:text-red-300 font-medium">
              {error}
            </div>
          )}

          {success && (
            <div role="status" className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-emerald-800 dark:text-emerald-200 font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{success}</span>
            </div>
          )}

          {/* PIN 4 Digit Form */}
          <form onSubmit={(e) => void handleSavePin(e)} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
              <h3 className="font-bold text-slate-900 dark:text-white">
                {isEnabled ? 'Ubah atau Kelola PIN 4 Digit' : 'Atur PIN 4 Digit'}
              </h3>
            </div>

            {isEnabled && (
              <div>
                <label htmlFor="sec-current-pin" className="block font-semibold mb-1">
                  PIN Saat Ini (4 Angka)
                </label>
                <input
                  id="sec-current-pin"
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  value={currentPin}
                  onChange={(e) => setCurrentPin(sanitizePinInput(e.target.value))}
                  placeholder="••••"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm tracking-widest"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="sec-new-pin" className="block font-semibold mb-1">
                  {isEnabled ? 'PIN Baru (4 Angka)' : 'PIN 4 Digit'}
                </label>
                <input
                  id="sec-new-pin"
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  required
                  value={newPin}
                  onChange={(e) => setNewPin(sanitizePinInput(e.target.value))}
                  placeholder="••••"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm tracking-widest"
                />
              </div>
              <div>
                <label htmlFor="sec-confirm-pin" className="block font-semibold mb-1">
                  Konfirmasi PIN
                </label>
                <input
                  id="sec-confirm-pin"
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  required
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(sanitizePinInput(e.target.value))}
                  placeholder="••••"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm tracking-widest"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[40px] px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#143326] text-white font-bold disabled:opacity-60"
              >
                {busy ? 'Menyimpan...' : isEnabled ? 'Simpan PIN Baru' : 'Aktifkan PIN 4 Digit'}
              </button>
              {isEnabled && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDisableLock()}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-red-200 text-red-600 font-semibold hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-1"
                >
                  <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                  Matikan Kunci
                </button>
              )}
            </div>
          </form>

          {/* Face ID / Sidik Jari (Biometrik) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-0.5">
                <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Fingerprint className="w-4 h-4 text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
                  Face ID / Sidik Jari (Biometrik)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {biometricSupported === false
                    ? 'Sensor biometrik platform tidak terdeteksi di browser/perangkat ini; PIN 4 digit tetap melindungi aplikasi.'
                    : 'Gunakan pemindai wajah atau sidik jari perangkat untuk membuka kunci lebih cepat. PIN 4 digit tetap menjadi cadangan.'}
                </p>
              </div>
              <button
                type="button"
                disabled={busy || biometricSupported === false}
                onClick={() => void handleToggleBiometric()}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg font-bold shrink-0 disabled:opacity-50 ${
                  config?.biometricEnabled
                    ? 'border border-amber-300 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                    : 'bg-[#1B4332] text-white hover:bg-[#143326]'
                }`}
              >
                {config?.biometricEnabled ? 'Nonaktifkan' : 'Aktifkan Biometrik'}
              </button>
            </div>
          </div>

          {/* Background Auto-Lock */}
          <label className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <p className="font-bold text-slate-900 dark:text-white">Kunci Otomatis Saat Pindah Aplikasi</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Minta PIN / Biometrik ulang ketika Anda kembali membuka tab atau keluar dari layar kunci ponsel.
              </p>
            </div>
            <input
              type="checkbox"
              checked={lockOnBackground}
              onChange={handleToggleBackgroundLock}
              className="w-4 h-4 accent-[#1B4332] shrink-0"
            />
          </label>
        </div>
      </div>
    </div>
  );
};
