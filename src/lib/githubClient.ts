import {
  decryptForUser,
  encryptForUser,
  encryptWithSecret,
  randomUrlSafeSecret,
} from './clientCrypto.ts';
import { getAppForgeCloudReadme, getBuilderRepoFiles } from './githubBuilderKit.ts';
import type {
  BuildOutputType,
  OrientationMode,
  SourceMode,
  WebEngine,
  WorkflowStepStatus,
} from './types.ts';

function validatePackageName(pkg: unknown): pkg is string {
  return (
    typeof pkg === 'string' &&
    pkg.length >= 3 &&
    pkg.length <= 120 &&
    /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(pkg)
  );
}

function validateSafeId(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 3 && id.length <= 80 && /^[a-zA-Z0-9_-]+$/.test(id);
}

function isBlockedLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (/^(10\.|127\.|192\.168\.|169\.254\.)/.test(host)) return true;
  const m172 = host.match(/^172\.(\d+)\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  return false;
}

async function ghApi(pat: string, urlPath: string, init: RequestInit = {}) {
  return fetch(`https://api.github.com${urlPath}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${pat}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.headers || {}),
    },
  });
}

async function commitTreeToBranch(
  pat: string,
  owner: string,
  repo: string,
  branch: string,
  files: Record<string, string>,
  message: string
) {
  let refRes = await ghApi(pat, `/repos/${owner}/${repo}/git/refs/heads/${branch}`);
  if (!refRes.ok) {
    await new Promise((r) => setTimeout(r, 1200));
    refRes = await ghApi(pat, `/repos/${owner}/${repo}/git/refs/heads/${branch}`);
  }
  if (!refRes.ok) {
    throw new Error(`Could not locate branch ${branch} in ${owner}/${repo}`);
  }
  const refData = (await refRes.json()) as { object: { sha: string } };
  const headCommitSha = refData.object.sha;

  const commitRes = await ghApi(pat, `/repos/${owner}/${repo}/git/commits/${headCommitSha}`);
  if (!commitRes.ok) {
    throw new Error(`Failed to inspect commit tree for ${owner}/${repo}`);
  }
  const commitData = (await commitRes.json()) as { tree: { sha: string } };
  const baseTreeSha = commitData.tree.sha;

  const treeEntries: Array<{ path: string; mode: string; type: string; sha: string }> = [];
  for (const [filePath, content] of Object.entries(files)) {
    const blobRes = await ghApi(pat, `/repos/${owner}/${repo}/git/blobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, encoding: 'utf-8' }),
    });
    if (!blobRes.ok) {
      throw new Error(`Failed to upload ${filePath} to ${owner}/${repo}`);
    }
    const blobData = (await blobRes.json()) as { sha: string };
    treeEntries.push({
      path: filePath,
      mode: filePath.endsWith('.py') ? '100755' : '100644',
      type: 'blob',
      sha: blobData.sha,
    });
  }

  const newTreeRes = await ghApi(pat, `/repos/${owner}/${repo}/git/trees`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ base_tree: baseTreeSha, tree: treeEntries }),
  });
  if (!newTreeRes.ok) {
    throw new Error('Failed to create git tree on GitHub');
  }
  const newTreeData = (await newTreeRes.json()) as { sha: string };

  const newCommitRes = await ghApi(pat, `/repos/${owner}/${repo}/git/commits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      tree: newTreeData.sha,
      parents: [headCommitSha],
    }),
  });
  if (!newCommitRes.ok) {
    throw new Error('Failed to create git commit on GitHub');
  }
  const newCommitData = (await newCommitRes.json()) as { sha: string };

  const patchRes = await ghApi(pat, `/repos/${owner}/${repo}/git/refs/heads/${branch}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sha: newCommitData.sha, force: false }),
  });
  if (!patchRes.ok) {
    throw new Error('Failed to update branch HEAD');
  }
}

export async function ensureAppForgeCloudRepoReady(
  pat: string,
  owner: string,
  repoName = 'AppForgeCloud',
  visibility: 'private' | 'public' = 'private',
  forceSyncEngine = false
): Promise<{ defaultBranch: string; repoCreatedNow: boolean }> {
  let defaultBranch = 'main';
  let repoCreatedNow = false;

  const checkRepo = await ghApi(pat, `/repos/${owner}/${repoName}`);
  if (checkRepo.status === 404) {
    const createRes = await ghApi(pat, '/user/repos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: repoName,
        private: visibility === 'private',
        auto_init: true,
        description: 'Universal Android APK & AAB Builder (Provisioned lazily by AppForge Cloud)',
      }),
    });
    if (!createRes.ok) {
      const errText = await createRes.text();
      throw new Error(`Failed to create ${repoName}: ${errText.slice(0, 200)}`);
    }
    const created = (await createRes.json()) as { default_branch?: string };
    defaultBranch = created.default_branch || 'main';
    repoCreatedNow = true;

    // 1. Push README.md first so user sees transparent documentation immediately
    await commitTreeToBranch(
      pat,
      owner,
      repoName,
      defaultBranch,
      { 'README.md': getAppForgeCloudReadme() },
      'docs: explain AppForgeCloud repository purpose, workflow & privacy'
    );

    // 2. Push the universal builder engine workflow & scripts
    await commitTreeToBranch(
      pat,
      owner,
      repoName,
      defaultBranch,
      getBuilderRepoFiles(),
      'feat: provision AppForgeCloud universal APK/AAB builder engine'
    );
  } else if (checkRepo.ok) {
    const existing = (await checkRepo.json()) as { default_branch?: string };
    defaultBranch = existing.default_branch || 'main';

    const wfCheck = await ghApi(
      pat,
      `/repos/${owner}/${repoName}/contents/.github/workflows/build-apk.yml?ref=${defaultBranch}`
    );
    if (!wfCheck.ok || forceSyncEngine) {
      await commitTreeToBranch(
        pat,
        owner,
        repoName,
        defaultBranch,
        getBuilderRepoFiles(),
        'chore: sync AppForgeCloud universal builder engine'
      );
    }
  } else {
    throw new Error(`Unable to check ${repoName} repository on GitHub.`);
  }

  await ghApi(pat, `/repos/${owner}/${repoName}/actions/permissions/workflow`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      default_workflow_permissions: 'write',
      can_approve_pull_request_reviews: false,
    }),
  });

  return { defaultBranch, repoCreatedNow };
}

export async function connectGithubInBrowser(params: {
  uid: string;
  pat: string;
  encryptedGithubPat?: string;
  visibility: 'private' | 'public';
  createNow: boolean;
}) {
  let resolvedPat = params.pat.trim();
  if (!resolvedPat && params.encryptedGithubPat) {
    try {
      resolvedPat = await decryptForUser(params.uid, params.encryptedGithubPat);
    } catch {
      throw new Error(
        'Saved PAT was encrypted with a previous server key or could not be decrypted. Please paste your Classic PAT once.'
      );
    }
  }

  if (!resolvedPat || resolvedPat.length < 10) {
    throw new Error('Valid GitHub Classic PAT is required.');
  }

  const userRes = await ghApi(resolvedPat, '/user');
  if (!userRes.ok) {
    throw new Error('Invalid GitHub PAT or unauthorized.');
  }

  const scopesHeader = userRes.headers.get('x-oauth-scopes') || '';
  const scopes = scopesHeader
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (scopes.length > 0 && (!scopes.includes('repo') || !scopes.includes('workflow'))) {
    throw new Error(
      `GitHub Classic PAT must include both 'repo' and 'workflow' scopes. Detected: ${scopes.join(', ')}`
    );
  }

  const ghUser = (await userRes.json()) as { login: string };
  const owner = ghUser.login;
  const repoName = 'AppForgeCloud';

  const checkRepo = await ghApi(resolvedPat, `/repos/${owner}/${repoName}`);
  let repoExists = checkRepo.ok;

  if (params.createNow) {
    await ensureAppForgeCloudRepoReady(resolvedPat, owner, repoName, params.visibility, true);
    repoExists = true;
  }

  const encryptedGithubPat = await encryptForUser(params.uid, resolvedPat);

  return {
    connected: true,
    githubUsername: owner,
    githubRepoName: repoName,
    githubRepoVisibility: params.visibility,
    repoExists,
    repoUrl: `https://github.com/${owner}/${repoName}`,
    encryptedGithubPat,
    scopes,
  };
}

export async function checkGithubHealthInBrowser(params: {
  uid: string;
  encryptedGithubPat: string;
  githubRepoName?: string;
}): Promise<{ healthy: boolean; githubUsername?: string; repoProvisioned?: boolean; reason?: string }> {
  const repoName = params.githubRepoName?.trim() || 'AppForgeCloud';
  if (!params.encryptedGithubPat) {
    return { healthy: false, reason: 'No encrypted PAT stored' };
  }
  try {
    const pat = await decryptForUser(params.uid, params.encryptedGithubPat);
    const userRes = await ghApi(pat, '/user');
    if (!userRes.ok) {
      return { healthy: false, reason: 'GitHub PAT expired or revoked' };
    }
    const user = (await userRes.json()) as { login: string };
    const repoRes = await ghApi(pat, `/repos/${user.login}/${repoName}`);
    return {
      healthy: true,
      githubUsername: user.login,
      repoProvisioned: repoRes.ok,
    };
  } catch {
    return {
      healthy: false,
      reason: 'PAT decryption failed — please paste your Classic PAT again.',
    };
  }
}

export async function validateLiveUrlInBrowser(params: {
  liveUrl: string;
  packageName: string;
  sha256: string;
}): Promise<{
  valid: boolean;
  reachable?: boolean;
  origin?: string;
  assetLinksJson?: string;
  error?: string;
}> {
  let parsed: URL;
  try {
    parsed = new URL(params.liveUrl.trim());
  } catch {
    return { valid: false, error: 'Invalid URL format. Example: https://your-site.com' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'URL must use HTTPS (https://...).' };
  }

  if (isBlockedLocalHostname(parsed.hostname)) {
    return { valid: false, error: 'Private or local hostnames are blocked.' };
  }

  let reachable = false;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    await fetch(parsed.toString(), {
      method: 'HEAD',
      mode: 'no-cors',
      signal: controller.signal,
    });
    clearTimeout(timeout);
    reachable = true;
  } catch {
    reachable = false;
  }

  const assetLinksJson = JSON.stringify(
    [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: validatePackageName(params.packageName) ? params.packageName : 'com.example.app',
          sha256_cert_fingerprints: [params.sha256 || 'REPLACE_WITH_SHA256_FINGERPRINT'],
        },
      },
    ],
    null,
    2
  );

  return {
    valid: true,
    reachable,
    origin: parsed.origin,
    assetLinksJson,
  };
}

export async function verifyAssetLinksInBrowser(params: {
  liveUrl: string;
  packageName: string;
  sha256: string;
}): Promise<{ verified: boolean; url?: string; httpStatus?: number; error?: string }> {
  const pkg = params.packageName.trim();
  const expectedSha256 = params.sha256.trim().toUpperCase();
  if (!validatePackageName(pkg) || !expectedSha256) {
    return { verified: false, error: 'packageName and SHA-256 are required.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(params.liveUrl.trim());
    if (parsed.protocol !== 'https:') {
      return { verified: false, error: 'URL must use HTTPS (https://...).' };
    }
    if (isBlockedLocalHostname(parsed.hostname)) {
      return { verified: false, error: 'Private or local hostnames are blocked.' };
    }
  } catch {
    return { verified: false, error: 'Invalid live URL.' };
  }

  const targetUrl = `${parsed.origin}/.well-known/assetlinks.json`;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5500);
    const res = await fetch(targetUrl, { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) {
      return {
        verified: false,
        url: targetUrl,
        httpStatus: res.status,
        error: `Server returned HTTP ${res.status} for /.well-known/assetlinks.json`,
      };
    }

    const list = (await res.json()) as Array<{
      target?: { package_name?: string; sha256_cert_fingerprints?: string[] };
    }>;

    const matched = Array.isArray(list)
      ? list.some(
          (item) =>
            item.target?.package_name === pkg &&
            (item.target?.sha256_cert_fingerprints || []).some(
              (fp) => fp.toUpperCase() === expectedSha256
            )
        )
      : false;

    return {
      verified: matched,
      url: targetUrl,
      httpStatus: res.status,
      error: matched
        ? ''
        : 'assetlinks.json found, but package_name or SHA-256 fingerprint does not match.',
    };
  } catch {
    return {
      verified: false,
      url: targetUrl,
      error: `Could not read ${targetUrl} directly from browser (either missing or blocked by website CORS headers). Open the link directly to verify.`,
    };
  }
}

export interface BrowserBuildDispatchPayload {
  appId: string;
  buildId: string;
  packageName: string;
  appName: string;
  sourceMode: SourceMode;
  webEngine: WebEngine;
  liveUrl: string;
  minSdk: number;
  targetSdk: number;
  compileSdk: number;
  versionCode: number;
  versionName: string;
  orientation: OrientationMode;
  fullscreen: boolean;
  deepLinkDomain: string;
  customUrlScheme: string;
  statusBarColor: string;
  progressBarColor: string;
  enablePullToRefresh: boolean;
  enableOfflineFallback: boolean;
  offlineTitle: string;
  offlineMessage: string;
  enableFileUploads: boolean;
  enableInAppUpdate: boolean;
  enableBiometricLock: boolean;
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
  keystoreSha1: string;
  keystoreSha256: string;
  encryptedKeystore: string;
  releaseNotes: string;
  encryptedGithubPat: string;
  githubUsername: string;
  githubRepoName: string;
  githubRepoVisibility: 'private' | 'public';
}

export async function dispatchBuildToGithubInBrowser(params: {
  uid: string;
  payload: BrowserBuildDispatchPayload;
  zipFile: File | null;
}) {
  const { uid, payload, zipFile } = params;

  if (
    !validateSafeId(payload.appId) ||
    !validateSafeId(payload.buildId) ||
    !validatePackageName(payload.packageName) ||
    !payload.appName.trim()
  ) {
    throw new Error('Invalid build identifiers or packageName.');
  }

  if (
    !Number.isFinite(payload.minSdk) ||
    !Number.isFinite(payload.targetSdk) ||
    !Number.isFinite(payload.compileSdk) ||
    payload.compileSdk < payload.targetSdk ||
    payload.minSdk > payload.targetSdk ||
    !Number.isFinite(payload.versionCode) ||
    payload.versionCode < 1
  ) {
    throw new Error('Invalid SDK or versionCode configuration.');
  }

  if (!payload.encryptedGithubPat || !payload.githubUsername) {
    return {
      dispatched: true,
      mode: 'preflight-local' as const,
      buildId: payload.buildId,
      githubRunId: 0,
      githubRunUrl: '',
      githubRepoUrl: '',
      repoCreatedNow: false,
      message: 'GitHub PAT not connected yet — preflight completed.',
    };
  }

  let userPat = '';
  try {
    userPat = await decryptForUser(uid, payload.encryptedGithubPat);
  } catch {
    throw new Error('Could not decrypt GitHub PAT. Please reconnect GitHub once in the GitHub Connect tab.');
  }

  const repoName = payload.githubRepoName.trim() || 'AppForgeCloud';
  const owner = payload.githubUsername.trim();

  const { defaultBranch, repoCreatedNow } = await ensureAppForgeCloudRepoReady(
    userPat,
    owner,
    repoName,
    payload.githubRepoVisibility,
    false
  );

  const tempTag = `temp-input-${payload.buildId}`;
  const ephemeralKey = randomUrlSafeSecret(24);

  const releaseRes = await ghApi(userPat, `/repos/${owner}/${repoName}/releases`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tag_name: tempTag,
      name: `Temp Input ${payload.buildId}`,
      body: 'Ephemeral build payload; auto-deleted after completion.',
      prerelease: true,
    }),
  });
  if (!releaseRes.ok) {
    const errText = await releaseRes.text();
    throw new Error(`Failed to stage build release: ${errText.slice(0, 200)}`);
  }
  const releaseJson = (await releaseRes.json()) as { id: number };

  const configPayload = JSON.stringify(
    {
      buildId: payload.buildId,
      appId: payload.appId,
      ownerUid: uid,
      packageName: payload.packageName,
      appName: payload.appName,
      sourceMode: payload.sourceMode,
      webEngine: payload.webEngine,
      liveUrl: payload.liveUrl,
      minSdk: payload.minSdk,
      targetSdk: payload.targetSdk,
      compileSdk: payload.compileSdk,
      versionCode: payload.versionCode,
      versionName: payload.versionName,
      orientation: payload.orientation,
      fullscreen: payload.fullscreen,
      deepLinkDomain: payload.deepLinkDomain,
      customUrlScheme: payload.customUrlScheme,
      enablePullToRefresh: payload.enablePullToRefresh,
      enableOfflineFallback: payload.enableOfflineFallback,
      enableFileUploads: payload.enableFileUploads,
      enableInAppUpdate: payload.enableInAppUpdate,
      enableBiometricLock: payload.enableBiometricLock,
      offlineTitle: payload.offlineTitle,
      offlineMessage: payload.offlineMessage,
      statusBarColor: payload.statusBarColor,
      progressBarColor: payload.progressBarColor,
      permissions: payload.permissions,
      admobAppId: payload.admobAppId,
      admobBannerId: payload.admobBannerId,
      admobInterstitialId: payload.admobInterstitialId,
      enableTestAds: payload.enableTestAds,
      iconBgColor: payload.iconBgColor,
      iconText: payload.iconText,
      splashBgColor: payload.splashBgColor,
      logoDataUrl: payload.logoDataUrl,
      keystoreSha1: payload.keystoreSha1,
      keystoreSha256: payload.keystoreSha256,
    },
    null,
    2
  );

  const cfgUpload = await fetch(
    `https://uploads.github.com/repos/${owner}/${repoName}/releases/${releaseJson.id}/assets?name=build-config.json`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${userPat}`,
        'Content-Type': 'application/json',
      },
      body: configPayload,
    }
  );
  if (!cfgUpload.ok) {
    throw new Error('Failed to upload build-config.json to GitHub release.');
  }

  if (payload.encryptedKeystore) {
    try {
      const ksPlain = await decryptForUser(uid, payload.encryptedKeystore);
      const reEncrypted = await encryptWithSecret(ksPlain, ephemeralKey);
      const ksUpload = await fetch(
        `https://uploads.github.com/repos/${owner}/${repoName}/releases/${releaseJson.id}/assets?name=signing-bundle.enc`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${userPat}`,
            'Content-Type': 'application/json',
          },
          body: reEncrypted,
        }
      );
      if (!ksUpload.ok) {
        throw new Error('Could not upload signing bundle.');
      }
    } catch {
      // Proceed unsigned if legacy keystore could not be decrypted
    }
  }

  if (zipFile && payload.sourceMode !== 'live-url') {
    const zipBytes = await zipFile.arrayBuffer();
    const zipUpload = await fetch(
      `https://uploads.github.com/repos/${owner}/${repoName}/releases/${releaseJson.id}/assets?name=source.zip`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${userPat}`,
          'Content-Type': 'application/zip',
        },
        body: zipBytes,
      }
    );
    if (!zipUpload.ok) {
      throw new Error('Failed to upload source.zip to GitHub release.');
    }
  }

  const dispatchRes = await ghApi(
    userPat,
    `/repos/${owner}/${repoName}/actions/workflows/build-apk.yml/dispatches`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ref: defaultBranch,
        inputs: {
          build_id: payload.buildId,
          app_id: payload.appId,
          input_release_tag: tempTag,
          ephemeral_key: ephemeralKey,
          build_outputs: payload.buildOutputs.join(','),
          release_notes: payload.releaseNotes,
        },
      }),
    }
  );

  if (!dispatchRes.ok) {
    const errText = await dispatchRes.text();
    throw new Error(`GitHub dispatch failed: ${errText.slice(0, 200)}`);
  }

  return {
    dispatched: true,
    mode: 'github-actions' as const,
    buildId: payload.buildId,
    githubRunId: 0,
    githubRunUrl: `https://github.com/${owner}/${repoName}/actions`,
    githubRepoUrl: `https://github.com/${owner}/${repoName}`,
    repoCreatedNow,
  };
}

export async function pollBuildStatusFromGithubInBrowser(params: {
  uid: string;
  buildId: string;
  encryptedGithubPat: string;
  githubUsername: string;
  githubRepoName?: string;
}): Promise<{
  configured: boolean;
  found?: boolean;
  status: 'queued' | 'running' | 'success' | 'failed';
  githubRunId?: number;
  githubRunUrl?: string;
  apkUrl?: string;
  aabUrl?: string;
  listingUrl?: string;
  diagnosisSummary?: string;
  steps?: WorkflowStepStatus[];
}> {
  if (!validateSafeId(params.buildId)) {
    throw new Error('Invalid buildId');
  }

  const owner = params.githubUsername.trim();
  const repoName = params.githubRepoName?.trim() || 'AppForgeCloud';
  if (!params.encryptedGithubPat || !owner) {
    return { configured: false, status: 'queued' };
  }

  let userPat = '';
  try {
    userPat = await decryptForUser(params.uid, params.encryptedGithubPat);
  } catch {
    throw new Error('Could not decrypt GitHub PAT.');
  }

  const runsRes = await ghApi(
    userPat,
    `/repos/${owner}/${repoName}/actions/runs?event=workflow_dispatch&per_page=25`
  );
  if (!runsRes.ok) {
    throw new Error(`Could not query ${repoName} Actions runs`);
  }

  const runsData = (await runsRes.json()) as {
    workflow_runs?: Array<{
      id: number;
      name?: string;
      display_title?: string;
      status: string;
      conclusion: string | null;
      html_url: string;
    }>;
  };

  const matched = (runsData.workflow_runs || []).find(
    (r) =>
      (r.display_title && r.display_title.includes(`[${params.buildId}]`)) ||
      (r.name && r.name.includes(`[${params.buildId}]`))
  );

  if (!matched) {
    return { configured: true, found: false, status: 'queued', steps: [] };
  }

  let mappedStatus: 'queued' | 'running' | 'success' | 'failed' = 'queued';
  if (matched.status === 'in_progress') mappedStatus = 'running';
  else if (matched.status === 'completed') {
    mappedStatus = matched.conclusion === 'success' ? 'success' : 'failed';
  }

  let steps: WorkflowStepStatus[] = [];
  try {
    const jobsRes = await ghApi(
      userPat,
      `/repos/${owner}/${repoName}/actions/runs/${matched.id}/jobs`
    );
    if (jobsRes.ok) {
      const jobsJson = (await jobsRes.json()) as {
        jobs?: Array<{ steps?: WorkflowStepStatus[] }>;
      };
      steps = jobsJson.jobs?.[0]?.steps || [];
    }
  } catch {
    steps = [];
  }

  let apkUrl = '';
  let aabUrl = '';
  let listingUrl = '';
  let diagnosisSummary = '';

  if (mappedStatus === 'success') {
    const outTag = `build-output-${params.buildId}`;
    const relRes = await ghApi(userPat, `/repos/${owner}/${repoName}/releases/tags/${outTag}`);
    if (relRes.ok) {
      const relJson = (await relRes.json()) as {
        assets?: Array<{ name: string; browser_download_url: string }>;
      };
      for (const asset of relJson.assets || []) {
        const lower = asset.name.toLowerCase();
        if (lower.endsWith('.apk') && !apkUrl) apkUrl = asset.browser_download_url;
        else if (lower.endsWith('.aab') && !aabUrl) aabUrl = asset.browser_download_url;
        else if (lower.endsWith('.zip') && !listingUrl) listingUrl = asset.browser_download_url;
      }
    }
  } else if (mappedStatus === 'failed') {
    const failedStep = steps.find((s) => s.conclusion === 'failure');
    diagnosisSummary = failedStep
      ? `Failed at step "${failedStep.name}". Inspect GitHub Actions logs in AppForgeCloud for exact trace. | "${failedStep.name}" ধাপে বিল্ড ব্যর্থ হয়েছে—AppForgeCloud লগ দেখুন।`
      : 'AppForgeCloud workflow failed. Inspect run logs for JDK/AGP/dependency details. | বিল্ড ব্যর্থ হয়েছে—GitHub Actions লগ দেখে বিস্তারিত কারণ যাচাই করুন।';
  }

  return {
    configured: true,
    found: true,
    status: mappedStatus,
    githubRunId: matched.id,
    githubRunUrl: matched.html_url,
    apkUrl,
    aabUrl,
    listingUrl,
    diagnosisSummary,
    steps,
  };
}
