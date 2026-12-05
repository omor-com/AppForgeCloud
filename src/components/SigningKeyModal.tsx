import { useEffect, useState } from 'react';
import { Check, Copy, Download, KeyRound, ShieldAlert, X } from 'lucide-react';
import { auth } from '../lib/firebase.ts';
import { t } from '../lib/i18n.ts';
import type { LanguageCode, RevealedKeystoreDetails } from '../lib/types.ts';

interface SigningKeyModalProps {
  lang: LanguageCode;
  appName: string;
  packageName: string;
  encryptedKeystore: string;
  onClose: () => void;
}

export function SigningKeyModal({
  lang,
  appName,
  packageName,
  encryptedKeystore,
  onClose,
}: SigningKeyModalProps) {
  const dict = t(lang);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [details, setDetails] = useState<RevealedKeystoreDetails | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setErrorMsg('');
      try {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch('/api/keystore/reveal', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            packageName,
            encryptedKeystore,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Unable to reveal signing key');
        if (active) setDetails(data as RevealedKeystoreDetails);
      } catch (err) {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to decrypt signing key');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [encryptedKeystore, packageName]);

  const copyValue = async (field: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleDownloadKeystore = () => {
    if (!details?.keystoreBase64) return;
    const binary = atob(details.keystoreBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const blob = new Blob([bytes], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = details.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-xl bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <h3 className="text-base font-semibold text-slate-100">{dict.signingKeyModalTitle}</h3>
              <p className="text-xs font-mono text-slate-400 mt-0.5">
                {appName} · {packageName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 text-slate-400 hover:text-slate-100 rounded-lg border border-slate-800 hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-slate-300">
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            {lang === 'bn'
              ? 'এই কী ও পাসওয়ার্ডগুলো Play Store আপডেট ও Firebase/Google Sign-In SHA ভেরিফিকেশনের জন্য সংরক্ষণ করুন।'
              : 'Keep these fingerprints and passwords safely backed up for future Play Store updates and OAuth SHA verification.'}
          </span>
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-slate-400">
            {lang === 'bn' ? 'সাইনিং কী ডিক্রিপ্ট হচ্ছে...' : 'Decrypting signing key...'}
          </div>
        ) : errorMsg ? (
          <div className="bg-rose-950/30 border border-rose-800 rounded-lg p-4 text-xs text-rose-300">
            {errorMsg}
          </div>
        ) : details ? (
          <div className="space-y-3">
            {(
              [
                ['alias', 'Key Alias', details.alias],
                ['storePassword', 'Store Password', details.storePassword],
                ['keyPassword', 'Key Password', details.keyPassword],
                ['sha1', 'SHA-1 Fingerprint', details.sha1],
                ['sha256', 'SHA-256 Fingerprint', details.sha256],
              ] as const
            ).map(([key, label, value]) => (
              <div
                key={key}
                className="bg-slate-950 border border-slate-800 rounded-lg p-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-400">{label}</div>
                  <div className="text-xs font-mono text-slate-100 break-all mt-0.5">
                    {value || '—'}
                  </div>
                </div>
                {value ? (
                  <button
                    type="button"
                    onClick={() => copyValue(key, value)}
                    className="p-2 text-slate-400 hover:text-slate-100 rounded-lg border border-slate-800 hover:bg-slate-800 shrink-0"
                    title="Copy"
                  >
                    {copiedField === key ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                ) : null}
              </div>
            ))}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={handleDownloadKeystore}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                {lang === 'bn'
                  ? `${details.fileName} ডাউনলোড`
                  : `Download ${details.fileName}`}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
