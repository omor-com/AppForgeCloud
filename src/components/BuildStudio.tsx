import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileArchive,
  GitBranch,
  Globe,
  ImagePlus,
  KeyRound,
  Lock,
  Rocket,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { doc, increment, serverTimestamp, writeBatch } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { t } from '../lib/i18n.ts';
import {
  evaluatePlayPolicy,
  generateStoreListingPackageZip,
  inspectSourceZip,
  resizeImageFileToDataUrl,
} from '../lib/preflight.ts';
import {
  MIN_SDK_OPTIONS,
  PERMISSION_CATALOG,
  PERMISSION_CATEGORIES,
  TARGET_SDK_OPTIONS,
  TEST_ADMOB_APP_ID,
} from '../lib/sdkRules.ts';
import type {
  AppProject,
  BuildOutputType,
  KeystoreMode,
  LanguageCode,
  OrientationMode,
  SourceMode,
  UserProfile,
  WebEngine,
  ZipInspectionReport,
} from '../lib/types.ts';
import { SigningKeyModal } from './SigningKeyModal.tsx';

interface BuildStudioProps {
  lang: LanguageCode;
  profile: UserProfile | null;
  editingApp: AppProject | null;
  clonedApp: AppProject | null;
  onClearEditing: () => void;
  onBuildDispatched: (buildId: string) => void;
  onOpenGithubConnect: () => void;
}

const ICON_COLORS = ['#F59E0B', '#10B981', '#3B82F6', '#EC4899', '#8B5CF6', '#EF4444'];
const SPLASH_COLORS = ['#0B1120', '#111827', '#1E293B', '#FFFFFF', '#064E3B', '#311042'];

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

export function BuildStudio({
  lang,
  profile,
  editingApp,
  clonedApp,
  onClearEditing,
  onBuildDispatched,
  onOpenGithubConnect,
}: BuildStudioProps) {
  const dict = t(lang);
  const isUpdateMode = Boolean(editingApp);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  const [appId, setAppId] = useState<string>(() => editingApp?.appId || makeSafeId('app'));
  const [appName, setAppName] = useState<string>(editingApp?.appName || '');
  const [packageName, setPackageName] = useState<string>(editingApp?.packageName || '');
  const [category, setCategory] = useState<string>(editingApp?.category || 'general');
  const [sourceMode, setSourceMode] = useState<SourceMode>(editingApp?.sourceMode || 'web-zip');
  const [webEngine, setWebEngine] = useState<WebEngine>(editingApp?.webEngine || 'capacitor');
  const [liveUrl, setLiveUrl] = useState<string>(editingApp?.liveUrl || '');
  const [versionCode, setVersionCode] = useState<number>(
    editingApp ? editingApp.versionCode + 1 : 1
  );
  const [versionName, setVersionName] = useState<string>(
    editingApp ? `${editingApp.versionName}` : '1.0.0'
  );
  const [minSdk, setMinSdk] = useState<number>(editingApp?.minSdk || 24);
  const [targetSdk, setTargetSdk] = useState<number>(editingApp?.targetSdk || 35);
  const [compileSdk, setCompileSdk] = useState<number>(editingApp?.compileSdk || 35);
  const [orientation, setOrientation] = useState<OrientationMode>(
    editingApp?.orientation || 'portrait'
  );
  const [fullscreen, setFullscreen] = useState<boolean>(editingApp?.fullscreen ?? false);
  const [deepLinkDomain, setDeepLinkDomain] = useState<string>(editingApp?.deepLinkDomain || '');
  const [customUrlScheme, setCustomUrlScheme] = useState<string>(editingApp?.customUrlScheme || '');
  const [statusBarColor, setStatusBarColor] = useState<string>(
    editingApp?.statusBarColor || '#0B1120'
  );
  const [progressBarColor, setProgressBarColor] = useState<string>(
    editingApp?.progressBarColor || '#F59E0B'
  );
  const [enablePullToRefresh, setEnablePullToRefresh] = useState<boolean>(
    editingApp?.enablePullToRefresh ?? true
  );
  const [enableOfflineFallback, setEnableOfflineFallback] = useState<boolean>(
    editingApp?.enableOfflineFallback ?? true
  );
  const [offlineTitle, setOfflineTitle] = useState<string>(editingApp?.offlineTitle || '');
  const [offlineMessage, setOfflineMessage] = useState<string>(editingApp?.offlineMessage || '');
  const [enableFileUploads, setEnableFileUploads] = useState<boolean>(
    editingApp?.enableFileUploads ?? true
  );
  const [enableInAppUpdate, setEnableInAppUpdate] = useState<boolean>(
    editingApp?.enableInAppUpdate ?? false
  );
  const [enableBiometricLock, setEnableBiometricLock] = useState<boolean>(
    editingApp?.enableBiometricLock ?? false
  );
  const [permissions, setPermissions] = useState<string[]>(
    editingApp?.permissions || ['INTERNET', 'ACCESS_NETWORK_STATE']
  );
  const [permSearch, setPermSearch] = useState('');

  // AdMob
  const [admobAppId, setAdmobAppId] = useState<string>(editingApp?.admobAppId || '');
  const [admobBannerId, setAdmobBannerId] = useState<string>(editingApp?.admobBannerId || '');
  const [admobInterstitialId, setAdmobInterstitialId] = useState<string>(
    editingApp?.admobInterstitialId || ''
  );
  const [enableTestAds, setEnableTestAds] = useState<boolean>(editingApp?.enableTestAds ?? true);

  const [buildOutputs, setBuildOutputs] = useState<BuildOutputType[]>(
    editingApp?.buildOutputs || ['apk', 'aab', 'listing']
  );

  // Branding & Logo
  const [iconBgColor, setIconBgColor] = useState<string>(editingApp?.iconBgColor || '#F59E0B');
  const [iconText, setIconText] = useState<string>(editingApp?.iconText || 'AF');
  const [splashBgColor, setSplashBgColor] = useState<string>(
    editingApp?.splashBgColor || '#0B1120'
  );
  const [logoDataUrl, setLogoDataUrl] = useState<string>(editingApp?.logoDataUrl || '');

  // Keystore (immutable after creation)
  const [keystoreMode, setKeystoreMode] = useState<KeystoreMode>(
    editingApp?.keystoreMode || 'auto'
  );
  const [keystoreAlias, setKeystoreAlias] = useState<string>(editingApp?.keystoreAlias || '');
  const [keystoreSha1, setKeystoreSha1] = useState<string>(editingApp?.keystoreSha1 || '');
  const [keystoreSha256, setKeystoreSha256] = useState<string>(editingApp?.keystoreSha256 || '');
  const [encryptedKeystore, setEncryptedKeystore] = useState<string>(
    editingApp?.encryptedKeystore || ''
  );
  const [releaseNotes, setReleaseNotes] = useState('');
  const [generatingKeystore, setGeneratingKeystore] = useState(false);

  // Custom Keystore upload inputs
  const [customKsFile, setCustomKsFile] = useState<File | null>(null);
  const [customKsFormat, setCustomKsFormat] = useState<'p12' | 'jks'>('p12');
  const [customKsAlias, setCustomKsAlias] = useState('');
  const [customKsStorePass, setCustomKsStorePass] = useState('');
  const [customKsKeyPass, setCustomKsKeyPass] = useState('');
  const [showKeyModal, setShowKeyModal] = useState(false);

  // Source ZIP & live URL checks
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [zipReport, setZipReport] = useState<ZipInspectionReport | null>(null);
  const [urlProbeResult, setUrlProbeResult] = useState<{
    valid: boolean;
    reachable?: boolean;
    assetLinksJson?: string;
    error?: string;
  } | null>(null);
  const [verifyingUrl, setVerifyingUrl] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [downloadingListing, setDownloadingListing] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const sourceApp = editingApp || clonedApp;
    if (!sourceApp) return;

    const isClone = Boolean(clonedApp && !editingApp);
    setAppId(isClone ? makeSafeId('app') : sourceApp.appId);
    setAppName(isClone ? `${sourceApp.appName} Copy`.slice(0, 56) : sourceApp.appName);
    setPackageName(isClone ? `${sourceApp.packageName}copy`.slice(0, 110) : sourceApp.packageName);
    setCategory(sourceApp.category || 'general');
    setSourceMode(sourceApp.sourceMode);
    setWebEngine(sourceApp.webEngine);
    setLiveUrl(sourceApp.liveUrl);
    setVersionCode(isClone ? 1 : sourceApp.versionCode + 1);
    setVersionName(isClone ? '1.0.0' : sourceApp.versionName);
    setMinSdk(sourceApp.minSdk);
    setTargetSdk(sourceApp.targetSdk);
    setCompileSdk(sourceApp.compileSdk);
    setOrientation(sourceApp.orientation);
    setFullscreen(sourceApp.fullscreen);
    setDeepLinkDomain(sourceApp.deepLinkDomain || '');
    setCustomUrlScheme(sourceApp.customUrlScheme || '');
    setStatusBarColor(sourceApp.statusBarColor || '#0B1120');
    setProgressBarColor(sourceApp.progressBarColor || '#F59E0B');
    setEnablePullToRefresh(sourceApp.enablePullToRefresh ?? true);
    setEnableOfflineFallback(sourceApp.enableOfflineFallback ?? true);
    setOfflineTitle(sourceApp.offlineTitle || '');
    setOfflineMessage(sourceApp.offlineMessage || '');
    setEnableFileUploads(sourceApp.enableFileUploads ?? true);
    setEnableInAppUpdate(sourceApp.enableInAppUpdate ?? false);
    setEnableBiometricLock(sourceApp.enableBiometricLock ?? false);
    setPermissions(sourceApp.permissions);
    setAdmobAppId(sourceApp.admobAppId);
    setAdmobBannerId(sourceApp.admobBannerId || '');
    setAdmobInterstitialId(sourceApp.admobInterstitialId || '');
    setEnableTestAds(sourceApp.enableTestAds);
    setBuildOutputs(sourceApp.buildOutputs);
    setIconBgColor(sourceApp.iconBgColor);
    setIconText(sourceApp.iconText);
    setSplashBgColor(sourceApp.splashBgColor || '#0B1120');
    setLogoDataUrl(sourceApp.logoDataUrl || '');

    if (isClone) {
      setKeystoreMode('auto');
      setKeystoreAlias('');
      setKeystoreSha1('');
      setKeystoreSha256('');
      setEncryptedKeystore('');
    } else {
      setKeystoreMode(sourceApp.keystoreMode || 'auto');
      setKeystoreAlias(sourceApp.keystoreAlias);
      setKeystoreSha1(sourceApp.keystoreSha1 || '');
      setKeystoreSha256(sourceApp.keystoreSha256);
      setEncryptedKeystore(sourceApp.encryptedKeystore);
    }

    setReleaseNotes('');
    setZipFile(null);
    setZipReport(null);
    setUrlProbeResult(null);
    setBannerMsg(null);
    setStep(1);
  }, [editingApp, clonedApp]);

  const handleModeChange = (mode: SourceMode) => {
    setSourceMode(mode);
    if (mode === 'web-zip') setWebEngine('capacitor');
    else if (mode === 'live-url') setWebEngine('twa');
    else if (mode === 'cross-platform') setWebEngine('flutter');
    else setWebEngine('gradle');
  };

  const handleZipPicked = async (file: File | null) => {
    if (!file) return;
    setZipFile(file);
    setBannerMsg(null);
    try {
      const report = await inspectSourceZip(file);
      setZipReport(report);
      if (report.detectedKind === 'flutter') {
        setSourceMode('cross-platform');
        setWebEngine('flutter');
      } else if (report.detectedKind === 'react-native') {
        setSourceMode('cross-platform');
        setWebEngine('react-native');
      } else if (report.detectedKind === 'cordova') {
        setSourceMode('cross-platform');
        setWebEngine('cordova');
      } else if (report.detectedKind === 'capacitor') {
        setSourceMode('web-zip');
        setWebEngine('capacitor');
      } else if (report.detectedKind === 'gradle-android') {
        setSourceMode('native-flutter');
        setWebEngine('gradle');
      } else if (
        report.detectedKind === 'web-react-vite' ||
        report.detectedKind === 'web-static' ||
        report.detectedKind === 'web-spa'
      ) {
        setSourceMode('web-zip');
      }
      if (report.detectedSdkHint && report.detectedSdkHint >= targetSdk) {
        setCompileSdk(Math.min(36, report.detectedSdkHint));
      }
    } catch (err) {
      setBannerMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not inspect ZIP archive',
      });
    }
  };

  const handleLogoPicked = async (file: File | null) => {
    if (!file) return;
    setBannerMsg(null);
    try {
      const resized = await resizeImageFileToDataUrl(file, 192);
      setLogoDataUrl(resized);
    } catch (err) {
      setBannerMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to process logo image',
      });
    }
  };

  const handleGenerateKeystore = async () => {
    if (isUpdateMode) return;
    if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(packageName.trim())) {
      setBannerMsg({
        type: 'err',
        text:
          lang === 'bn'
            ? 'ধাপ ৩-এ সঠিক Package Name লিখুন (যেমন com.yourname.app)'
            : 'Enter a valid Package Name in Step 3 first (e.g. com.yourname.app)',
      });
      return;
    }
    setGeneratingKeystore(true);
    setBannerMsg(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/keystore/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          packageName: packageName.trim(),
          appName: appName.trim() || 'AppForge App',
          alias: 'release-key',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Keystore generation failed');
      setKeystoreMode('auto');
      setKeystoreAlias(data.alias);
      setKeystoreSha1(data.sha1);
      setKeystoreSha256(data.sha256);
      setEncryptedKeystore(data.encryptedKeystore);
      setBannerMsg({
        type: 'ok',
        text:
          lang === 'bn'
            ? 'নতুন RSA-2048 Keystore তৈরি ও এনক্রিপ্ট করা হয়েছে!'
            : 'RSA-2048 signing keystore generated and encrypted.',
      });
    } catch (err) {
      setBannerMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Keystore generation error',
      });
    } finally {
      setGeneratingKeystore(false);
    }
  };

  const handleImportCustomKeystore = async () => {
    if (isUpdateMode) return;
    if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(packageName.trim())) {
      setBannerMsg({
        type: 'err',
        text:
          lang === 'bn'
            ? 'ধাপ ৩-এ সঠিক Package Name লিখুন (যেমন com.yourname.app)'
            : 'Enter a valid Package Name in Step 3 first.',
      });
      return;
    }
    if (!customKsFile || !customKsAlias.trim() || !customKsStorePass) {
      setBannerMsg({
        type: 'err',
        text:
          lang === 'bn'
            ? 'কাস্টম .p12/.jks ফাইল, Alias ও Store Password সবগুলো পূরণ করুন।'
            : 'Keystore file, alias, and store password are all required.',
      });
      return;
    }
    setGeneratingKeystore(true);
    setBannerMsg(null);
    try {
      const buf = await customKsFile.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      const keystoreBase64 = btoa(binary);

      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/keystore/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          packageName: packageName.trim(),
          format: customKsFormat,
          alias: customKsAlias.trim(),
          storePassword: customKsStorePass,
          keyPassword: customKsKeyPass || customKsStorePass,
          keystoreBase64,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Keystore import failed');
      setKeystoreMode('custom');
      setKeystoreAlias(data.alias);
      setKeystoreSha1(data.sha1);
      setKeystoreSha256(data.sha256);
      setEncryptedKeystore(data.encryptedKeystore);
      setBannerMsg({
        type: 'ok',
        text:
          lang === 'bn'
            ? 'আপনার নিজস্ব Keystore যাচাই ও এনক্রিপ্ট করা হয়েছে!'
            : 'Custom keystore verified and encrypted.',
      });
    } catch (err) {
      setBannerMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Custom keystore import error',
      });
    } finally {
      setGeneratingKeystore(false);
    }
  };

  const handleVerifyLiveUrl = async () => {
    setVerifyingUrl(true);
    setUrlProbeResult(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/validate/live-url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          liveUrl: liveUrl.trim(),
          packageName: packageName.trim(),
          sha256: keystoreSha256,
        }),
      });
      const data = await res.json();
      setUrlProbeResult(data);
    } catch (err) {
      setUrlProbeResult({
        valid: false,
        error: err instanceof Error ? err.message : 'URL validation failed',
      });
    } finally {
      setVerifyingUrl(false);
    }
  };

  const handleDownloadListingZip = async () => {
    setDownloadingListing(true);
    try {
      const blob = await generateStoreListingPackageZip({
        appId,
        appName: appName.trim() || 'My App',
        packageName: packageName.trim() || 'com.example.app',
        versionCode,
        versionName,
        minSdk,
        targetSdk,
        compileSdk,
        sourceMode,
        webEngine,
        liveUrl,
        orientation,
        fullscreen,
        permissions,
        admobAppId,
        enableTestAds,
        iconBgColor,
        iconText,
        splashBgColor,
        logoDataUrl,
        keystoreSha256,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${packageName.trim() || 'appforge'}-listing-icons.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingListing(false);
    }
  };

  const policyChecks = useMemo(
    () =>
      evaluatePlayPolicy({
        packageName: packageName.trim(),
        sourceMode,
        webEngine,
        liveUrl: liveUrl.trim(),
        deepLinkDomain: deepLinkDomain.trim(),
        minSdk,
        targetSdk,
        compileSdk,
        admobAppId: admobAppId.trim(),
        admobBannerId: admobBannerId.trim(),
        admobInterstitialId: admobInterstitialId.trim(),
        enableTestAds,
        permissions,
        hasKeystore: Boolean(encryptedKeystore),
        zipReport,
      }),
    [
      packageName,
      sourceMode,
      webEngine,
      liveUrl,
      deepLinkDomain,
      minSdk,
      targetSdk,
      compileSdk,
      admobAppId,
      admobBannerId,
      admobInterstitialId,
      enableTestAds,
      permissions,
      encryptedKeystore,
      zipReport,
    ]
  );

  const policyHasFail = policyChecks.some((c) => c.status === 'fail');
  const policyHasWarn = policyChecks.some((c) => c.status === 'warn');
  const overallPolicyScore = policyHasFail ? 'fail' : policyHasWarn ? 'warn' : 'pass';

  const minSdkInfo = MIN_SDK_OPTIONS.find((o) => o.api === minSdk);
  const targetSdkInfo = TARGET_SDK_OPTIONS.find((o) => o.api === targetSdk);

  const togglePermission = (permId: string) => {
    setPermissions((prev) => {
      if (prev.includes(permId)) {
        const next = prev.filter((p) => p !== permId);
        return next.length ? next : ['INTERNET'];
      }
      return [...prev, permId];
    });
  };

  const applyPermissionPreset = (preset: 'basic' | 'media-gps' | 'all-safe') => {
    if (preset === 'basic') {
      setPermissions(['INTERNET', 'ACCESS_NETWORK_STATE', 'POST_NOTIFICATIONS']);
    } else if (preset === 'media-gps') {
      setPermissions([
        'INTERNET',
        'ACCESS_NETWORK_STATE',
        'CAMERA',
        'READ_MEDIA_IMAGES',
        'READ_EXTERNAL_STORAGE',
        'WRITE_EXTERNAL_STORAGE',
        'ACCESS_FINE_LOCATION',
        'POST_NOTIFICATIONS',
      ]);
    } else {
      setPermissions(
        PERMISSION_CATALOG.filter((p) => p.risk !== 'restricted').map((p) => p.id)
      );
    }
  };

  const toggleOutput = (out: BuildOutputType) => {
    setBuildOutputs((prev) => {
      if (prev.includes(out)) {
        const next = prev.filter((o) => o !== out);
        return next.length ? next : ['apk'];
      }
      return [...prev, out];
    });
  };

  const handleLaunchBuild = async () => {
    const uid = auth.currentUser?.uid;
    if (!uid || !profile) return;

    if (!appName.trim()) {
      setBannerMsg({
        type: 'err',
        text: lang === 'bn' ? 'ধাপ ২-এ অ্যাপের নাম লিখুন।' : 'Please enter an app name in Step 2.',
      });
      setStep(2);
      return;
    }

    if (!encryptedKeystore || !keystoreSha256 || !keystoreSha1) {
      setBannerMsg({
        type: 'err',
        text:
          lang === 'bn'
            ? 'আগে Signing Keystore তৈরি বা আপলোড করুন।'
            : 'Please generate or import a signing keystore first.',
      });
      return;
    }

    if (editingApp && versionCode < editingApp.versionCode) {
      setBannerMsg({
        type: 'err',
        text:
          lang === 'bn'
            ? `Version Code অবশ্যই ${editingApp.versionCode} বা তার বেশি হতে হবে।`
            : `Version Code must be >= ${editingApp.versionCode}.`,
      });
      setStep(3);
      return;
    }

    if (policyHasFail) {
      setBannerMsg({
        type: 'err',
        text:
          lang === 'bn'
            ? 'Play Policy যাচাইয়ে ত্রুটি আছে—নিচের লাল আইটেমগুলো ঠিক করুন।'
            : 'Please resolve blocking Play Policy errors before launching.',
      });
      return;
    }

    setSubmitting(true);
    setBannerMsg(null);

    const buildId = makeSafeId('bld');
    try {
      let zipBase64 = '';
      if (zipFile && sourceMode !== 'live-url') {
        const buf = await zipFile.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
        }
        zipBase64 = btoa(binary);
      }

      const repoName = profile.githubRepoName || 'AppForgeCloud';
      const token = await auth.currentUser!.getIdToken();
      const dispatchRes = await fetch('/api/builds/dispatch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          appId,
          buildId,
          packageName: packageName.trim(),
          appName: appName.trim().slice(0, 60),
          sourceMode,
          webEngine,
          liveUrl: liveUrl.trim().slice(0, 500),
          minSdk,
          targetSdk,
          compileSdk: Math.max(compileSdk, targetSdk),
          versionCode,
          versionName: (versionName.trim() || '1.0.0').slice(0, 32),
          orientation,
          fullscreen,
          deepLinkDomain: deepLinkDomain.trim().slice(0, 200),
          customUrlScheme: customUrlScheme.trim().slice(0, 40),
          statusBarColor: (statusBarColor.trim() || '#0B1120').slice(0, 16),
          progressBarColor: (progressBarColor.trim() || '#F59E0B').slice(0, 16),
          enablePullToRefresh,
          enableOfflineFallback,
          offlineTitle: offlineTitle.trim().slice(0, 80),
          offlineMessage: offlineMessage.trim().slice(0, 200),
          enableFileUploads,
          enableInAppUpdate,
          enableBiometricLock,
          permissions,
          admobAppId: admobAppId.trim().slice(0, 80),
          admobBannerId: admobBannerId.trim().slice(0, 80),
          admobInterstitialId: admobInterstitialId.trim().slice(0, 80),
          enableTestAds,
          buildOutputs,
          iconBgColor: iconBgColor.slice(0, 16),
          iconText: (iconText.trim() || appName.slice(0, 2) || 'AF').toUpperCase().slice(0, 8),
          splashBgColor: splashBgColor.slice(0, 16),
          logoDataUrl,
          keystoreSha1,
          keystoreSha256,
          encryptedKeystore,
          zipBase64,
          releaseNotes: releaseNotes.trim().slice(0, 480),
          encryptedGithubPat: profile.encryptedGithubPat || '',
          githubUsername: profile.githubUsername || '',
          githubRepoName: repoName,
          githubRepoVisibility: profile.githubRepoVisibility || 'private',
        }),
      });

      const dispatchData = await dispatchRes.json();
      if (!dispatchRes.ok) {
        throw new Error(dispatchData.error || 'Dispatch error');
      }

      const mode: 'github-actions' | 'preflight-local' =
        dispatchData.mode === 'github-actions' ? 'github-actions' : 'preflight-local';

      const policySummary = policyChecks
        .map((c) => `${c.status.toUpperCase()}: ${lang === 'bn' ? c.titleBn : c.titleEn}`)
        .join(' | ')
        .slice(0, 480);

      const cleanIconText = (iconText.trim() || appName.slice(0, 2) || 'AF')
        .toUpperCase()
        .slice(0, 8);

      const batch = writeBatch(db);
      const appRef = doc(db, 'apps', appId);
      const appPayload = {
        appId,
        ownerUid: uid,
        packageName: packageName.trim(),
        sourceMode,
        webEngine,
        appName: appName.trim().slice(0, 60),
        liveUrl: liveUrl.trim().slice(0, 500),
        versionCode,
        versionName: (versionName.trim() || '1.0.0').slice(0, 32),
        minSdk,
        targetSdk,
        compileSdk: Math.max(compileSdk, targetSdk),
        orientation,
        fullscreen,
        deepLinkDomain: deepLinkDomain.trim().slice(0, 200),
        enablePullToRefresh,
        enableOfflineFallback,
        enableFileUploads,
        permissions,
        admobAppId: admobAppId.trim().slice(0, 80),
        admobBannerId: admobBannerId.trim().slice(0, 80),
        admobInterstitialId: admobInterstitialId.trim().slice(0, 80),
        enableTestAds,
        buildOutputs,
        iconBgColor: iconBgColor.slice(0, 16),
        iconText: cleanIconText,
        splashBgColor: splashBgColor.slice(0, 16),
        logoDataUrl,
        keystoreMode,
        keystoreAlias,
        keystoreSha1,
        keystoreSha256,
        encryptedKeystore,
        latestBuildStatus: mode === 'github-actions' ? ('queued' as const) : ('success' as const),
        category: category.slice(0, 32) || 'general',
        pinned: editingApp?.pinned ?? false,
        archived: editingApp?.archived ?? false,
        customUrlScheme: customUrlScheme.trim().slice(0, 40),
        statusBarColor: (statusBarColor.trim() || '#0B1120').slice(0, 16),
        progressBarColor: (progressBarColor.trim() || '#F59E0B').slice(0, 16),
        offlineTitle: offlineTitle.trim().slice(0, 80),
        offlineMessage: offlineMessage.trim().slice(0, 200),
        enableInAppUpdate,
        enableBiometricLock,
        updatedAt: serverTimestamp(),
      };

      if (isUpdateMode) {
        batch.update(appRef, {
          sourceMode: appPayload.sourceMode,
          webEngine: appPayload.webEngine,
          appName: appPayload.appName,
          liveUrl: appPayload.liveUrl,
          versionCode: appPayload.versionCode,
          versionName: appPayload.versionName,
          minSdk: appPayload.minSdk,
          targetSdk: appPayload.targetSdk,
          compileSdk: appPayload.compileSdk,
          orientation: appPayload.orientation,
          fullscreen: appPayload.fullscreen,
          deepLinkDomain: appPayload.deepLinkDomain,
          enablePullToRefresh: appPayload.enablePullToRefresh,
          enableOfflineFallback: appPayload.enableOfflineFallback,
          enableFileUploads: appPayload.enableFileUploads,
          permissions: appPayload.permissions,
          admobAppId: appPayload.admobAppId,
          admobBannerId: appPayload.admobBannerId,
          admobInterstitialId: appPayload.admobInterstitialId,
          enableTestAds: appPayload.enableTestAds,
          buildOutputs: appPayload.buildOutputs,
          iconBgColor: appPayload.iconBgColor,
          iconText: appPayload.iconText,
          splashBgColor: appPayload.splashBgColor,
          logoDataUrl: appPayload.logoDataUrl,
          latestBuildStatus: appPayload.latestBuildStatus,
          category: appPayload.category,
          customUrlScheme: appPayload.customUrlScheme,
          statusBarColor: appPayload.statusBarColor,
          progressBarColor: appPayload.progressBarColor,
          offlineTitle: appPayload.offlineTitle,
          offlineMessage: appPayload.offlineMessage,
          enableInAppUpdate: appPayload.enableInAppUpdate,
          enableBiometricLock: appPayload.enableBiometricLock,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(appRef, {
          ...appPayload,
          createdAt: serverTimestamp(),
        });
      }

      const buildRef = doc(db, 'builds', buildId);
      batch.set(buildRef, {
        buildId,
        appId,
        ownerUid: uid,
        packageName: packageName.trim(),
        appName: appPayload.appName,
        versionCode,
        versionName: appPayload.versionName,
        minSdk,
        targetSdk,
        compileSdk: Math.max(compileSdk, targetSdk),
        sourceMode,
        webEngine,
        status: mode === 'github-actions' ? 'queued' : 'success',
        githubRunId: dispatchData.githubRunId || 0,
        githubRunUrl: dispatchData.githubRunUrl || '',
        githubRepoUrl: dispatchData.githubRepoUrl || '',
        keystoreSha1,
        keystoreSha256,
        apkUrl: '',
        aabUrl: '',
        listingUrl: '',
        policyScore: overallPolicyScore,
        policySummary,
        diagnosisSummary:
          mode === 'preflight-local'
            ? lang === 'bn'
              ? 'প্রিফ্লাইট ও Keystore ভেরিফিকেশন সম্পন্ন। GitHub কানেক্ট ট্যাবে আপনার Classic PAT যুক্ত করলে প্রথম বিল্ডেই AppForgeCloud রিপো তৈরি হয়ে APK/AAB কম্পাইল হবে।'
              : 'Preflight & Keystore verified. Connect your GitHub Classic PAT to lazily create your private AppForgeCloud repo and compile APK/AAB.'
            : dispatchData.repoCreatedNow
              ? lang === 'bn'
                ? 'প্রথম বিল্ড উপলক্ষে আপনার GitHub-এ প্রাইভেট AppForgeCloud রিপো ও README.md তৈরি হয়ে বিল্ড শুরু হয়েছে!'
                : 'Private AppForgeCloud repo & README.md provisioned automatically on first build!'
              : '',
        releaseNotes: releaseNotes.trim().slice(0, 480),
        dispatchMode: mode,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const userRef = doc(db, 'users', uid);
      batch.update(userRef, {
        totalBuildsCount: increment(1),
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.WRITE, `builds/${buildId}`);
      }

      onBuildDispatched(buildId);
    } catch (err) {
      setBannerMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Build submission failed',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const stepItems: Array<{ id: 1 | 2 | 3 | 4; label: string }> = [
    { id: 1, label: dict.step1Title },
    { id: 2, label: dict.step2Title },
    { id: 3, label: dict.step3Title },
    { id: 4, label: dict.step4Title },
  ];

  const permQuery = permSearch.trim().toLowerCase();

  return (
    <div className="space-y-6">
      {isUpdateMode ? (
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#111827] border border-amber-500/40 rounded-xl px-5 py-3.5">
          <div className="text-sm text-slate-200">
            <span className="font-semibold text-amber-400">
              {lang === 'bn' ? 'আপডেট মোড:' : 'Update Mode:'}
            </span>{' '}
            {editingApp?.appName}{' '}
            <span className="text-slate-500 font-mono">· {editingApp?.packageName}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              onClearEditing();
              setAppId(makeSafeId('app'));
              setAppName('');
              setPackageName('');
              setVersionCode(1);
              setLogoDataUrl('');
              setKeystoreAlias('');
              setKeystoreSha1('');
              setKeystoreSha256('');
              setEncryptedKeystore('');
              setStep(1);
            }}
            className="text-xs text-slate-300 hover:text-white px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {lang === 'bn' ? 'নতুন অ্যাপ হিসেবে শুরু করুন' : 'Switch to New App'}
          </button>
        </div>
      ) : clonedApp ? (
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#111827] border border-slate-700 rounded-xl px-5 py-3.5">
          <div className="text-sm text-slate-200">
            <span className="font-semibold text-amber-400">
              {lang === 'bn' ? 'ক্লোন টেমপ্লেট:' : 'Cloned Template:'}
            </span>{' '}
            {clonedApp.appName}{' '}
            <span className="text-xs text-slate-400">
              {lang === 'bn'
                ? '— নতুন Package Name ও Keystore সেট করুন'
                : '— choose a unique Package Name and new Keystore'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onClearEditing()}
            className="text-xs text-slate-300 hover:text-white px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800"
          >
            {lang === 'bn' ? 'পরিষ্কার করুন' : 'Clear'}
          </button>
        </div>
      ) : null}

      {/* 4-Step Wizard Navigation */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {stepItems.map((item) => {
          const active = step === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setStep(item.id)}
              className={`px-4 py-3 text-left rounded-xl border text-xs font-semibold transition-colors ${
                active
                  ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                  : 'bg-[#111827] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {bannerMsg ? (
        <div
          className={`p-4 rounded-xl border text-sm flex items-center gap-3 ${
            bannerMsg.type === 'ok'
              ? 'bg-emerald-950/30 border-emerald-800 text-emerald-300'
              : 'bg-rose-950/30 border-rose-800 text-rose-300'
          }`}
        >
          {bannerMsg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{bannerMsg.text}</span>
        </div>
      ) : null}

      {/* STEP 1: SOURCE & ZIP DOCTOR */}
      {step === 1 ? (
        <section className="bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-6">
          <div className="space-y-3">
            <label className="block text-xs font-medium text-slate-300">
              {lang === 'bn' ? 'প্রজেক্টের ধরন নির্বাচন করুন' : 'Choose App Source Type'}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(
                [
                  ['web-zip', dict.modeWebZip],
                  ['live-url', dict.modeLiveUrl],
                  ['cross-platform', dict.modeCrossPlatform],
                  ['native-flutter', dict.modeNativeFlutter],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => handleModeChange(mode)}
                  className={`px-4 py-3 text-xs font-medium rounded-lg border text-left transition-colors ${
                    sourceMode === mode
                      ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {dict.engineLabel}
              </label>
              <select
                value={webEngine}
                onChange={(e) => setWebEngine(e.target.value as WebEngine)}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
              >
                {sourceMode === 'web-zip' ? (
                  <>
                    <option value="capacitor">Capacitor / Auto Vite Build (Recommended)</option>
                    <option value="webview">Smart WebView (AdMob + Offline + Upload Bridge)</option>
                  </>
                ) : sourceMode === 'live-url' ? (
                  <>
                    <option value="twa">TWA (Trusted Web Activity · Fullscreen Chrome)</option>
                    <option value="webview">Smart WebView (AdMob + Pull-to-Refresh + Offline)</option>
                  </>
                ) : sourceMode === 'cross-platform' ? (
                  <>
                    <option value="flutter">Flutter (Auto-Detect SDK & pubspec.yaml)</option>
                    <option value="capacitor">Capacitor Project ZIP</option>
                    <option value="cordova">Cordova Project ZIP</option>
                    <option value="react-native">React Native Project ZIP</option>
                  </>
                ) : (
                  <>
                    <option value="gradle">Native Android (Gradle / Java / Kotlin Self-Heal)</option>
                    <option value="flutter">Flutter Android Hybrid</option>
                  </>
                )}
              </select>
            </div>
          </div>

          {sourceMode === 'live-url' ? (
            <div className="space-y-3 pt-2 border-t border-slate-800/80">
              <label className="block text-xs font-medium text-slate-300">
                {dict.liveUrlLabel}
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={liveUrl}
                  onChange={(e) => setLiveUrl(e.target.value)}
                  placeholder="https://yourdomain.com"
                  className="flex-1 px-3.5 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  disabled={verifyingUrl || !liveUrl.trim()}
                  onClick={handleVerifyLiveUrl}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-slate-800 text-slate-100 border border-slate-700 rounded-lg hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
                >
                  <Globe className="w-3.5 h-3.5" />
                  {verifyingUrl ? '...' : dict.verifyUrlBtn}
                </button>
              </div>
              {urlProbeResult ? (
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-3.5 text-xs space-y-2">
                  <div className={urlProbeResult.valid ? 'text-emerald-400' : 'text-rose-400'}>
                    {urlProbeResult.valid
                      ? urlProbeResult.reachable
                        ? 'HTTPS Valid & Reachable'
                        : 'HTTPS Valid (HEAD probe blocked or timed out)'
                      : urlProbeResult.error}
                  </div>
                  {urlProbeResult.assetLinksJson ? (
                    <pre className="font-mono text-[11px] text-slate-300 overflow-x-auto p-2 bg-[#0B1120] rounded border border-slate-800">
                      {urlProbeResult.assetLinksJson}
                    </pre>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3 pt-2 border-t border-slate-800/80">
              <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-slate-700 hover:border-amber-500 bg-slate-950 rounded-xl p-8 cursor-pointer transition-colors">
                <FileArchive className="w-7 h-7 text-amber-400" />
                <span className="text-sm font-medium text-slate-200 text-center">
                  {zipFile
                    ? `${zipFile.name} (${(zipFile.size / 1024).toFixed(1)} KB)`
                    : dict.dropZipTitle}
                </span>
                <span className="text-xs text-slate-500 text-center">{dict.dropZipHint}</span>
                <input
                  type="file"
                  accept=".zip"
                  className="hidden"
                  onChange={(e) => handleZipPicked(e.target.files?.[0] || null)}
                />
              </label>

              {zipReport ? (
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 text-xs space-y-2.5">
                  <div className="flex flex-wrap items-center gap-3 text-slate-300 font-mono">
                    <span>Detected: {zipReport.detectedKind}</span>
                    <span className="text-slate-600">·</span>
                    <span>Files: {zipReport.totalFiles}</span>
                    {zipReport.detectedAgpVersion ? (
                      <>
                        <span className="text-slate-600">·</span>
                        <span>AGP: {zipReport.detectedAgpVersion}</span>
                      </>
                    ) : null}
                  </div>

                  {zipReport.autoFixes.length > 0 ? (
                    <div className="space-y-1 pt-1 border-t border-slate-800">
                      <div className="text-[11px] font-medium text-amber-400">
                        {lang === 'bn' ? 'ZIP ডক্টর অটো-হিল তালিকা:' : 'ZIP Doctor Auto-Heal Plan:'}
                      </div>
                      {zipReport.autoFixes.map((fix, i) => (
                        <div key={i} className="flex items-start gap-2 text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{lang === 'bn' ? fix.bn : fix.en}</span>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {zipReport.issues.map((issue, idx) => (
                    <div
                      key={idx}
                      className={
                        issue.level === 'error'
                          ? 'text-rose-400'
                          : issue.level === 'warn'
                            ? 'text-amber-400'
                            : 'text-slate-300'
                      }
                    >
                      {lang === 'bn' ? issue.bn : issue.en}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          )}

          <div className="flex justify-end pt-2 border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors"
            >
              {dict.nextStep}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      ) : null}

      {/* STEP 2: LOGO, THEME, OFFLINE & WRAPPER */}
      {step === 2 ? (
        <section className="bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {dict.appNameLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={appName}
                    onChange={(e) => setAppName(e.target.value)}
                    placeholder="Amar Shop"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {lang === 'bn' ? 'অ্যাপ ফোল্ডার / ক্যাটাগরি' : 'Workspace Category'}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
                  >
                    <option value="general">{lang === 'bn' ? 'সাধারণ' : 'General'}</option>
                    <option value="client">{lang === 'bn' ? 'ক্লায়েন্ট' : 'Client'}</option>
                    <option value="ecommerce">{lang === 'bn' ? 'ই-কমার্স' : 'E-Commerce'}</option>
                    <option value="utility">{lang === 'bn' ? 'ইউটিলিটি' : 'Utility'}</option>
                    <option value="media">{lang === 'bn' ? 'মিডিয়া / নিউজ' : 'Media / News'}</option>
                  </select>
                </div>
              </div>

              <div className="space-y-3">
                <label className="block text-xs font-medium text-slate-300">
                  {dict.logoUploadTitle}
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-slate-800 text-slate-100 border border-slate-700 rounded-lg hover:bg-slate-700 cursor-pointer transition-colors">
                    <ImagePlus className="w-4 h-4 text-amber-400" />
                    <span>{lang === 'bn' ? 'PNG / JPG লোগো বাছুন' : 'Upload PNG / JPG'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => handleLogoPicked(e.target.files?.[0] || null)}
                    />
                  </label>
                  {logoDataUrl ? (
                    <button
                      type="button"
                      onClick={() => setLogoDataUrl('')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-rose-300 bg-rose-950/30 border border-rose-800 rounded-lg hover:bg-rose-950/60"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {lang === 'bn' ? 'লোগো সরান' : 'Remove Logo'}
                    </button>
                  ) : null}
                </div>
                <p className="text-xs text-slate-500">{dict.logoUploadHint}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {dict.splashColorLabel}
                  </label>
                  <div className="flex items-center gap-2">
                    {SPLASH_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setSplashBgColor(hex)}
                        aria-label={`Splash ${hex}`}
                        className={`w-6 h-6 rounded-md border ${
                          splashBgColor === hex ? 'border-amber-400 scale-110' : 'border-slate-700'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="text"
                      value={splashBgColor}
                      onChange={(e) => setSplashBgColor(e.target.value)}
                      className="w-24 px-2 py-1 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-200"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {dict.iconColorLabel} &amp; {lang === 'bn' ? 'টেক্সট' : 'Text'}
                  </label>
                  <div className="flex items-center gap-2">
                    {ICON_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setIconBgColor(hex)}
                        aria-label={`Icon ${hex}`}
                        className={`w-5 h-5 rounded-md border ${
                          iconBgColor === hex ? 'border-white scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="text"
                      maxLength={4}
                      value={iconText}
                      onChange={(e) => setIconText(e.target.value.toUpperCase())}
                      className="w-16 px-2 py-1 text-xs font-mono bg-slate-950 border border-slate-800 rounded text-slate-200"
                    />
                  </div>
                </div>
              </div>

              {/* Status Bar + Progress Bar Colors */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {lang === 'bn' ? 'স্ট্যাটাস বার রঙ (Status Bar)' : 'Status Bar Color'}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={statusBarColor}
                      onChange={(e) => setStatusBarColor(e.target.value)}
                      className="w-8 h-8 rounded bg-transparent border border-slate-700 cursor-pointer"
                    />
                    <input
                      type="text"
                      maxLength={16}
                      value={statusBarColor}
                      onChange={(e) => setStatusBarColor(e.target.value)}
                      className="flex-1 px-3 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-200"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {lang === 'bn' ? 'লোডিং বার রঙ (Progress Bar)' : 'Loading Progress Color'}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={progressBarColor}
                      onChange={(e) => setProgressBarColor(e.target.value)}
                      className="w-8 h-8 rounded bg-transparent border border-slate-700 cursor-pointer"
                    />
                    <input
                      type="text"
                      maxLength={16}
                      value={progressBarColor}
                      onChange={(e) => setProgressBarColor(e.target.value)}
                      className="flex-1 px-3 py-1.5 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-200"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-800/80">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {dict.orientationLabel}
                  </label>
                  <select
                    value={orientation}
                    onChange={(e) => setOrientation(e.target.value as OrientationMode)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
                  >
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                    <option value="auto">Auto (Sensor)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {dict.deepLinkLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={deepLinkDomain}
                    onChange={(e) => setDeepLinkDomain(e.target.value.trim())}
                    placeholder="shop.yourdomain.com"
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {dict.customSchemeLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={customUrlScheme}
                    onChange={(e) =>
                      setCustomUrlScheme(e.target.value.toLowerCase().replace(/[^a-z0-9.-]/g, ''))
                    }
                    placeholder="myshop"
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fullscreen}
                    onChange={(e) => setFullscreen(e.target.checked)}
                    className="rounded border-slate-700 accent-amber-500"
                  />
                  <span>{dict.fullscreenLabel}</span>
                </label>
                <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enablePullToRefresh}
                    onChange={(e) => setEnablePullToRefresh(e.target.checked)}
                    className="rounded border-slate-700 accent-amber-500"
                  />
                  <span>{dict.pullToRefreshLabel}</span>
                </label>
                <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableOfflineFallback}
                    onChange={(e) => setEnableOfflineFallback(e.target.checked)}
                    className="rounded border-slate-700 accent-amber-500"
                  />
                  <span>{dict.offlineFallbackLabel}</span>
                </label>
                <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableFileUploads}
                    onChange={(e) => setEnableFileUploads(e.target.checked)}
                    className="rounded border-slate-700 accent-amber-500"
                  />
                  <span>{dict.fileUploadsLabel}</span>
                </label>
                <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableInAppUpdate}
                    onChange={(e) => setEnableInAppUpdate(e.target.checked)}
                    className="rounded border-slate-700 accent-amber-500"
                  />
                  <span>{dict.inAppUpdateLabel}</span>
                </label>
                <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableBiometricLock}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setEnableBiometricLock(next);
                      if (next && !permissions.includes('USE_BIOMETRIC')) {
                        setPermissions((prev) => [...prev, 'USE_BIOMETRIC']);
                      }
                    }}
                    className="rounded border-slate-700 accent-amber-500"
                  />
                  <span>{dict.biometricLockLabel}</span>
                </label>
              </div>

              {enableOfflineFallback ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      {lang === 'bn' ? 'অফলাইন স্ক্রিন শিরোনাম (ঐচ্ছিক)' : 'Offline Screen Title (Optional)'}
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={offlineTitle}
                      onChange={(e) => setOfflineTitle(e.target.value)}
                      placeholder="You are offline"
                      className="w-full px-3 py-1.5 text-xs bg-[#111827] border border-slate-800 rounded text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      {lang === 'bn' ? 'অফলাইন বার্তা (ঐচ্ছিক)' : 'Offline Message (Optional)'}
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={offlineMessage}
                      onChange={(e) => setOfflineMessage(e.target.value)}
                      placeholder="Check Wi-Fi or mobile data and tap Retry."
                      className="w-full px-3 py-1.5 text-xs bg-[#111827] border border-slate-800 rounded text-slate-100"
                    />
                  </div>
                </div>
              ) : null}
            </div>

            {/* Live Adaptive Icon + Splash Preview */}
            <div className="lg:col-span-5 bg-slate-950 border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="text-xs font-medium text-slate-400">
                {lang === 'bn' ? 'লাইভ Adaptive Icon ও স্প্ল্যাশ প্রিভিউ' : 'Live Adaptive Icon & Splash Preview'}
              </div>
              <div className="flex items-center gap-4">
                {logoDataUrl ? (
                  <img
                    src={logoDataUrl}
                    alt="App logo preview"
                    className="w-16 h-16 rounded-2xl object-cover border border-white/15 shrink-0"
                  />
                ) : (
                  <div
                    className="w-16 h-16 rounded-2xl flex items-center justify-center text-xl font-bold text-slate-950 shrink-0 border border-white/15"
                    style={{ backgroundColor: iconBgColor }}
                  >
                    {(iconText || appName.slice(0, 2) || 'AF').slice(0, 3).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-100 truncate">
                    {appName || 'Amar Shop'}
                  </div>
                  <div className="text-xs font-mono text-slate-500 truncate">
                    {packageName || 'com.yourbrand.app'}
                  </div>
                </div>
              </div>

              <div className="rounded-xl overflow-hidden border border-slate-800">
                <div
                  className="h-4 flex items-center justify-between px-3 text-[9px] font-mono text-slate-300"
                  style={{ backgroundColor: statusBarColor }}
                >
                  <span>9:41</span>
                  <span>5G · 100%</span>
                </div>
                <div className="h-1 w-full bg-slate-900">
                  <div className="h-full w-2/3" style={{ backgroundColor: progressBarColor }} />
                </div>
                <div
                  className="h-40 flex flex-col items-center justify-center gap-3 p-4"
                  style={{ backgroundColor: splashBgColor }}
                >
                  {logoDataUrl ? (
                    <img
                      src={logoDataUrl}
                      alt="Splash logo"
                      className="w-14 h-14 rounded-2xl object-cover shadow-lg"
                    />
                  ) : (
                    <div
                      className="w-14 h-14 rounded-2xl flex items-center justify-center text-base font-bold text-slate-950"
                      style={{ backgroundColor: iconBgColor }}
                    >
                      {(iconText || appName.slice(0, 2) || 'AF').slice(0, 3).toUpperCase()}
                    </div>
                  )}
                  <span
                    className={`text-xs font-medium ${
                      splashBgColor.toLowerCase() === '#ffffff' ? 'text-slate-900' : 'text-slate-200'
                    }`}
                  >
                    {appName || 'AppForge App'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-slate-800 text-slate-200 rounded-lg hover:bg-slate-700"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {dict.prevStep}
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400"
            >
              {dict.nextStep}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      ) : null}

      {/* STEP 3: PACKAGE, SDK, ADMOB & CATEGORIZED VISIBLE PERMISSIONS */}
      {step === 3 ? (
        <section className="bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5 flex items-center gap-1.5">
                <Lock className="w-3 h-3 text-amber-400" />
                <span>{dict.packageNameLabel}</span>
              </label>
              <input
                type="text"
                value={packageName}
                disabled={isUpdateMode}
                onChange={(e) => setPackageName(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))}
                placeholder="com.yourbrand.myapp"
                className="w-full px-3.5 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {dict.versionCodeLabel}
              </label>
              <input
                type="number"
                min={editingApp ? editingApp.versionCode : 1}
                value={versionCode}
                onChange={(e) => setVersionCode(Number(e.target.value))}
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {dict.versionNameLabel}
              </label>
              <input
                type="text"
                value={versionName}
                onChange={(e) => setVersionName(e.target.value)}
                placeholder="1.0.0"
                className="w-full px-3.5 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-800/80">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {dict.minSdkLabel}
              </label>
              <select
                value={minSdk}
                onChange={(e) => setMinSdk(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
              >
                {MIN_SDK_OPTIONS.map((o) => (
                  <option key={o.api} value={o.api}>
                    API {o.api} · Android {o.androidVersion} ({o.deviceShareHint})
                  </option>
                ))}
              </select>
              {minSdkInfo ? (
                <p className="text-xs text-slate-400 mt-1.5">
                  {lang === 'bn' ? minSdkInfo.noteBn : minSdkInfo.noteEn}
                </p>
              ) : null}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {dict.targetSdkLabel}
              </label>
              <select
                value={targetSdk}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setTargetSdk(next);
                  if (compileSdk < next) setCompileSdk(next);
                }}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
              >
                {TARGET_SDK_OPTIONS.map((o) => (
                  <option key={o.api} value={o.api}>
                    API {o.api} · Android {o.androidVersion} ({o.deviceShareHint})
                  </option>
                ))}
              </select>
              {targetSdkInfo ? (
                <p className={`text-xs mt-1.5 ${targetSdk < 35 ? 'text-amber-400' : 'text-slate-400'}`}>
                  {lang === 'bn' ? targetSdkInfo.noteBn : targetSdkInfo.noteEn}
                </p>
              ) : null}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {dict.compileSdkLabel}
              </label>
              <select
                value={compileSdk}
                onChange={(e) => setCompileSdk(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
              >
                {[34, 35, 36].map((api) => (
                  <option key={api} value={api} disabled={api < targetSdk}>
                    API {api}
                  </option>
                ))}
              </select>

              <div className="mt-3">
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {dict.outputsLabel}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['apk', 'APK'],
                      ['aab', 'AAB'],
                      ['listing', 'Listing'],
                    ] as const
                  ).map(([outKey, outLabel]) => (
                    <button
                      key={outKey}
                      type="button"
                      onClick={() => toggleOutput(outKey)}
                      className={`px-3 py-1 text-xs font-medium rounded-lg border ${
                        buildOutputs.includes(outKey)
                          ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400'
                      }`}
                    >
                      {outLabel}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Optional Google AdMob */}
          <div className="pt-3 border-t border-slate-800/80 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100">{dict.admobHeading}</h3>
              <button
                type="button"
                onClick={() => {
                  setAdmobAppId(TEST_ADMOB_APP_ID);
                  setAdmobBannerId('ca-app-pub-3940256099942544/6300978111');
                  setAdmobInterstitialId('ca-app-pub-3940256099942544/1033173712');
                  setEnableTestAds(true);
                }}
                className="text-xs text-amber-400 hover:text-amber-300"
              >
                {lang === 'bn' ? 'Google টেস্ট AdMob ID বসান' : 'Fill Google Test AdMob IDs'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {dict.admobLabel}
                </label>
                <input
                  type="text"
                  value={admobAppId}
                  onChange={(e) => setAdmobAppId(e.target.value)}
                  placeholder="ca-app-pub-xxxxxxxxxxxxxxxx~yyyyyyyyyy"
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {dict.admobBannerLabel}
                </label>
                <input
                  type="text"
                  value={admobBannerId}
                  onChange={(e) => setAdmobBannerId(e.target.value)}
                  placeholder="ca-app-pub-xxxxxxxxxxxxxxxx/bbbbbbbbbb"
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {dict.admobInterstitialLabel}
                </label>
                <input
                  type="text"
                  value={admobInterstitialId}
                  onChange={(e) => setAdmobInterstitialId(e.target.value)}
                  placeholder="ca-app-pub-xxxxxxxxxxxxxxxx/iiiiiiiiii"
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={enableTestAds}
                onChange={(e) => setEnableTestAds(e.target.checked)}
                className="rounded border-slate-700 accent-amber-500"
              />
              <span>{dict.testAdsLabel}</span>
            </label>
          </div>

          {/* Direct User-Visible Categorized Permissions */}
          <div className="pt-4 border-t border-slate-800/80 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">{dict.permissionsLabel}</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {lang === 'bn'
                    ? 'সরাসরি দৃশ্যমান সব Android পারমিশন ক্যাটাগরি অনুযায়ী দেওয়া হয়েছে—অভ্যন্তরীণ সিস্টেম পারমিশন আপনার সোর্স কোড থেকেই অক্ষত থাকবে।'
                    : 'All user-visible Android permissions grouped by category. Internal developer manifest permissions are preserved automatically.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => applyPermissionPreset('basic')}
                  className="px-2.5 py-1.5 text-[11px] font-medium bg-slate-950 text-slate-300 border border-slate-800 rounded-lg hover:border-slate-700"
                >
                  {lang === 'bn' ? 'সাধারণ ওয়েব' : 'Standard Web'}
                </button>
                <button
                  type="button"
                  onClick={() => applyPermissionPreset('media-gps')}
                  className="px-2.5 py-1.5 text-[11px] font-medium bg-slate-950 text-slate-300 border border-slate-800 rounded-lg hover:border-slate-700"
                >
                  {lang === 'bn' ? 'ক্যামেরা + স্টোরেজ + GPS' : 'Camera + Media + GPS'}
                </button>
                <button
                  type="button"
                  onClick={() => applyPermissionPreset('all-safe')}
                  className="px-2.5 py-1.5 text-[11px] font-medium bg-slate-950 text-slate-300 border border-slate-800 rounded-lg hover:border-slate-700"
                >
                  {lang === 'bn' ? 'প্রয়োজনীয় সব' : 'All Standard'}
                </button>
              </div>
            </div>

            <div className="relative max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={permSearch}
                onChange={(e) => setPermSearch(e.target.value)}
                placeholder={lang === 'bn' ? 'পারমিশন খুঁজুন (যেমন CAMERA)...' : 'Search permissions (e.g. CAMERA)...'}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="space-y-4">
              {PERMISSION_CATEGORIES.map((cat) => {
                const items = PERMISSION_CATALOG.filter(
                  (p) =>
                    p.category === cat.id &&
                    (!permQuery ||
                      p.id.toLowerCase().includes(permQuery) ||
                      p.labelBn.toLowerCase().includes(permQuery) ||
                      p.labelEn.toLowerCase().includes(permQuery))
                );
                if (items.length === 0) return null;
                return (
                  <div key={cat.id} className="space-y-2">
                    <div className="text-xs font-semibold text-amber-400">
                      {lang === 'bn' ? cat.labelBn : cat.labelEn}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {items.map((perm) => {
                        const checked = permissions.includes(perm.id);
                        return (
                          <label
                            key={perm.id}
                            className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                              checked
                                ? 'bg-slate-900 border-amber-500/40 text-slate-100'
                                : 'bg-slate-950 border-slate-800/80 text-slate-400 hover:border-slate-700'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePermission(perm.id)}
                              className="mt-0.5 rounded border-slate-700 accent-amber-500"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="font-medium flex items-center justify-between gap-2">
                                <span className="truncate">{lang === 'bn' ? perm.labelBn : perm.labelEn}</span>
                                <span
                                  className={`font-mono text-[10px] shrink-0 ${
                                    perm.risk === 'restricted'
                                      ? 'text-rose-400'
                                      : perm.risk === 'sensitive'
                                        ? 'text-amber-400'
                                        : 'text-emerald-400'
                                  }`}
                                >
                                  {perm.risk}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                                {lang === 'bn' ? perm.playNoteBn : perm.playNoteEn}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-slate-800 text-slate-200 rounded-lg hover:bg-slate-700"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {dict.prevStep}
            </button>
            <button
              type="button"
              onClick={() => setStep(4)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400"
            >
              {dict.nextStep}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      ) : null}

      {/* STEP 4: SIGNING KEY, RELEASE NOTES & LAUNCH ON APPFORGECLOUD */}
      {step === 4 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-6">
            {/* Keystore Choice */}
            <section className="bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-5">
              <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-amber-400" />
                  <h3 className="text-base font-semibold text-slate-100">
                    {lang === 'bn' ? 'অ্যাপ সাইনিং কী (Keystore)' : 'App Signing Key (Keystore)'}
                  </h3>
                </div>
                {encryptedKeystore ? (
                  <button
                    type="button"
                    onClick={() => setShowKeyModal(true)}
                    className="text-xs font-medium text-amber-400 hover:text-amber-300"
                  >
                    {dict.viewSigningKeyBtn}
                  </button>
                ) : null}
              </div>

              {!isUpdateMode ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setKeystoreMode('auto')}
                    className={`px-3.5 py-2.5 text-xs font-medium rounded-lg border text-left ${
                      keystoreMode === 'auto'
                        ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                        : 'bg-slate-950 border-slate-800 text-slate-300'
                    }`}
                  >
                    {dict.keystoreModeAuto}
                  </button>
                  <button
                    type="button"
                    onClick={() => setKeystoreMode('custom')}
                    className={`px-3.5 py-2.5 text-xs font-medium rounded-lg border text-left ${
                      keystoreMode === 'custom'
                        ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                        : 'bg-slate-950 border-slate-800 text-slate-300'
                    }`}
                  >
                    {dict.keystoreModeCustom}
                  </button>
                </div>
              ) : null}

              {isUpdateMode ? (
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-1.5 text-xs">
                  <div className="text-emerald-400 font-medium">{dict.keystoreReady}</div>
                  <div className="font-mono text-slate-300">Alias: {keystoreAlias}</div>
                  <div className="font-mono text-slate-400 break-all">SHA-1: {keystoreSha1}</div>
                  <div className="font-mono text-slate-400 break-all">SHA-256: {keystoreSha256}</div>
                </div>
              ) : keystoreMode === 'auto' ? (
                <div className="space-y-4">
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {lang === 'bn'
                      ? 'প্রতিটি অ্যাপের জন্য স্বয়ংক্রিয়ভাবে একটি RSA-2048 Keystore তৈরি হবে ও এনক্রিপ্ট করে রাখা হবে। বিল্ডের পরেও যেকোনো সময় সাইনিং কী, পাসওয়ার্ড ও SHA দেখতে পারবেন।'
                      : 'Automatically generates an isolated RSA-2048 keystore encrypted with AES-256-GCM. Inspect and export full credentials anytime after build.'}
                  </p>
                  <button
                    type="button"
                    disabled={generatingKeystore}
                    onClick={handleGenerateKeystore}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-slate-800 text-slate-100 border border-slate-700 rounded-lg hover:bg-slate-700 disabled:opacity-50"
                  >
                    <KeyRound className="w-4 h-4 text-amber-400" />
                    {generatingKeystore
                      ? lang === 'bn' ? 'তৈরি হচ্ছে...' : 'Generating...'
                      : dict.generateKeystoreBtn}
                  </button>
                  {keystoreSha256 ? (
                    <div className="bg-slate-950 border border-emerald-800/60 rounded-lg p-4 space-y-1 text-xs">
                      <div className="text-emerald-400 font-semibold">{dict.keystoreReady}</div>
                      <div className="font-mono text-slate-300">Alias: {keystoreAlias}</div>
                      <div className="font-mono text-slate-400 break-all">SHA-1: {keystoreSha1}</div>
                      <div className="font-mono text-slate-400 break-all">SHA-256: {keystoreSha256}</div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Format</label>
                      <select
                        value={customKsFormat}
                        onChange={(e) => setCustomKsFormat(e.target.value as 'p12' | 'jks')}
                        className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
                      >
                        <option value="p12">PKCS12 (.p12 / .pfx)</option>
                        <option value="jks">Java Keystore (.jks)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Keystore File</label>
                      <label className="flex items-center gap-2 px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-200 cursor-pointer hover:border-amber-500">
                        <Upload className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="truncate">
                          {customKsFile ? customKsFile.name : 'Choose .p12 / .jks'}
                        </span>
                        <input
                          type="file"
                          accept=".p12,.pfx,.jks,.keystore"
                          className="hidden"
                          onChange={(e) => setCustomKsFile(e.target.files?.[0] || null)}
                        />
                      </label>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={customKsAlias}
                      onChange={(e) => setCustomKsAlias(e.target.value)}
                      placeholder="Key Alias"
                      className="px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
                    />
                    <input
                      type="password"
                      value={customKsStorePass}
                      onChange={(e) => setCustomKsStorePass(e.target.value)}
                      placeholder="Store Password"
                      className="px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
                    />
                    <input
                      type="password"
                      value={customKsKeyPass}
                      onChange={(e) => setCustomKsKeyPass(e.target.value)}
                      placeholder="Key Password (Optional)"
                      className="px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg text-slate-100"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={generatingKeystore}
                    onClick={handleImportCustomKeystore}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-slate-800 text-slate-100 border border-slate-700 rounded-lg hover:bg-slate-700"
                  >
                    <Upload className="w-3.5 h-3.5 text-amber-400" />
                    {generatingKeystore ? '...' : dict.importKeystoreBtn}
                  </button>
                  {keystoreSha256 ? (
                    <div className="bg-slate-950 border border-emerald-800/60 rounded-lg p-3 text-xs font-mono text-emerald-300 break-all">
                      {keystoreAlias} · SHA-256: {keystoreSha256}
                    </div>
                  ) : null}
                </div>
              )}
            </section>

            {/* Release Notes */}
            <section className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-2.5">
              <label className="block text-xs font-medium text-slate-300">
                {lang === 'bn' ? 'রিলিজ নোট / পরিবর্তনসমূহ (ঐচ্ছিক)' : 'Release Notes / Changelog (Optional)'}
              </label>
              <textarea
                rows={2}
                maxLength={480}
                value={releaseNotes}
                onChange={(e) => setReleaseNotes(e.target.value)}
                placeholder={
                  lang === 'bn'
                    ? 'যেমন: নতুন অফলাইন স্ক্রিন ও বাগ ফিক্স...'
                    : 'e.g. Added offline mode, improved upload permissions...'
                }
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-amber-500"
              />
            </section>

            {/* GitHub AppForgeCloud Lazy Provisioning Card */}
            <section className="bg-[#111827] border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <GitBranch className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <div className="font-semibold text-slate-100">
                    {profile?.githubConnected
                      ? `${profile.githubUsername}/${profile.githubRepoName || 'AppForgeCloud'} (${profile.githubRepoVisibility})`
                      : lang === 'bn'
                        ? 'GitHub Classic Token এখনো সংযুক্ত নয়'
                        : 'GitHub Classic Token Not Connected'}
                  </div>
                  <p className="text-slate-400 mt-0.5">
                    {profile?.githubConnected
                      ? lang === 'bn'
                        ? 'রিপো না থাকলে এই বিল্ডের সাথেই README.md সহ AppForgeCloud অটোমেটিক তৈরি হয়ে যাবে।'
                        : 'If not yet created, AppForgeCloud + README.md will auto-provision lazily with this build.'
                      : lang === 'bn'
                        ? 'এখন বিল্ড দিলে প্রিফ্লাইট যাচাই হবে; লাইভ APK পেতে GitHub কানেক্ট করুন।'
                        : 'Running without GitHub Connect saves a verified preflight build; link GitHub for live APK/AAB builds.'}
                  </p>
                </div>
              </div>
              {!profile?.githubConnected ? (
                <button
                  type="button"
                  onClick={onOpenGithubConnect}
                  className="px-3.5 py-2 text-xs font-semibold bg-slate-800 text-slate-100 border border-slate-700 rounded-lg hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  {dict.navGithub}
                </button>
              ) : null}
            </section>

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-slate-800 text-slate-200 rounded-lg hover:bg-slate-700"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {dict.prevStep}
              </button>
            </div>
          </div>

          {/* Right Column: Policy Pre-Flight + Launch */}
          <div className="lg:col-span-5 space-y-6">
            <section className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-semibold text-slate-100">{dict.preflightTitle}</h3>
                </div>
                <span
                  className={`text-xs font-mono uppercase ${
                    overallPolicyScore === 'pass'
                      ? 'text-emerald-400'
                      : overallPolicyScore === 'warn'
                        ? 'text-amber-400'
                        : 'text-rose-400'
                  }`}
                >
                  {overallPolicyScore}
                </span>
              </div>

              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {policyChecks.map((chk) => (
                  <div key={chk.id} className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs">
                    <div className="flex items-center gap-2 font-medium text-slate-200">
                      {chk.status === 'pass' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : chk.status === 'warn' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      )}
                      <span>{lang === 'bn' ? chk.titleBn : chk.titleEn}</span>
                    </div>
                    <p className="text-slate-400 mt-1 leading-relaxed">
                      {lang === 'bn' ? chk.detailBn : chk.detailEn}
                    </p>
                  </div>
                ))}
              </div>

              <div className="space-y-2.5 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  disabled={downloadingListing}
                  onClick={handleDownloadListingZip}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium bg-slate-800 text-slate-100 border border-slate-700 rounded-lg hover:bg-slate-700 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  {downloadingListing ? '...' : dict.downloadListingBtn}
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleLaunchBuild}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 disabled:opacity-50 transition-colors"
                >
                  <Rocket className="w-4 h-4" />
                  {submitting
                    ? lang === 'bn'
                      ? 'AppForgeCloud-এ বিল্ড পাঠানো হচ্ছে...'
                      : 'Dispatching to AppForgeCloud...'
                    : dict.launchBuildBtn}
                </button>
              </div>
            </section>
          </div>
        </div>
      ) : null}

      {showKeyModal && encryptedKeystore ? (
        <SigningKeyModal
          lang={lang}
          appName={appName || 'AppForge App'}
          packageName={packageName || 'com.example.app'}
          encryptedKeystore={encryptedKeystore}
          onClose={() => setShowKeyModal(false)}
        />
      ) : null}
    </div>
  );
}
