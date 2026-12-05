import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowUpRight,
  Copy,
  GitBranch,
  LayoutGrid,
  LayoutList,
  Lock,
  Pin,
  Plus,
  Search,
  Settings2,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { t } from '../lib/i18n.ts';
import { getAppHealthAlerts } from '../lib/preflight.ts';
import type {
  AppProject,
  BuildRecord,
  LanguageCode,
  UserProfile,
} from '../lib/types.ts';
import { AppWorkspaceModal } from './AppWorkspaceModal.tsx';
import { DonateButton } from './DonateButton.tsx';

interface AppsOverviewProps {
  lang: LanguageCode;
  profile: UserProfile | null;
  apps: AppProject[];
  builds: BuildRecord[];
  loading: boolean;
  onCreateNew: () => void;
  onSelectAppForUpdate: (app: AppProject) => void;
  onCloneApp: (app: AppProject) => void;
  onOpenGithubConnect: () => void;
}

type CategoryFilter = 'all' | 'pinned' | 'client' | 'ecommerce' | 'utility' | 'media' | 'archived';
type SortKey = 'updated' | 'name' | 'version' | 'sdk';

export function AppsOverview({
  lang,
  profile,
  apps,
  builds,
  loading,
  onCreateNew,
  onSelectAppForUpdate,
  onCloneApp,
  onOpenGithubConnect,
}: AppsOverviewProps) {
  const dict = t(lang);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('updated');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [workspaceAppId, setWorkspaceAppId] = useState<string | null>(null);

  const workspaceApp = useMemo(
    () => apps.find((a) => a.appId === workspaceAppId) || null,
    [apps, workspaceAppId]
  );

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = apps.filter((app) => {
      const isArchived = Boolean(app.archived);
      if (categoryFilter === 'archived') {
        if (!isArchived) return false;
      } else {
        if (isArchived) return false;
        if (categoryFilter === 'pinned' && !app.pinned) return false;
        if (
          categoryFilter !== 'all' &&
          categoryFilter !== 'pinned' &&
          (app.category || 'general') !== categoryFilter
        ) {
          return false;
        }
      }
      return (
        !q ||
        app.appName.toLowerCase().includes(q) ||
        app.packageName.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      // Pinned always first unless archived
      if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
      if (sortBy === 'name') return a.appName.localeCompare(b.appName);
      if (sortBy === 'version') return b.versionCode - a.versionCode;
      if (sortBy === 'sdk') return b.targetSdk - a.targetSdk;
      const ta = (a.updatedAt as { seconds?: number } | null)?.seconds ?? 0;
      const tb = (b.updatedAt as { seconds?: number } | null)?.seconds ?? 0;
      return tb - ta;
    });
    return list;
  }, [apps, search, categoryFilter, sortBy]);

  const togglePin = async (app: AppProject) => {
    try {
      await updateDoc(doc(db, 'apps', app.appId), {
        pinned: !app.pinned,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `apps/${app.appId}`);
    }
  };

  const successCount = builds.filter((b) => b.status === 'success').length;
  const completedCount = builds.filter((b) => b.status === 'success' || b.status === 'failed').length;
  const successRate = completedCount > 0 ? `${Math.round((successCount / completedCount) * 100)}%` : '—';
  const activeAppsCount = apps.filter((a) => !a.archived).length;

  return (
    <div className="space-y-6">
      {/* Quick GitHub Token Setup Banner */}
      {profile && !profile.githubConnected ? (
        <div className="bg-[#111827] border border-amber-500/40 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <GitBranch className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                {lang === 'bn'
                  ? 'আপনার GitHub Classic Token সংযুক্ত করুন (ম্যানুয়াল রিপো লাগবে না)'
                  : 'Connect Your GitHub Classic Token (No Manual Repo Required)'}
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                {lang === 'bn'
                  ? 'প্রথম অ্যাপ বিল্ড করার সাথে সাথেই আপনার অ্যাকাউন্টে প্রাইভেট AppForgeCloud রিপো স্বয়ংক্রিয়ভাবে তৈরি হবে।'
                  : 'Once connected, your private AppForgeCloud repository is created automatically on your first build.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenGithubConnect}
            className="px-4 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
          >
            {dict.navGithub}
          </button>
        </div>
      ) : null}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-400">{dict.totalApps}</p>
          <p className="text-2xl font-semibold text-slate-100 mt-2 tabular-nums">{activeAppsCount}</p>
          <p className="text-xs text-slate-500 mt-1">
            {apps.filter((a) => a.pinned && !a.archived).length}{' '}
            {lang === 'bn' ? 'টি পিন করা অ্যাপ' : 'pinned apps'}
          </p>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-400">{dict.totalBuilds}</p>
          <p className="text-2xl font-semibold text-slate-100 mt-2 tabular-nums">
            {profile?.totalBuildsCount ?? builds.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">APK · AAB · Play Store Pack</p>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-400">{dict.unlimitedBuildsLabel}</p>
          <p className="text-2xl font-semibold text-amber-400 mt-2">{dict.unlimitedValue}</p>
          <p className="text-xs text-slate-500 mt-1">
            {lang === 'bn' ? 'কোনো কোটা বা সীমা নেই' : 'Zero monthly quota limits'}
          </p>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-400">{dict.githubStatus}</p>
          <p className="text-base font-semibold text-slate-100 mt-2.5 truncate">
            {profile?.githubConnected ? dict.githubConnected : dict.githubDisconnected}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums truncate">
            {profile?.githubConnected && profile.githubUsername
              ? `${profile.githubUsername}/${profile.githubRepoName || 'AppForgeCloud'} · ${successRate}`
              : `${dict.successRate}: ${successRate}`}
          </p>
        </div>
      </div>

      {/* Multi-App Filter, Sort & View Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#111827] border border-slate-800 rounded-lg overflow-x-auto">
          {(
            [
              ['all', lang === 'bn' ? 'সব সক্রিয়' : 'Active'],
              ['pinned', lang === 'bn' ? 'পিন করা' : 'Pinned'],
              ['client', lang === 'bn' ? 'ক্লায়েন্ট' : 'Client'],
              ['ecommerce', lang === 'bn' ? 'ই-কমার্স' : 'E-Commerce'],
              ['utility', lang === 'bn' ? 'ইউটিলিটি' : 'Utility'],
              ['media', lang === 'bn' ? 'মিডিয়া' : 'Media'],
              ['archived', lang === 'bn' ? 'আর্কাইভড' : 'Archived'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setCategoryFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === key
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'bn' ? 'অ্যাপ বা package...' : 'Search app or package...'}
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#111827] border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="px-3 py-2 text-xs bg-[#111827] border border-slate-800 rounded-lg text-slate-200"
          >
            <option value="updated">{lang === 'bn' ? 'সর্বশেষ আপডেট' : 'Recently Updated'}</option>
            <option value="name">{lang === 'bn' ? 'নাম (A-Z)' : 'Name (A-Z)'}</option>
            <option value="version">{lang === 'bn' ? 'ভার্সন কোড' : 'Version Code'}</option>
            <option value="sdk">{lang === 'bn' ? 'Target SDK' : 'Target SDK'}</option>
          </select>

          <div className="inline-flex items-center p-0.5 bg-[#111827] border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid View"
              className={`p-1.5 rounded-md ${
                viewMode === 'grid' ? 'bg-slate-800 text-amber-400' : 'text-slate-400'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Table View"
              className={`p-1.5 rounded-md ${
                viewMode === 'table' ? 'bg-slate-800 text-amber-400' : 'text-slate-400'
              }`}
            >
              <LayoutList className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Apps List / Grid */}
      {loading ? (
        <div className="bg-[#111827] border border-slate-800 rounded-xl divide-y divide-slate-800">
          {[1, 2, 3].map((row) => (
            <div key={row} className="h-14 px-5 flex items-center justify-between animate-pulse">
              <div className="h-4 w-48 bg-slate-800 rounded" />
              <div className="h-4 w-24 bg-slate-800 rounded" />
            </div>
          ))}
        </div>
      ) : filteredApps.length === 0 ? (
        <div className="bg-[#111827] border border-slate-800 rounded-xl p-10 text-center space-y-4">
          <h3 className="text-base font-semibold text-slate-100">{dict.emptyAppsTitle}</h3>
          <p className="text-sm text-slate-400 max-w-md mx-auto">{dict.emptyAppsDesc}</p>
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {dict.newAppBtn}
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredApps.map((app) => {
            const alerts = getAppHealthAlerts(app, lang);
            return (
              <div
                key={app.appId}
                className="bg-[#111827] border border-slate-800 hover:border-slate-700 rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {app.logoDataUrl ? (
                        <img
                          src={app.logoDataUrl}
                          alt={app.appName}
                          className="w-11 h-11 rounded-xl object-cover border border-white/10 shrink-0"
                        />
                      ) : (
                        <div
                          className="w-11 h-11 rounded-xl flex items-center justify-center text-sm font-bold text-slate-950 shrink-0"
                          style={{ backgroundColor: app.iconBgColor || '#F59E0B' }}
                        >
                          {app.iconText || app.appName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-100 truncate">
                          {app.appName}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1 truncate">
                          <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                          <span>{app.packageName}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => togglePin(app)}
                      title={app.pinned ? 'Unpin' : 'Pin'}
                      className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                        app.pinned
                          ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                          : 'border-slate-800 text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400">
                    <span>
                      v{app.versionName} ({app.versionCode})
                    </span>
                    <span className="text-slate-600">·</span>
                    <span>{app.webEngine}</span>
                    <span className="text-slate-600">·</span>
                    <span>
                      SDK {app.minSdk}/{app.targetSdk}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span
                      className={
                        app.latestBuildStatus === 'success'
                          ? 'text-emerald-400'
                          : app.latestBuildStatus === 'failed'
                            ? 'text-rose-400'
                            : 'text-amber-400'
                      }
                    >
                      {app.latestBuildStatus.toUpperCase()}
                    </span>
                  </div>

                  {alerts.length > 0 ? (
                    <div className="text-[11px] text-amber-400 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{alerts[0]}</span>
                    </div>
                  ) : null}
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => setWorkspaceAppId(app.appId)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-950 text-slate-200 border border-slate-800 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <Settings2 className="w-3.5 h-3.5 text-amber-400" />
                    {dict.manageWorkspaceBtn}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onCloneApp(app)}
                      title={dict.cloneFlowBtn}
                      className="p-1.5 text-slate-400 hover:text-slate-100 rounded-lg border border-slate-800 hover:bg-slate-800"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectAppForUpdate(app)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
                    >
                      {dict.updateFlowBtn}
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                <th className="py-3 px-4">{lang === 'bn' ? 'অ্যাপ ও পরিচয়' : 'Application'}</th>
                <th className="py-3 px-4">{lang === 'bn' ? 'ইঞ্জিন ও ক্যাটাগরি' : 'Engine & Folder'}</th>
                <th className="py-3 px-4 text-right">{lang === 'bn' ? 'ভার্সন' : 'Version'}</th>
                <th className="py-3 px-4 text-right">SDK</th>
                <th className="py-3 px-4">{lang === 'bn' ? 'স্ট্যাটাস' : 'Status'}</th>
                <th className="py-3 px-4 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-sm">
              {filteredApps.map((app) => (
                <tr key={app.appId} className="hover:bg-slate-800/40 transition-colors">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      {app.logoDataUrl ? (
                        <img
                          src={app.logoDataUrl}
                          alt={app.appName}
                          className="w-8 h-8 rounded-lg object-cover border border-white/10 shrink-0"
                        />
                      ) : (
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold text-slate-950 shrink-0"
                          style={{ backgroundColor: app.iconBgColor || '#F59E0B' }}
                        >
                          {app.iconText || app.appName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-medium text-slate-100 flex items-center gap-1.5 truncate">
                          {app.pinned ? <Pin className="w-3 h-3 text-amber-400 shrink-0" /> : null}
                          {app.archived ? <Archive className="w-3 h-3 text-slate-500 shrink-0" /> : null}
                          <span>{app.appName}</span>
                        </div>
                        <div className="text-xs text-slate-400 font-mono truncate">
                          {app.packageName}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-300 whitespace-nowrap">
                    {app.webEngine} <span className="text-slate-600">·</span> {app.category || 'general'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs text-slate-200 tabular-nums whitespace-nowrap">
                    v{app.versionName} ({app.versionCode})
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
                    {app.minSdk}/{app.targetSdk}
                  </td>
                  <td className="py-3 px-4 text-xs font-mono whitespace-nowrap">
                    <span
                      className={
                        app.latestBuildStatus === 'success'
                          ? 'text-emerald-400'
                          : app.latestBuildStatus === 'failed'
                            ? 'text-rose-400'
                            : 'text-amber-400'
                      }
                    >
                      {app.latestBuildStatus.toUpperCase()}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setWorkspaceAppId(app.appId)}
                        className="px-2.5 py-1.5 text-xs font-medium bg-slate-800 text-slate-100 rounded-lg hover:bg-slate-700"
                      >
                        {dict.manageWorkspaceBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectAppForUpdate(app)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400"
                      >
                        {dict.updateFlowBtn}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Developer Info & Support Strip */}
      <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-mono text-amber-400">{dict.devRole}</div>
          <div className="text-sm font-semibold text-slate-100">{dict.devName}</div>
          <p className="text-xs text-slate-400 max-w-2xl">{dict.devBio}</p>
        </div>
        <DonateButton lang={lang} size="sm" />
      </div>

      {workspaceApp ? (
        <AppWorkspaceModal
          lang={lang}
          app={workspaceApp}
          builds={builds}
          onClose={() => setWorkspaceAppId(null)}
          onUpdateApp={onSelectAppForUpdate}
          onCloneApp={onCloneApp}
        />
      ) : null}
    </div>
  );
}
