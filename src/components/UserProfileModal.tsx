import React, { useEffect, useState } from 'react';
import { Save, UserCircle2, X } from 'lucide-react';
import { validateUserProfileInput } from '../domain/coopAnalyticsEngine';
import type { UserProfile } from '../types/coffee';

interface UserProfileModalProps {
  profile: UserProfile;
  isDemoMode?: boolean;
  onSave: (patch: {
    displayName: string;
    fullName: string;
    villageName: string;
    farmerGroup: string;
  }) => Promise<void>;
  onClose: () => void;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  profile,
  isDemoMode = false,
  onSave,
  onClose,
}) => {
  const [fullName, setFullName] = useState(profile.fullName || profile.displayName || '');
  const [villageName, setVillageName] = useState(profile.villageName || '');
  const [farmerGroup, setFarmerGroup] = useState(profile.farmerGroup || '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [saving, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const check = validateUserProfileInput({ fullName, villageName, farmerGroup });
    if (!check.ok || !check.sanitized) {
      setError(check.error || 'Data profil belum valid.');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        displayName: check.sanitized.fullName,
        fullName: check.sanitized.fullName,
        villageName: check.sanitized.villageName,
        farmerGroup: check.sanitized.farmerGroup,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan profil pengguna.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-profile-modal-title"
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/55 p-3 sm:p-4 overflow-y-auto"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md my-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <UserCircle2 className="w-4 h-4 text-[#1B4332] dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <h3 id="user-profile-modal-title" className="text-base font-bold text-slate-900 dark:text-white truncate">
              Profil Saya
            </h3>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Tutup modal profil"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl border border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-0.5">
            <p className="text-slate-500 dark:text-slate-400">
              Akun: <strong className="text-slate-900 dark:text-white">{isDemoMode ? 'Mode Pratinjau (Data Contoh)' : profile.email}</strong>
            </p>
            <p className="text-slate-500 dark:text-slate-400">
              Peran:{' '}
              <strong className="text-slate-900 dark:text-white">
                {profile.role === 'researcher_admin' ? 'Peneliti / Pengurus Koperasi' : 'Petani Binaan'}
              </strong>{' '}
              · Status:{' '}
              <strong className="text-emerald-700 dark:text-emerald-300">
                {profile.approvalStatus === 'approved'
                  ? 'Aktif'
                  : profile.approvalStatus === 'pending'
                    ? 'Menunggu'
                    : profile.approvalStatus === 'suspended'
                      ? 'Dibekukan'
                      : 'Ditolak'}
              </strong>
            </p>
          </div>

          <div>
            <label htmlFor="profile-full-name" className="block text-xs font-semibold mb-1">
              Nama Lengkap
            </label>
            <input
              id="profile-full-name"
              type="text"
              required
              minLength={1}
              maxLength={120}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Contoh: Hendra Saputra"
              className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div>
            <label htmlFor="profile-village" className="block text-xs font-semibold mb-1">
              Desa / Kampung (Opsional)
            </label>
            <input
              id="profile-village"
              type="text"
              maxLength={120}
              value={villageName}
              onChange={(e) => setVillageName(e.target.value)}
              placeholder="Contoh: Arul Badak, Pegasing"
              className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div>
            <label htmlFor="profile-group" className="block text-xs font-semibold mb-1">
              Kelompok Tani / Poktan (Opsional)
            </label>
            <input
              id="profile-group"
              type="text"
              maxLength={120}
              value={farmerGroup}
              onChange={(e) => setFarmerGroup(e.target.value)}
              placeholder="Contoh: Poktan Maju Bersama"
              className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-slate-50/70 dark:bg-slate-950/40">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-[#1B4332] text-white text-xs font-bold hover:bg-[#143326] disabled:opacity-60 flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            {saving ? 'Menyimpan...' : 'Simpan Profil'}
          </button>
        </div>
      </form>
    </div>
  );
};
