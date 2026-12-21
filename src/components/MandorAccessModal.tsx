import React, { useState } from 'react';
import { Lock, Plus, ShieldCheck, Trash2, Users, X } from 'lucide-react';
import type { CoffeeBlock } from '../types/coffee';

interface MandorAccessModalProps {
  open: boolean;
  onClose: () => void;
  block: CoffeeBlock;
  onUpdateManagerEmails: (emails: string[]) => Promise<void>;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const MandorAccessModal: React.FC<MandorAccessModalProps> = ({
  open,
  onClose,
  block,
  onUpdateManagerEmails,
}) => {
  const [newEmail, setNewEmail] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const emails = block.managerEmails || [];

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const normalized = newEmail.trim().toLowerCase();
    if (!EMAIL_RE.test(normalized)) {
      setError('Masukkan alamat email Google mandor yang valid.');
      return;
    }
    if (emails.includes(normalized)) {
      setError('Email mandor tersebut sudah terdaftar.');
      return;
    }
    if (emails.length >= 10) {
      setError('Maksimal 10 email mandor per blok kebun.');
      return;
    }

    setSaving(true);
    try {
      await onUpdateManagerEmails([...emails, normalized]);
      setNewEmail('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah akses mandor.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (target: string) => {
    setError('');
    setSaving(true);
    try {
      await onUpdateManagerEmails(emails.filter((e) => e !== target));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencabut akses mandor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-2xl border border-[#e7dfcf] bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#efe7d8] bg-[#faf7f2] px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
              <Users className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#2f2118] truncate">
                Akses Mandor / Pengelola
              </h3>
              <p className="text-[11px] text-[#6d5948] truncate">{block.blockName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kelola mandor"
            className="rounded-lg p-1 text-[#6d5948] hover:bg-[#ebe3d3] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950 space-y-1.5">
            <p className="flex items-center gap-1.5 font-bold">
              <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" />
              Batas Akses Terkunci di Server
            </p>
            <p className="leading-relaxed text-[11px]">
              Mandor yang terdaftar (harus memakai akun Google terverifikasi dan sudah disetujui koperasi) dapat mencatat <strong>pemupukan, panen, pasca-panen, dan hama/OPT</strong>.
            </p>
            <p className="flex items-center gap-1 text-[11px] font-semibold text-amber-900">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              Buku kas, HPP, laba bersih, dan ubah profil blok tetap tertutup penuh.
            </p>
          </div>

          <form onSubmit={handleAdd} className="flex gap-2">
            <input
              type="email"
              required
              placeholder="email.mandor@gmail.com"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="flex-1 rounded-xl border border-[#d9ceb8] px-3 py-2 text-xs text-[#2f2118]"
            />
            <button
              type="submit"
              disabled={saving}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah
            </button>
          </form>

          {error && <p className="text-xs font-semibold text-rose-700">{error}</p>}

          <div className="space-y-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wide text-[#6d5948]">
              Mandor Terdaftar ({emails.length}/10)
            </h4>
            {emails.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#d9ceb8] bg-[#faf7f2] px-3 py-4 text-center text-xs text-[#6d5948]">
                Belum ada mandor yang diberi akses pada blok ini.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {emails.map((email) => (
                  <li
                    key={email}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#e7dfcf] bg-[#fcfaf6] px-3 py-2"
                  >
                    <span className="text-xs font-semibold text-[#2f2118] truncate">{email}</span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleRemove(email)}
                      aria-label={`Cabut akses ${email}`}
                      className="rounded-lg border border-rose-200 bg-rose-50 p-1 text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
