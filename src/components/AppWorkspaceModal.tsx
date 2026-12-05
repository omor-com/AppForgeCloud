import { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Globe,
  KeyRound,
  Pin,
  QrCode,
  ShieldCheck,
  X,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { t } from '../lib/i18n.ts';
import {
  buildDataSafetySummary,
  buildPrivacyPolicyHtml,
  generateStoreListingPackageZip,
  getAppHealthAlerts,
} from '../lib/preflight.ts';
import type { AppProject, BuildRecord, LanguageCode } from '../lib/types.ts';
import { QrCodeModal } from './QrCodeModal.tsx';
import { SigningKeyModal } from './SigningKeyModal.tsx';

interface AppWorkspaceModalProps {
  lang: LanguageCode;
  app: AppProject;
  builds: BuildRecord[];
  onClose: () => void;
  onUpdateApp: (app: AppProject) => void;
  onCloneApp: (app: AppProject) => void;
}

type WorkspaceTab = 'overview' | 'releases' | 'signing' | 'playstore';

const CATEGORIES = [
  { id: 'general', bn: 'সাধারণ', en: 'General' },
  { id: 'client', bn: 'ক্লায়েন্ট প্রজেক্ট', en: 'Client' },
  { id: 'ecommerce', bn: 'ই-কমার্স', en: 'E-Commerce' },
  { id: 'utility', bn: 'ইউটিলিটি / টুলস', en: 'Utility' },
  { id: 'media', bn: 'মিডিয়া / নিউজ', en: 'Media & News' },
];

export function AppWorkspaceModal({
  lang,
  app,
  builds,
  onClose,
  onUpdateApp,
  onCloneApp,
}: AppWorkspaceModalProps) {
  const dict = t(lang);
  const [tab, setTab] = useState<WorkspaceTab>('overview');
  const [savingMeta, setSavingMeta] = useState(false);
  const [qrBuild, setQrBuild] = useState<BuildRecord | null>(null);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [copiedPolicy, setCopiedPolicy] = useState(false);
  const [downloadingPack, setDownloadingPack] = useState(false);

  const [checkingAssets, setCheckingAssets] = useState(false);
  const [assetCheckResult, setAssetCheckResult] = useState<{
    verified: boolean;
    url?: string;
    error?: string;
  } | null>(null);

  const appBuilds = builds.filter((b) => b.appId === app.appId);
  const healthAlerts = getAppHealthAlerts(app, lang);
  const dataSafety = buildDataSafetySummary(app);
  const privacyHtml = buildPrivacyPolicyHtml(app);

  const updateAppMeta = async (patch: Partial<Pick<AppProject, 'category' | 'pinned' | 'archived'>>) => {
    setSavingMeta(true);
    try {
      await updateDoc(doc(db, 'apps', app.appId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `apps/${app.appId}`);
    } finally {
      setSavingMeta(false);
    }
  };

  const handleVerifyAssetLinks = async () => {
    if (!app.liveUrl) return;
    setCheckingAssets(true);
    setAssetCheckResult(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/validate/assetlinks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          liveUrl: app.liveUrl,
          packageName: app.packageName,
          sha256: app.keystoreSha256,
        }),
      });
      const data = await res.json();
      setAssetCheckResult(data);
    } catch (err) {
      setAssetCheckResult({
        verified: false,
        error: err instanceof Error ? err.message : 'Verification failed',
      });
    } finally {
      setCheckingAssets(false);
    }
  };

  const handleDownloadPack = async () => {
    setDownloadingPack(true);
    try {
      const blob = await generateStoreListingPackageZip(app);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${app.packageName}-handoff-pack.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingPack(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-4xl bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {app.logoDataUrl ? (
              <img
                src={app.logoDataUrl}
                alt={app.appName}
                className="w-10 h-10 rounded-xl object-cover border border-white/10 shrink-0"
              />
            ) : (
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold text-slate-950 shrink-0"
                style={{ backgroundColor: app.iconBgColor || '#F59E0B' }}
              >
                {app.iconText || app.appName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-100 truncate">{app.appName}</h3>
              <p className="text-xs font-mono text-slate-400 truncate">
                {app.packageName} · v{app.versionName} ({app.versionCode})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 text-slate-400 hover:text-slate-100 rounded-lg border border-slate-800 hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Workspace Tabs */}
        <div className="px-6 py-2.5 border-b border-slate-800 bg-slate-950/60 flex items-center gap-2 overflow-x-auto">
          {(
            [
              ['overview', lang === 'bn' ? 'ওভারভিউ ও অর্গানাইজ' : 'Overview & Organize'],
              ['releases', lang === 'bn' ? `রিলিজ (${appBuilds.length})` : `Releases (${appBuilds.length})`],
              ['signing', lang === 'bn' ? 'সাইনিং কী ও AssetLinks' : 'Signing Key & AssetLinks'],
              ['playstore', lang === 'bn' ? 'Play Store হ্যান্ডঅফ' : 'Play Store Handoff'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors ${
                tab === id
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {tab === 'overview' ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
                  <label className="block text-[11px] text-slate-400">
                    {lang === 'bn' ? 'অ্যাপ ক্যাটাগরি / ফোল্ডার' : 'App Category / Folder'}
                  </label>
                  <select
                    disabled={savingMeta}
                    value={app.category || 'general'}
                    onChange={(e) => updateAppMeta({ category: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-[#111827] border border-slate-800 rounded-lg text-slate-100"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {lang === 'bn' ? c.bn : c.en}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-slate-200">
                      {lang === 'bn' ? 'উপরে পিন করুন' : 'Pin App'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {lang === 'bn' ? 'ড্যাশবোর্ডের প্রথমে রাখবে' : 'Keep at top of dashboard'}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={savingMeta}
                    onClick={() => updateAppMeta({ pinned: !app.pinned })}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border ${
                      app.pinned
                        ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                        : 'bg-[#111827] border-slate-700 text-slate-300'
                    }`}
                  >
                    <Pin className="w-3.5 h-3.5" />
                    {app.pinned ? (lang === 'bn' ? 'পিন করা' : 'Pinned') : lang === 'bn' ? 'পিন' : 'Pin'}
                  </button>
                </div>

                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-slate-200">
                      {lang === 'bn' ? 'আর্কাইভ' : 'Archive'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {lang === 'bn' ? 'তালিকা পরিষ্কার রাখুন' : 'Hide from active list'}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={savingMeta}
                    onClick={() => updateAppMeta({ archived: !app.archived })}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border ${
                      app.archived
                        ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                        : 'bg-[#111827] border-slate-700 text-slate-300'
                    }`}
                  >
                    <Archive className="w-3.5 h-3.5" />
                    {app.archived ? (lang === 'bn' ? 'আর্কাইভড' : 'Archived') : lang === 'bn' ? 'আর্কাইভ' : 'Archive'}
                  </button>
                </div>
              </div>

              {healthAlerts.length > 0 ? (
                <div className="bg-amber-950/20 border border-amber-500/30 rounded-xl p-4 space-y-2">
                  <div className="text-xs font-semibold text-amber-300 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4" />
                    <span>{lang === 'bn' ? 'অ্যাপ হেলথ অডিট সতর্কতা' : 'App Health Audit'}</span>
                  </div>
                  <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside">
                    {healthAlerts.map((a, idx) => (
                      <li key={idx}>{a}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-4 flex items-center gap-2.5 text-xs text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'bn'
                      ? 'এই অ্যাপের কনফিগারেশন Play Store ও রিলিজ মানদণ্ডের সাথে সামঞ্জস্যপূর্ণ।'
                      : 'All Play Store SDK & release checks look healthy for this app.'}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onUpdateApp(app);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  {dict.updateFlowBtn}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onCloneApp(app);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium bg-slate-800 text-slate-100 border border-slate-700 rounded-lg hover:bg-slate-700"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {lang === 'bn' ? 'কনফিগ ক্লোন করে নতুন অ্যাপ' : 'Clone Config as New App'}
                </button>
              </div>
            </div>
          ) : null}

          {tab === 'releases' ? (
            <div className="space-y-3">
              {appBuilds.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400">{dict.emptyBuildsTitle}</div>
              ) : (
                appBuilds.map((b) => (
                  <div
                    key={b.buildId}
                    className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                        <span>
                          v{b.versionName} ({b.versionCode})
                        </span>
                        <span className="text-xs font-mono text-slate-500">· {b.status.toUpperCase()}</span>
                      </div>
                      <div className="text-xs font-mono text-slate-400">
                        {b.webEngine} · SDK {b.minSdk}/{b.targetSdk}
                      </div>
                      {b.releaseNotes ? (
                        <p className="text-xs text-slate-300 mt-1">{b.releaseNotes}</p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {b.apkUrl ? (
                        <a
                          href={b.apkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg"
                        >
                          <Download className="w-3.5 h-3.5" />
                          APK
                        </a>
                      ) : null}
                      {b.aabUrl ? (
                        <a
                          href={b.aabUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 text-xs font-medium bg-slate-800 text-slate-100 rounded-lg"
                        >
                          AAB
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setQrBuild(b)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-slate-800 text-slate-100 rounded-lg"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        QR
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : null}

          {tab === 'signing' ? (
            <div className="space-y-4">
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2 text-xs">
                <div className="font-mono text-slate-200">
                  Mode: {app.keystoreMode} · Alias: {app.keystoreAlias}
                </div>
                <div className="font-mono text-slate-400 break-all">SHA-1: {app.keystoreSha1}</div>
                <div className="font-mono text-slate-400 break-all">SHA-256: {app.keystoreSha256}</div>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowKeyModal(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {dict.viewSigningKeyBtn} (.p12 / .jks & Passwords)
                  </button>
                </div>
              </div>

              {app.liveUrl ? (
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-200">
                      TWA Live `/.well-known/assetlinks.json` Verification
                    </span>
                    <button
                      type="button"
                      disabled={checkingAssets}
                      onClick={handleVerifyAssetLinks}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-800 text-slate-100 border border-slate-700 rounded-lg hover:bg-slate-700"
                    >
                      <Globe className="w-3.5 h-3.5 text-amber-400" />
                      {checkingAssets
                        ? '...'
                        : lang === 'bn'
                          ? 'ডোমেইনে AssetLinks চেক করুন'
                          : 'Verify AssetLinks on Live Site'}
                    </button>
                  </div>
                  {assetCheckResult ? (
                    <div
                      className={`p-3 rounded-lg border ${
                        assetCheckResult.verified
                          ? 'bg-emerald-950/30 border-emerald-800 text-emerald-300'
                          : 'bg-amber-950/30 border-amber-800 text-amber-300'
                      }`}
                    >
                      {assetCheckResult.verified
                        ? `Verified! ${assetCheckResult.url} matches this app's SHA-256.`
                        : assetCheckResult.error || `Not verified at ${assetCheckResult.url}`}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === 'playstore' ? (
            <div className="space-y-5">
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
                <div className="font-semibold text-slate-100 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-400" />
                  <span>
                    {lang === 'bn'
                      ? 'Play Console Data Safety ফর্মের রেডি উত্তর'
                      : 'Google Play Data Safety Form Answers'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-300 font-mono">
                  <div>Collects / Shares Data: {dataSafety.collectsOrSharesData ? 'YES' : 'NO'}</div>
                  <div>Encrypted in Transit (HTTPS): YES</div>
                  <div>Location Collected: {dataSafety.locationAccess ? 'YES' : 'NO'}</div>
                  <div>AdMob SDK Included: {dataSafety.adMobEnabled ? 'YES' : 'NO'}</div>
                </div>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200">
                    {lang === 'bn' ? 'রেডি-টু-হোস্ট Privacy Policy HTML' : 'Ready-to-Host Privacy Policy HTML'}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(privacyHtml);
                      setCopiedPolicy(true);
                      setTimeout(() => setCopiedPolicy(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-slate-800 text-slate-100 rounded-lg"
                  >
                    {copiedPolicy ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedPolicy ? 'Copied' : 'Copy HTML'}
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-slate-400 max-h-40 overflow-auto p-3 bg-[#0B1120] rounded-lg border border-slate-800">
                  {privacyHtml}
                </pre>
              </div>

              <button
                type="button"
                disabled={downloadingPack}
                onClick={handleDownloadPack}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400"
              >
                <Download className="w-4 h-4" />
                {downloadingPack ? '...' : dict.downloadListingBtn}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {qrBuild ? (
        <QrCodeModal
          lang={lang}
          appName={qrBuild.appName}
          packageName={qrBuild.packageName}
          versionName={qrBuild.versionName}
          versionCode={qrBuild.versionCode}
          apkUrl={qrBuild.apkUrl}
          aabUrl={qrBuild.aabUrl}
          onClose={() => setQrBuild(null)}
        />
      ) : null}

      {showKeyModal ? (
        <SigningKeyModal
          lang={lang}
          appName={app.appName}
          packageName={app.packageName}
          encryptedKeystore={app.encryptedKeystore}
          onClose={() => setShowKeyModal(false)}
        />
      ) : null}
    </div>
  );
}
