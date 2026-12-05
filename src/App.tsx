import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Boxes,
  GitBranch,
  History,
  KeyRound,
  Layers,
  LogOut,
  Menu,
  Plus,
  X,
} from 'lucide-react';
import { AppsOverview } from './components/AppsOverview.tsx';
import { BuildHistoryView } from './components/BuildHistoryView.tsx';
import { BuildStudio } from './components/BuildStudio.tsx';
import { DonateButton } from './components/DonateButton.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { GitHubConnectView } from './components/GitHubConnectView.tsx';
import { KeystoreVaultView } from './components/KeystoreVaultView.tsx';
import { LandingShowcase } from './components/LandingShowcase.tsx';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase.ts';
import { t } from './lib/i18n.ts';
import type {
  AppProject,
  BuildRecord,
  LanguageCode,
  RunnerCapabilities,
  UserProfile,
} from './lib/types.ts';

type ActiveTab = 'apps' | 'studio' | 'history' | 'keystore' | 'github';

function DashboardShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [lang, setLang] = useState<LanguageCode>('bn');
  const langRef = useRef<LanguageCode>(lang);
  langRef.current = lang;
  const [languageSelected, setLanguageSelected] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('apps');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [apps, setApps] = useState<AppProject[]>([]);
  const [builds, setBuilds] = useState<BuildRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [editingApp, setEditingApp] = useState<AppProject | null>(null);
  const [clonedApp, setClonedApp] = useState<AppProject | null>(null);
  const [authError, setAuthError] = useState<string>('');
  const [signingIn, setSigningIn] = useState(false);

  const [capabilities, setCapabilities] = useState<RunnerCapabilities>({
    keystoreMasterConfigured: false,
    mode: 'user-owned-github',
  });

  const dict = t(lang);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
      if (!fbUser) {
        setProfile(null);
        setApps([]);
        setBuilds([]);
        setDataLoading(false);
        return;
      }

      const userPath = `users/${fbUser.uid}`;
      try {
        const userRef = doc(db, 'users', fbUser.uid);
        const snap = await getDoc(userRef);
        const safeEmail = (fbUser.email || 'user@example.com').slice(0, 254);
        const safeDisplayName = (fbUser.displayName?.trim() || 'Developer').slice(0, 100);

        if (!snap.exists()) {
          const initialProfile: UserProfile = {
            uid: fbUser.uid,
            email: safeEmail,
            displayName: safeDisplayName,
            plan: 'unlimited',
            totalBuildsCount: 0,
            preferredLanguage: langRef.current,
            githubConnected: false,
            githubUsername: '',
            githubRepoName: 'AppForgeCloud',
            githubRepoVisibility: 'private',
            encryptedGithubPat: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, initialProfile);
        } else {
          const raw = snap.data() as Record<string, unknown>;
          const canonicalKeys = [
            'uid',
            'email',
            'displayName',
            'plan',
            'totalBuildsCount',
            'preferredLanguage',
            'githubConnected',
            'githubUsername',
            'githubRepoName',
            'githubRepoVisibility',
            'encryptedGithubPat',
            'createdAt',
            'updatedAt',
          ];
          const hasAllKeys = canonicalKeys.every((k) => k in raw);
          const hasOnlyKeys = Object.keys(raw).every((k) => canonicalKeys.includes(k));
          const hasValidCreatedAt =
            Boolean(raw.createdAt) &&
            typeof (raw.createdAt as { seconds?: unknown }).seconds === 'number';

          if (!hasAllKeys || !hasOnlyKeys || raw.plan !== 'unlimited' || !hasValidCreatedAt) {
            const migratedProfile: UserProfile = {
              uid: fbUser.uid,
              email:
                typeof raw.email === 'string' && raw.email.length >= 3 && raw.email.length <= 254
                  ? raw.email
                  : safeEmail,
              displayName:
                typeof raw.displayName === 'string' && raw.displayName.trim().length >= 1
                  ? raw.displayName.trim().slice(0, 100)
                  : safeDisplayName,
              plan: 'unlimited',
              totalBuildsCount:
                typeof raw.totalBuildsCount === 'number' && raw.totalBuildsCount >= 0
                  ? Math.floor(raw.totalBuildsCount)
                  : 0,
              preferredLanguage:
                raw.preferredLanguage === 'en' || raw.preferredLanguage === 'bn'
                  ? raw.preferredLanguage
                  : langRef.current,
              githubConnected: Boolean(raw.githubConnected),
              githubUsername:
                typeof raw.githubUsername === 'string' ? raw.githubUsername.slice(0, 100) : '',
              githubRepoName:
                typeof raw.githubRepoName === 'string' && raw.githubRepoName.trim()
                  ? raw.githubRepoName.trim().slice(0, 100)
                  : 'AppForgeCloud',
              githubRepoVisibility: raw.githubRepoVisibility === 'public' ? 'public' : 'private',
              encryptedGithubPat:
                typeof raw.encryptedGithubPat === 'string'
                  ? raw.encryptedGithubPat.slice(0, 4096)
                  : '',
              createdAt: hasValidCreatedAt ? raw.createdAt : serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            await setDoc(userRef, migratedProfile);
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, userPath);
      }

      try {
        const token = await fbUser.getIdToken();
        const res = await fetch('/api/runner/capabilities', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const cap = (await res.json()) as RunnerCapabilities;
          setCapabilities(cap);
        }
      } catch {
        // Ignore transient network errors
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    setDataLoading(true);
    const uid = user.uid;

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const p = snap.data() as UserProfile;
          setProfile(p);
          if (p.preferredLanguage === 'bn' || p.preferredLanguage === 'en') {
            setLang(p.preferredLanguage);
          }
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, `users/${uid}`)
    );

    const appsQuery = query(
      collection(db, 'apps'),
      where('ownerUid', '==', uid),
      limit(50)
    );
    const unsubApps = onSnapshot(
      appsQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as AppProject);
        list.sort((a, b) => {
          const ta = (a.updatedAt as { seconds?: number } | null)?.seconds ?? 0;
          const tb = (b.updatedAt as { seconds?: number } | null)?.seconds ?? 0;
          return tb - ta;
        });
        setApps(list);
        setDataLoading(false);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'apps')
    );

    const buildsQuery = query(
      collection(db, 'builds'),
      where('ownerUid', '==', uid),
      limit(50)
    );
    const unsubBuilds = onSnapshot(
      buildsQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as BuildRecord);
        list.sort((a, b) => {
          const ta = (a.createdAt as { seconds?: number } | null)?.seconds ?? 0;
          const tb = (b.createdAt as { seconds?: number } | null)?.seconds ?? 0;
          return tb - ta;
        });
        setBuilds(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'builds')
    );

    return () => {
      unsubProfile();
      unsubApps();
      unsubBuilds();
    };
  }, [authReady, user]);

  const handleToggleLanguage = async (nextLang: LanguageCode) => {
    setLang(nextLang);
    if (user && profile) {
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          preferredLanguage: nextLang,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    }
  };

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled or failed');
    } finally {
      setSigningIn(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0B1120] text-slate-300 flex items-center justify-center text-sm">
        Initializing AppForge Cloud...
      </div>
    );
  }

  if (!user) {
    return (
      <LandingShowcase
        lang={lang}
        languageSelected={languageSelected}
        signingIn={signingIn}
        authError={authError}
        onChooseLanguage={(nextLang) => {
          setLang(nextLang);
          setLanguageSelected(true);
        }}
        onSignIn={handleSignIn}
      />
    );
  }

  const navItems: Array<{ id: ActiveTab; label: string; icon: typeof Boxes }> = [
    { id: 'apps', label: dict.navApps, icon: Boxes },
    { id: 'studio', label: dict.navStudio, icon: Layers },
    { id: 'history', label: dict.navHistory, icon: History },
    { id: 'keystore', label: dict.navKeystore, icon: KeyRound },
    { id: 'github', label: dict.navGithub, icon: GitBranch },
  ];

  const activeLabel = navItems.find((n) => n.id === activeTab)?.label || dict.navApps;

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex">
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0F172A] border-r border-slate-800 flex flex-col justify-between transition-transform lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 space-y-6">
          <div className="flex items-center justify-between">
            <span className="text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap">
              {dict.brand}
            </span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 text-slate-400 hover:text-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-800 text-amber-400'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <DonateButton lang={lang} size="sm" fullWidth />

          <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => handleToggleLanguage('bn')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                lang === 'bn' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => handleToggleLanguage('en')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                lang === 'en' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              English
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-200 truncate">
                {profile?.displayName || user.displayName || 'Developer'}
              </div>
              <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={() => signOutUser()}
              title={dict.signOut}
              className="p-2 text-slate-400 hover:text-slate-100 rounded-lg border border-slate-800 hover:bg-slate-800 transition-colors shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="border-b border-slate-800 bg-[#0B1120] px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-400 hover:text-slate-100 rounded-lg border border-slate-800"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm text-slate-400 truncate">
              <span>{dict.brand}</span>
              <span className="mx-2 text-slate-600">/</span>
              <span className="text-slate-100 font-medium">{activeLabel}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingApp(null);
              setClonedApp(null);
              setActiveTab('studio');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            {dict.newAppBtn}
          </button>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'apps' ? (
            <AppsOverview
              lang={lang}
              profile={profile}
              apps={apps}
              builds={builds}
              loading={dataLoading}
              onCreateNew={() => {
                setEditingApp(null);
                setClonedApp(null);
                setActiveTab('studio');
              }}
              onSelectAppForUpdate={(app) => {
                setClonedApp(null);
                setEditingApp(app);
                setActiveTab('studio');
              }}
              onCloneApp={(app) => {
                setEditingApp(null);
                setClonedApp(app);
                setActiveTab('studio');
              }}
              onOpenGithubConnect={() => setActiveTab('github')}
            />
          ) : null}

          {activeTab === 'studio' ? (
            <BuildStudio
              lang={lang}
              profile={profile}
              editingApp={editingApp}
              clonedApp={clonedApp}
              onClearEditing={() => {
                setEditingApp(null);
                setClonedApp(null);
              }}
              onBuildDispatched={() => {
                setEditingApp(null);
                setClonedApp(null);
                setActiveTab('history');
              }}
              onOpenGithubConnect={() => setActiveTab('github')}
            />
          ) : null}

          {activeTab === 'history' ? (
            <BuildHistoryView
              lang={lang}
              profile={profile}
              apps={apps}
              builds={builds}
              loading={dataLoading}
            />
          ) : null}

          {activeTab === 'keystore' ? (
            <KeystoreVaultView lang={lang} apps={apps} />
          ) : null}

          {activeTab === 'github' ? (
            <GitHubConnectView lang={lang} profile={profile} capabilities={capabilities} />
          ) : null}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DashboardShell />
    </ErrorBoundary>
  );
}
