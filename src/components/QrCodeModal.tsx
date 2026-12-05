import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, ExternalLink, X } from 'lucide-react';
import type { LanguageCode } from '../lib/types.ts';
import { t } from '../lib/i18n.ts';

interface QrCodeModalProps {
  lang: LanguageCode;
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  apkUrl: string;
  aabUrl?: string;
  onClose: () => void;
}

export function QrCodeModal({
  lang,
  appName,
  packageName,
  versionName,
  versionCode,
  apkUrl,
  aabUrl,
  onClose,
}: QrCodeModalProps) {
  const dict = t(lang);
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    const target = apkUrl || `https://play.google.com/store/apps/details?id=${packageName}`;
    QRCode.toDataURL(target, {
      width: 240,
      margin: 2,
      color: {
        dark: '#0B1120',
        light: '#F8FAFC',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [apkUrl, packageName]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-md bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-100">{dict.qrInstallTitle}</h3>
            <p className="text-xs text-slate-400 mt-1 font-mono">
              {appName} · {packageName} · v{versionName} ({versionCode})
            </p>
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

        <div className="flex flex-col items-center justify-center bg-slate-950 border border-slate-800 rounded-xl p-6">
          {dataUrl ? (
            <img
              src={dataUrl}
              alt={`QR code for ${appName}`}
              className="w-48 h-48 rounded-lg"
            />
          ) : (
            <div className="w-48 h-48 flex items-center justify-center text-xs text-slate-500">
              Generating QR...
            </div>
          )}
          <p className="text-xs text-slate-400 mt-3 text-center">
            {apkUrl
              ? lang === 'bn'
                ? 'অ্যান্ড্রয়েড ফোনের ক্যামেরা দিয়ে স্ক্যান করে সরাসরি APK ডাউনলোড ও ইনস্টল করুন।'
                : 'Scan with your Android camera to download and sideload the signed APK.'
              : lang === 'bn'
                ? 'এটি প্রিফ্লাইট মোড—লাইভ GitHub Actions বিল্ড যুক্ত হলে সরাসরি APK লিংক স্ক্যান হবে।'
                : 'Preflight preview URL — connect GitHub Actions runner to encode the direct APK binary URL.'}
          </p>
        </div>

        <div className="flex items-center justify-end gap-3">
          {aabUrl ? (
            <a
              href={aabUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-slate-800 text-slate-100 rounded-lg hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              AAB
            </a>
          ) : null}
          {apkUrl ? (
            <a
              href={apkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              APK
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}
