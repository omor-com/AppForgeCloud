import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  GitBranch,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { t } from '../lib/i18n.ts';
import type { LanguageCode, RepoVisibility, RunnerCapabilities, UserProfile } from '../lib/types.ts';
import { DonateButton } from './DonateButton.tsx';

interface GitHubConnectViewProps {
  lang: LanguageCode;
  profile: UserProfile | null;
  capabilities: RunnerCapabilities;
}

const GITHUB_TOKEN_GENERATOR_URL =
  'https://github.com/settings/tokens/new?scopes=repo,workflow&description=AppForgeCloud';

export function GitHubConnectView({ lang, profile, capabilities }: GitHubConnectViewProps) {
  const dict = t(lang);
  const [pat, setPat] = useState('');
  const [visibility, setVisibility] = useState<RepoVisibility>(
    profile?.githubRepoVisibility || 'private'
  );
  const [connecting, setConnecting] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [healthResult, setHealthResult] = useState<{
    healthy: boolean;
    repoProvisioned?: boolean;
    reason?: string;
  } | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSaveToken = async (createNow: boolean) => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;

    const trimmedPat = pat.trim();
    if (!trimmedPat && !profile?.encryptedGithubPat) {
      setStatusMsg({
        type: 'err',
        text:
          lang === 'bn'
            ? 'অনুগ্রহ করে আপনার GitHub Classic PAT পেস্ট করুন।'
            : 'Please paste your GitHub Classic PAT.',
      });
      return;
    }

    if (createNow) setSyncingNow(true);
    else setConnecting(true);
    setStatusMsg(null);

    try {
      const token = await auth.currentUser!.getIdToken();
      const res = await fetch('/api/github/connect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          pat: trimmedPat,
          encryptedGithubPat: trimmedPat ? '' : profile?.encryptedGithubPat || '',
          visibility,
          createNow,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'GitHub connection failed');

      try {
        await updateDoc(doc(db, 'users', uid), {
          githubConnected: true,
          githubUsername: data.githubUsername,
          githubRepoName: data.githubRepoName || 'AppForgeCloud',
          githubRepoVisibility: data.githubRepoVisibility || visibility,
          encryptedGithubPat: data.encryptedGithubPat,
          updatedAt: serverTimestamp(),
        });
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.UPDATE, `users/${uid}`);
      }

      setPat('');
      setHealthResult({
        healthy: true,
        repoProvisioned: Boolean(data.repoExists),
      });

      setStatusMsg({
        type: 'ok',
        text: createNow
          ? lang === 'bn'
            ? `${data.githubUsername}/AppForgeCloud রিপো ও README.md প্রস্তুত হয়েছে!`
            : `${data.githubUsername}/AppForgeCloud repository and README.md synced successfully!`
          : data.repoExists
            ? lang === 'bn'
              ? `টোকেন যাচাই হয়েছে এবং আপনার বিদ্যমান ${data.githubUsername}/AppForgeCloud রিপোর সাথে সংযুক্ত হয়েছে।`
              : `Token verified and linked to your existing ${data.githubUsername}/AppForgeCloud repository.`
            : lang === 'bn'
              ? `টোকেন নিরাপদভাবে সেভ হয়েছে (${data.githubUsername})। প্রথম অ্যাপ বিল্ড করার সময় স্বয়ংক্রিয়ভাবে প্রাইভেট AppForgeCloud রিপো তৈরি হবে।`
              : `Token verified & encrypted (${data.githubUsername}). Your private AppForgeCloud repo will be created automatically on your first build.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Connection failed',
      });
    } finally {
      setConnecting(false);
      setSyncingNow(false);
    }
  };

  const handleCheckHealth = async () => {
    if (!profile?.encryptedGithubPat) return;
    setCheckingHealth(true);
    setHealthResult(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/github/health', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          encryptedGithubPat: profile.encryptedGithubPat,
          githubRepoName: profile.githubRepoName || 'AppForgeCloud',
        }),
      });
      const data = await res.json();
      setHealthResult(data);
    } finally {
      setCheckingHealth(false);
    }
  };

  const handleDownloadKit = async () => {
    setDownloading(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/kit/download', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'AppForgeCloud-kit.zip';
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  const repoName = profile?.githubRepoName || 'AppForgeCloud';
  const repoUrl = profile?.githubUsername
    ? `https://github.com/${profile.githubUsername}/${repoName}`
    : '';

  return (
    <div className="space-y-6">
      {/* Status Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
              <GitBranch className="w-4 h-4 text-amber-400" />
              <span>{dict.githubStatus}</span>
            </div>
            {profile?.githubConnected ? (
              <button
                type="button"
                disabled={checkingHealth}
                onClick={handleCheckHealth}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-slate-950 text-slate-300 border border-slate-800 rounded-md hover:border-slate-700"
              >
                <Activity className={`w-3 h-3 text-amber-400 ${checkingHealth ? 'animate-pulse' : ''}`} />
                {lang === 'bn' ? 'হেলথ চেক' : 'Check Health'}
              </button>
            ) : null}
          </div>

          {profile?.githubConnected && profile.githubUsername ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {profile.githubUsername}/{repoName} ({profile.githubRepoVisibility})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <a
                  href={repoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300"
                >
                  Repository <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={`${repoUrl}/actions`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                >
                  Actions <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={`${repoUrl}/releases`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                >
                  Releases (APK/AAB) <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              {healthResult ? (
                <div
                  className={`text-xs pt-1 ${
                    healthResult.healthy ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {healthResult.healthy
                    ? healthResult.repoProvisioned
                      ? lang === 'bn'
                        ? 'PAT সক্রিয় আছে ও AppForgeCloud রিপো প্রস্তুত।'
                        : 'PAT active & AppForgeCloud repo provisioned.'
                      : lang === 'bn'
                        ? 'PAT সক্রিয় আছে · প্রথম বিল্ডে AppForgeCloud তৈরি হবে।'
                        : 'PAT active · AppForgeCloud repo will auto-create on first build.'
                    : healthResult.reason}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-400">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'bn'
                  ? 'এখনো কোনো GitHub টোকেন সংযুক্ত হয়নি'
                  : 'No GitHub token linked yet'}
              </span>
            </div>
          )}
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
            <ShieldCheck className="w-4 h-4 text-amber-400" />
            <span>{lang === 'bn' ? 'এনক্রিপ্টেড টোকেন ভল্ট' : 'Encrypted Credential Vault'}</span>
          </div>
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {capabilities.keystoreMasterConfigured
                ? 'AES-256-GCM Persistent Vault Active'
                : 'AES-256-GCM Runtime Encryption Active'}
            </span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            {lang === 'bn'
              ? 'একবার Classic PAT দিলে এনক্রিপ্টেড অবস্থায় আপনার অ্যাকাউন্টে সেভ থাকবে। আপনাকে ম্যানুয়ালি কোনো রিপো তৈরি করতে হবে না।'
              : 'Connect your Classic PAT once — it stays AES-256-GCM encrypted. No manual GitHub repo creation needed.'}
          </p>
        </div>
      </div>

      {statusMsg ? (
        <div
          className={`p-4 rounded-xl border text-sm flex items-center gap-3 ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-950/30 border-emerald-800 text-emerald-300'
              : 'bg-rose-950/30 border-rose-800 text-rose-300'
          }`}
        >
          {statusMsg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      ) : null}

      {/* Scope Transparency Box + 1-Click Generator */}
      <section className="bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-5">
        <div className="border-b border-slate-800 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">{dict.connectGithubHeading}</h2>
            <p className="text-xs text-slate-400 mt-1">
              {lang === 'bn'
                ? 'কেন টোকেন নিচ্ছি এবং কী কী পারমিশন (Scopes) দেবেন তা নিচে স্পষ্টভাবে দেওয়া হলো:'
                : 'Transparent guide to the exact scopes we ask for and how your private AppForgeCloud repo works:'}
            </p>
          </div>
          <a
            href={GITHUB_TOKEN_GENERATOR_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-slate-800 text-amber-300 border border-amber-500/40 rounded-lg hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <KeyRound className="w-3.5 h-3.5" />
            {lang === 'bn' ? '১-ক্লিকে GitHub PAT তৈরি করুন' : 'Generate Classic PAT on GitHub'}
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-3.5 space-y-1 text-xs">
            <div className="font-mono font-semibold text-amber-400">1. scope: repo</div>
            <p className="text-slate-400 leading-relaxed">
              {lang === 'bn'
                ? 'প্রথম অ্যাপ বিল্ড করার সময় আপনার অ্যাকাউন্টে প্রাইভেট "AppForgeCloud" রিপো তৈরি করা, README.md রাখা ও Release-এ APK/AAB আপলোডের জন্য।'
                : 'Creates your private "AppForgeCloud" repo on first build, writes README.md, and attaches signed APK/AAB releases.'}
            </p>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-3.5 space-y-1 text-xs">
            <div className="font-mono font-semibold text-amber-400">2. scope: workflow</div>
            <p className="text-slate-400 leading-relaxed">
              {lang === 'bn'
                ? 'রিপোর ভেতরে .github/workflows/build-apk.yml পুশ করা ও এখান থেকেই রিমোটভাবে Gradle/Flutter কম্পাইলার চালু করার জন্য।'
                : 'Commits .github/workflows/build-apk.yml and triggers cloud APK/AAB compilation directly via workflow_dispatch.'}
            </p>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-3.5 space-y-1 text-xs">
            <div className="font-mono font-semibold text-emerald-400">Lazy Auto-Creation</div>
            <p className="text-slate-400 leading-relaxed">
              {lang === 'bn'
                ? 'আপনাকে ম্যানুয়ালি রিপো বানাতে হবে না। প্রথম বিল্ড শুরু করলেই অটোমেটিক README.md সহ AppForgeCloud রিপো তৈরি হয়ে যাবে।'
                : 'No manual repo creation needed. On your very first app build, AppForgeCloud + README.md are created automatically.'}
            </p>
          </div>
        </div>

        <div className="space-y-4 pt-1">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {dict.patInputLabel}
            </label>
            <input
              type="password"
              value={pat}
              onChange={(e) => setPat(e.target.value)}
              placeholder={
                profile?.githubConnected
                  ? lang === 'bn'
                    ? 'নতুন টোকেন দিয়ে বদলাতে চাইলে পেস্ট করুন (নইলে খালি রাখুন)'
                    : 'Paste a new ghp_... token to rotate (or leave blank to keep current)'
                  : 'ghp_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'
              }
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-300">
              {dict.repoVisibilityLabel}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setVisibility('private')}
                className={`p-3.5 rounded-lg border text-left text-xs transition-colors ${
                  visibility === 'private'
                    ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="font-semibold">Private (Recommended)</div>
                <div className="text-slate-400 mt-1">{dict.repoPrivateRecommended}</div>
              </button>
              <button
                type="button"
                onClick={() => setVisibility('public')}
                className={`p-3.5 rounded-lg border text-left text-xs transition-colors ${
                  visibility === 'public'
                    ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="font-semibold">Public</div>
                <div className="text-slate-400 mt-1">{dict.repoPublicFree}</div>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={connecting || syncingNow}
                onClick={() => handleSaveToken(false)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 disabled:opacity-50 transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {connecting
                  ? lang === 'bn'
                    ? 'যাচাই ও এনক্রিপ্ট হচ্ছে...'
                    : 'Verifying...'
                  : dict.connectGithubBtn}
              </button>

              <button
                type="button"
                disabled={connecting || syncingNow || (!pat.trim() && !profile?.encryptedGithubPat)}
                onClick={() => handleSaveToken(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium bg-slate-800 text-slate-100 border border-slate-700 rounded-lg hover:bg-slate-700 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
                {syncingNow
                  ? '...'
                  : lang === 'bn'
                    ? 'এখনই AppForgeCloud তৈরি / সিঙ্ক করুন'
                    : 'Provision / Sync AppForgeCloud Now'}
              </button>
            </div>

            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadKit}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-slate-950 text-slate-200 border border-slate-800 rounded-lg hover:border-slate-700 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              {downloading ? '...' : dict.downloadKitBtn}
            </button>
          </div>
        </div>
      </section>

      {/* Developer Info & Support Footer */}
      <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-mono text-amber-400">{dict.devRole}</div>
          <div className="text-sm font-semibold text-slate-100">{dict.devName}</div>
        </div>
        <DonateButton lang={lang} size="sm" />
      </div>
    </div>
  );
}
