export type LanguageCode = 'bn' | 'en';

export type SourceMode = 'web-zip' | 'live-url' | 'cross-platform' | 'native-flutter';
export type WebEngine =
  | 'capacitor'
  | 'webview'
  | 'twa'
  | 'gradle'
  | 'flutter'
  | 'cordova'
  | 'react-native';
export type OrientationMode = 'portrait' | 'landscape' | 'auto';
export type BuildOutputType = 'apk' | 'aab' | 'listing';
export type BuildStatus = 'draft' | 'queued' | 'running' | 'success' | 'failed';
export type PolicyScore = 'pass' | 'warn' | 'fail';
export type KeystoreMode = 'auto' | 'custom';
export type RepoVisibility = 'private' | 'public';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  plan: 'free' | 'unlimited';
  totalBuildsCount: number;
  preferredLanguage: LanguageCode;
  githubConnected: boolean;
  githubUsername: string;
  githubRepoName: string;
  githubRepoVisibility: RepoVisibility;
  encryptedGithubPat: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface AppProject {
  appId: string;
  ownerUid: string;
  packageName: string;
  sourceMode: SourceMode;
  webEngine: WebEngine;
  appName: string;
  liveUrl: string;
  versionCode: number;
  versionName: string;
  minSdk: number;
  targetSdk: number;
  compileSdk: number;
  orientation: OrientationMode;
  fullscreen: boolean;
  deepLinkDomain: string;
  enablePullToRefresh: boolean;
  enableOfflineFallback: boolean;
  enableFileUploads: boolean;
  permissions: string[];
  admobAppId: string;
  admobBannerId: string;
  admobInterstitialId: string;
  enableTestAds: boolean;
  buildOutputs: BuildOutputType[];
  iconBgColor: string;
  iconText: string;
  splashBgColor: string;
  logoDataUrl: string;
  keystoreMode: KeystoreMode;
  keystoreAlias: string;
  keystoreSha1: string;
  keystoreSha256: string;
  encryptedKeystore: string;
  latestBuildStatus: BuildStatus;
  // v3 Multi-App Organization & Wrapper Polish
  category?: string;
  pinned?: boolean;
  archived?: boolean;
  customUrlScheme?: string;
  statusBarColor?: string;
  progressBarColor?: string;
  offlineTitle?: string;
  offlineMessage?: string;
  enableInAppUpdate?: boolean;
  enableBiometricLock?: boolean;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface BuildRecord {
  buildId: string;
  appId: string;
  ownerUid: string;
  packageName: string;
  appName: string;
  versionCode: number;
  versionName: string;
  minSdk: number;
  targetSdk: number;
  compileSdk: number;
  sourceMode: SourceMode;
  webEngine: WebEngine;
  status: Exclude<BuildStatus, 'draft'>;
  githubRunId: number;
  githubRunUrl: string;
  githubRepoUrl: string;
  keystoreSha1: string;
  keystoreSha256: string;
  apkUrl: string;
  aabUrl: string;
  listingUrl: string;
  policyScore: PolicyScore;
  policySummary: string;
  diagnosisSummary: string;
  releaseNotes?: string;
  dispatchMode: 'github-actions' | 'preflight-local';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ZipInspectionReport {
  fileName: string;
  sizeBytes: number;
  totalFiles: number;
  detectedKind:
    | 'web-static'
    | 'web-react-vite'
    | 'web-spa'
    | 'capacitor'
    | 'cordova'
    | 'react-native'
    | 'gradle-android'
    | 'flutter'
    | 'unknown';
  hasIndexHtml: boolean;
  hasPackageJson: boolean;
  hasManifestJson: boolean;
  hasGradleWrapper: boolean;
  hasPubspecYaml: boolean;
  absolutePathWarnings: string[];
  detectedAgpVersion: string | null;
  detectedSdkHint: number | null;
  issues: { level: 'error' | 'warn' | 'info'; bn: string; en: string }[];
  autoFixes: { bn: string; en: string }[];
}

export interface PolicyCheckItem {
  id: string;
  status: 'pass' | 'warn' | 'fail';
  titleBn: string;
  titleEn: string;
  detailBn: string;
  detailEn: string;
}

export interface RunnerCapabilities {
  keystoreMasterConfigured: boolean;
  mode: 'user-owned-github';
}

export interface RevealedKeystoreDetails {
  fileName: string;
  format: 'p12' | 'jks';
  alias: string;
  sha1: string;
  sha256: string;
  storePassword: string;
  keyPassword: string;
  keystoreBase64: string;
}

export interface WorkflowStepStatus {
  name: string;
  status: string;
  conclusion: string | null;
}
