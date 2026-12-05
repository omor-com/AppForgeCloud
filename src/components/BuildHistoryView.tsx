import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  KeyRound,
  Loader2,
  QrCode,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { t } from '../lib/i18n.ts';
import type {
  AppProject,
  BuildRecord,
  LanguageCode,
  UserProfile,
  WorkflowStepStatus,
} from '../lib/types.ts';
import { DonateButton } from './DonateButton.tsx';
import { QrCodeModal } from './QrCodeModal.tsx';
import { SigningKeyModal } from './SigningKeyModal.tsx';

interface BuildHistoryViewProps {
  lang: LanguageCode;
  profile: UserProfile | null;
  apps: AppProject[];
  builds: BuildRecord[];
  loading: boolean;
}

export function BuildHistoryView({
  lang,
  profile,
  apps,
  builds,
  loading,
}: BuildHistoryViewProps) {
  const dict = t(lang);
  const [pollingId, setPollingId] = useState<string | null>(null);
  const [stepsByBuildId, setStepsByBuildId] = useState<Record<string, WorkflowStepStatus[]>>({});
  const [qrBuild, setQrBuild] = useState<BuildRecord | null>(null);
  const [keyApp, setKeyApp] = useState<AppProject | null>(null);

  const handleRefreshStatus = async (build: BuildRecord) => {
    if (!profile?.encryptedGithubPat || !profile?.githubUsername) return;
    setPollingId(build.buildId);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`/api/builds/status/${build.buildId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          encryptedGithubPat: profile.encryptedGithubPat,
          githubUsername: profile.githubUsername,
          githubRepoName: profile.githubRepoName || 'AppForgeCloud',
        }),
      });
      const data = await res.json();
      if (Array.isArray(data.steps) && data.steps.length > 0) {
        setStepsByBuildId((prev) => ({
          ...prev,
          [build.buildId]: data.steps as WorkflowStepStatus[],
        }));
      }
      if (!res.ok || !data.configured || !data.found) return;

      const nextStatus: BuildRecord['status'] = data.status || build.status;
      if (build.status !== 'success' && build.status !== 'failed') {
        try {
          await updateDoc(doc(db, 'builds', build.buildId), {
            status: nextStatus,
            githubRunId: data.githubRunId || 0,
            githubRunUrl: data.githubRunUrl || '',
            apkUrl: data.apkUrl || '',
            aabUrl: data.aabUrl || '',
            listingUrl: data.listingUrl || '',
            diagnosisSummary: data.diagnosisSummary || '',
            updatedAt: serverTimestamp(),
          });
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.UPDATE, `builds/${build.buildId}`);
        }
      }
    } finally {
      setPollingId(null);
    }
  };

  // Automatic background polling for queued/running builds
  useEffect(() => {
    if (!profile?.encryptedGithubPat || !profile?.githubUsername) return;
    const activeBuilds = builds.filter(
      (b) => b.dispatchMode === 'github-actions' && (b.status === 'queued' || b.status === 'running')
    );
    if (activeBuilds.length === 0) return;

    const timer = setInterval(() => {
      void handleRefreshStatus(activeBuilds[0]);
    }, 12000);
    return () => clearInterval(timer);
  }, [builds, profile?.encryptedGithubPat, profile?.githubUsername]);

  if (loading) {
    return (
      <div className="bg-[#111827] border border-slate-800 rounded-xl divide-y divide-slate-800">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-14 px-5 flex items-center justify-between animate-pulse">
            <div className="h-4 w-56 bg-slate-800 rounded" />
            <div className="h-4 w-28 bg-slate-800 rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (builds.length === 0) {
    return (
      <div className="bg-[#111827] border border-slate-800 rounded-xl p-10 text-center space-y-2">
        <h3 className="text-base font-semibold text-slate-100">{dict.emptyBuildsTitle}</h3>
        <p className="text-sm text-slate-400">{dict.emptyBuildsDesc}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
              <th className="py-3 px-4">{lang === 'bn' ? 'অ্যাপ ও বিল্ড ID' : 'Build & App'}</th>
              <th className="py-3 px-4">Engine / SDK</th>
              <th className="py-3 px-4">{lang === 'bn' ? 'স্ট্যাটাস ও ধাপ' : 'Status & Steps'}</th>
              <th className="py-3 px-4">{lang === 'bn' ? 'ডায়াগনোসিস ও কী' : 'Diagnosis & Key'}</th>
              <th className="py-3 px-4 text-right">{lang === 'bn' ? 'আউটপুট ও কী' : 'Outputs & Key'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80 text-sm">
            {builds.map((b) => {
              const matchingApp = apps.find((a) => a.appId === b.appId) || null;
              const liveSteps = stepsByBuildId[b.buildId] || [];
              return (
                <tr key={b.buildId} className="hover:bg-slate-800/30 align-top">
                  <td className="py-3.5 px-4">
                    <div className="font-medium text-slate-100">
                      {b.appName}{' '}
                      <span className="font-mono text-xs text-slate-400">
                        v{b.versionName} ({b.versionCode})
                      </span>
                    </div>
                    <div className="text-xs font-mono text-slate-500 mt-0.5">
                      {b.packageName} · {b.buildId}
                    </div>
                    {b.releaseNotes ? (
                      <div className="text-xs text-slate-400 mt-1 line-clamp-2 max-w-xs">
                        {b.releaseNotes}
                      </div>
                    ) : null}
                  </td>
                  <td className="py-3.5 px-4 text-xs font-mono text-slate-300 whitespace-nowrap">
                    {b.webEngine} · {b.minSdk}/{b.targetSdk}
                  </td>
                  <td className="py-3.5 px-4 text-xs">
                    <div className="flex items-center gap-2 whitespace-nowrap">
                      <span
                        className={
                          b.status === 'success'
                            ? 'text-emerald-400 font-medium'
                            : b.status === 'failed'
                              ? 'text-rose-400 font-medium'
                              : 'text-amber-400 font-medium'
                        }
                      >
                        {b.status.toUpperCase()}
                      </span>
                      {b.dispatchMode === 'github-actions' ? (
                        <button
                          type="button"
                          disabled={pollingId === b.buildId}
                          onClick={() => handleRefreshStatus(b)}
                          className="p-1 text-slate-400 hover:text-slate-100 rounded border border-slate-800"
                          title={lang === 'bn' ? 'GitHub ধাপ রিফ্রেশ করুন' : 'Refresh AppForgeCloud steps'}
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${pollingId === b.buildId ? 'animate-spin' : ''}`}
                          />
                        </button>
                      ) : null}
                    </div>

                    {liveSteps.length > 0 ? (
                      <div className="mt-2 space-y-1 max-w-xs">
                        {liveSteps.slice(0, 6).map((st, idx) => (
                          <div key={idx} className="flex items-center gap-1.5 text-[11px] text-slate-400">
                            {st.conclusion === 'success' ? (
                              <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                            ) : st.conclusion === 'failure' ? (
                              <XCircle className="w-3 h-3 text-rose-400 shrink-0" />
                            ) : st.status === 'in_progress' ? (
                              <Loader2 className="w-3 h-3 text-amber-400 animate-spin shrink-0" />
                            ) : (
                              <Clock className="w-3 h-3 text-slate-600 shrink-0" />
                            )}
                            <span className="truncate">{st.name}</span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-300 max-w-md">
                    <div className="font-mono text-[11px] text-slate-400">
                      Policy: {b.policyScore.toUpperCase()} · {b.dispatchMode}
                    </div>
                    {b.keystoreSha256 ? (
                      <div className="font-mono text-[11px] text-slate-500 truncate mt-0.5">
                        SHA-256: {b.keystoreSha256}
                      </div>
                    ) : null}
                    {b.diagnosisSummary ? (
                      <p className="text-slate-300 mt-1 leading-relaxed">{b.diagnosisSummary}</p>
                    ) : null}
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {b.apkUrl ? (
                        <a
                          href={b.apkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400"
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
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-800 text-slate-100 rounded-lg hover:bg-slate-700"
                        >
                          AAB
                        </a>
                      ) : null}
                      {b.listingUrl ? (
                        <a
                          href={b.listingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-800 text-slate-100 rounded-lg hover:bg-slate-700"
                        >
                          ZIP
                        </a>
                      ) : null}
                      {matchingApp ? (
                        <button
                          type="button"
                          onClick={() => setKeyApp(matchingApp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-800 text-slate-100 rounded-lg hover:bg-slate-700"
                          title={dict.viewSigningKeyBtn}
                        >
                          <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                          Key
                        </button>
                      ) : null}
                      {b.githubRunUrl ? (
                        <a
                          href={b.githubRunUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 text-slate-400 hover:text-slate-100 rounded-lg border border-slate-800"
                          title="AppForgeCloud Actions Run"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setQrBuild(b)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-800 text-slate-100 rounded-lg hover:bg-slate-700"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        QR
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Developer Info & Support Strip */}
      <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-mono text-amber-400">{dict.devRole}</div>
          <div className="text-sm font-semibold text-slate-100">{dict.devName}</div>
        </div>
        <DonateButton lang={lang} size="sm" />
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

      {keyApp ? (
        <SigningKeyModal
          lang={lang}
          appName={keyApp.appName}
          packageName={keyApp.packageName}
          encryptedKeystore={keyApp.encryptedKeystore}
          onClose={() => setKeyApp(null)}
        />
      ) : null}
    </div>
  );
}
