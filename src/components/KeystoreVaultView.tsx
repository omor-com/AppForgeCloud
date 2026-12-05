import { useState } from 'react';
import { Check, Copy, KeyRound, ShieldAlert } from 'lucide-react';
import { t } from '../lib/i18n.ts';
import type { AppProject, LanguageCode } from '../lib/types.ts';
import { SigningKeyModal } from './SigningKeyModal.tsx';

interface KeystoreVaultViewProps {
  lang: LanguageCode;
  apps: AppProject[];
}

export function KeystoreVaultView({ lang, apps }: KeystoreVaultViewProps) {
  const dict = t(lang);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedApp, setSelectedApp] = useState<AppProject | null>(null);

  const handleCopyAssetLinks = async (app: AppProject) => {
    const payload = JSON.stringify(
      [
        {
          relation: ['delegate_permission/common.handle_all_urls'],
          target: {
            namespace: 'android_app',
            package_name: app.packageName,
            sha256_cert_fingerprints: [app.keystoreSha256],
          },
        },
      ],
      null,
      2
    );
    await navigator.clipboard.writeText(payload);
    setCopiedId(app.appId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 flex items-start gap-3.5 text-xs text-slate-300">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          {lang === 'bn'
            ? 'সতর্কতা: একবার Play Store-এ অ্যাপ পাবলিশ করলে Package Name ও Signing Keystore আর বদলানো যায় না। এখান থেকে যেকোনো অ্যাপের Alias, SHA-1, SHA-256, পাসওয়ার্ড দেখতে এবং .p12/.jks ব্যাকআপ ডাউনলোড করতে পারবেন।'
            : 'Important: Package Name and Signing Keystore cannot be changed after publishing to Google Play. Inspect SHA-1/SHA-256 fingerprints, passwords, and export .p12/.jks backups anytime below.'}
        </p>
      </div>

      {apps.length === 0 ? (
        <div className="bg-[#111827] border border-slate-800 rounded-xl p-10 text-center text-sm text-slate-400">
          {dict.emptyAppsTitle}
        </div>
      ) : (
        <div className="bg-[#111827] border border-slate-800 rounded-xl divide-y divide-slate-800">
          {apps.map((app) => (
            <div
              key={app.appId}
              className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <KeyRound className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{app.appName}</span>
                  <span className="text-slate-500 font-mono text-xs">
                    · {app.packageName} · {app.keystoreMode || 'auto'}
                  </span>
                </div>
                <div className="text-xs font-mono text-slate-400 break-all">
                  Alias: {app.keystoreAlias} · SHA-1: {app.keystoreSha1 || '—'}
                </div>
                <div className="text-xs font-mono text-slate-500 break-all">
                  SHA-256: {app.keystoreSha256}
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopyAssetLinks(app)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-800 text-slate-100 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors whitespace-nowrap"
                >
                  {copiedId === app.appId ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  assetlinks.json
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedApp(app)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {dict.viewSigningKeyBtn}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedApp ? (
        <SigningKeyModal
          lang={lang}
          appName={selectedApp.appName}
          packageName={selectedApp.packageName}
          encryptedKeystore={selectedApp.encryptedKeystore}
          onClose={() => setSelectedApp(null)}
        />
      ) : null}
    </div>
  );
}
