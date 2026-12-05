import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import forge from 'node-forge';
import {
  generateBuilderRepoZip,
  getAppForgeCloudReadme,
  getBuilderRepoFiles,
} from './server/githubBuilderKit.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
let firebaseProjectId = '';
if (fs.existsSync(firebaseConfigPath)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8'));
    if (typeof parsed.projectId === 'string') {
      firebaseProjectId = parsed.projectId;
    }
  } catch {
    firebaseProjectId = '';
  }
}

const adminApp =
  getApps().length > 0
    ? getApp()
    : initializeApp(firebaseProjectId ? { projectId: firebaseProjectId } : undefined);

const runtimeFallbackMasterSecret = crypto.randomBytes(32).toString('hex');
function getMasterSecret(): string {
  const envSecret = process.env.MASTER_KEYSTORE_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : runtimeFallbackMasterSecret;
}

interface AuthedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface AuthedRequest extends Request {
  user?: AuthedUser;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization Bearer token' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Empty token' });
    return;
  }
  try {
    const decoded = await getAuth(adminApp).verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Verified email required' });
      return;
    }
    req.user = {
      uid: decoded.uid,
      email: decoded.email || '',
      emailVerified: Boolean(decoded.email_verified),
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const cleanIp = ip.replace(/^::ffff:/, '');
  if (net.isIPv4(cleanIp)) {
    const parts = cleanIp.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(cleanIp)) {
    const lower = cleanIp.toLowerCase();
    if (lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
      return true;
    }
    return false;
  }
  return true;
}

function encryptWithSecret(plaintext: string, secret: string): string {
  const key = crypto.createHash('sha256').update(secret, 'utf8').digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    v: 1,
    alg: 'aes-256-gcm',
    iv: iv.toString('base64'),
    ct: encrypted.toString('base64'),
    tag: tag.toString('base64'),
  });
}

function decryptWithSecret(payloadStr: string, secret: string): string {
  const parsed = JSON.parse(payloadStr) as { iv: string; ct: string; tag: string };
  const key = crypto.createHash('sha256').update(secret, 'utf8').digest();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(parsed.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(parsed.ct, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

function formatColonHex(buf: Buffer): string {
  const hex = buf.toString('hex').toUpperCase();
  return hex.match(/.{1,2}/g)?.join(':') || hex;
}

function createPkcs12Keystore(packageName: string, appName: string, alias: string) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = crypto.randomBytes(8).toString('hex');
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 25);

  const safeCn = appName.replace(/[^\w .-]/g, '').slice(0, 48) || 'AppForgeApp';
  const attrs = [
    { name: 'commonName', value: safeCn },
    { name: 'organizationName', value: packageName },
    { shortName: 'OU', value: 'AppForge Cloud Signing' },
    { name: 'countryName', value: 'BD' },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, nonRepudiation: true },
  ]);
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const derBytes = Buffer.from(
    forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes(),
    'binary'
  );
  const sha1 = formatColonHex(crypto.createHash('sha1').update(derBytes).digest());
  const sha256 = formatColonHex(crypto.createHash('sha256').update(derBytes).digest());

  const storePassword = crypto.randomBytes(14).toString('base64url');
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], storePassword, {
    friendlyName: alias,
    algorithm: '3des',
  });
  const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
  const keystoreBase64 = Buffer.from(p12Der, 'binary').toString('base64');

  return {
    format: 'p12' as const,
    alias,
    sha1,
    sha256,
    storePassword,
    keyPassword: storePassword,
    keystoreBase64,
  };
}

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

async function ghApi(pat: string, urlPath: string, init: RequestInit = {}) {
  return fetch(`https://api.github.com${urlPath}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${pat}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'AppForge-Cloud-SaaS',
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

async function ensureAppForgeCloudRepoReady(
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

    // 1. Push clear README.md first so user sees transparent documentation immediately
    await commitTreeToBranch(
      pat,
      owner,
      repoName,
      defaultBranch,
      { 'README.md': getAppForgeCloudReadme() },
      'docs: explain AppForgeCloud repository purpose, workflow & privacy'
    );

    // 2. Push the universal builder engine workflow & scripts
    const allFiles = getBuilderRepoFiles();
    await commitTreeToBranch(
      pat,
      owner,
      repoName,
      defaultBranch,
      allFiles,
      'feat: provision AppForgeCloud universal APK/AAB builder engine'
    );
  } else if (checkRepo.ok) {
    const existing = (await checkRepo.json()) as { default_branch?: string };
    defaultBranch = existing.default_branch || 'main';

    // Check if workflow already exists; if missing or forceSyncEngine, push updated kit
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

  // Ensure Actions workflow permissions are read+write so releases can publish outputs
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

async function validatePublicUrlForSsrf(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('URL must use HTTPS (https://...).');
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private or local hostnames are blocked.');
  }
  const lookup = await dns.lookup(host, { all: true });
  if (!lookup.length || lookup.some((entry) => isPrivateOrBlockedIp(entry.address))) {
    throw new Error('Resolved IP address is private or unreachable.');
  }
  return parsed;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'AppForge Cloud Proxy' });
  });

  app.get('/api/runner/capabilities', requireAuth, (_req, res) => {
    res.json({
      keystoreMasterConfigured: Boolean(process.env.MASTER_KEYSTORE_SECRET?.trim()),
      mode: 'user-owned-github',
    });
  });

  // Verify User's GitHub Classic PAT + Encrypt & Save (Lazy AppForgeCloud creation on first build, or optional immediate sync)
  app.post('/api/github/connect', requireAuth, async (req: AuthedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const pat = typeof body.pat === 'string' ? body.pat.trim() : '';
    const visibility = body.visibility === 'public' ? 'public' : 'private';
    const repoName = 'AppForgeCloud';
    const createNow = Boolean(body.createNow);
    const encryptedExistingPat =
      typeof body.encryptedGithubPat === 'string' ? body.encryptedGithubPat : '';

    let resolvedPat = pat;
    if (!resolvedPat && encryptedExistingPat) {
      try {
        resolvedPat = decryptWithSecret(encryptedExistingPat, getMasterSecret());
      } catch {
        res.status(400).json({ error: 'Could not decrypt saved PAT. Please paste a fresh Classic PAT.' });
        return;
      }
    }

    if (!resolvedPat || resolvedPat.length < 10) {
      res.status(400).json({ error: 'Valid GitHub Classic PAT is required.' });
      return;
    }

    try {
      const userRes = await ghApi(resolvedPat, '/user');
      if (!userRes.ok) {
        res.status(401).json({ error: 'Invalid GitHub PAT or unauthorized.' });
        return;
      }

      const scopes = (userRes.headers.get('x-oauth-scopes') || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      if (scopes.length > 0 && (!scopes.includes('repo') || !scopes.includes('workflow'))) {
        res.status(400).json({
          error: `GitHub Classic PAT must include both 'repo' and 'workflow' scopes. Detected: ${scopes.join(', ')}`,
        });
        return;
      }

      const ghUser = (await userRes.json()) as { login: string };
      const owner = ghUser.login;

      let repoExists = false;
      const checkRepo = await ghApi(resolvedPat, `/repos/${owner}/${repoName}`);
      repoExists = checkRepo.ok;

      if (createNow) {
        await ensureAppForgeCloudRepoReady(resolvedPat, owner, repoName, visibility, true);
        repoExists = true;
      }

      const encryptedGithubPat = encryptWithSecret(resolvedPat, getMasterSecret());

      res.json({
        connected: true,
        githubUsername: owner,
        githubRepoName: repoName,
        githubRepoVisibility: visibility,
        repoExists,
        repoUrl: `https://github.com/${owner}/${repoName}`,
        encryptedGithubPat,
        scopes,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to verify GitHub PAT',
      });
    }
  });

  // Check if user's PAT & AppForgeCloud repo are still healthy
  app.post('/api/github/health', requireAuth, async (req: AuthedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const encryptedGithubPat = typeof body.encryptedGithubPat === 'string' ? body.encryptedGithubPat : '';
    const repoName = typeof body.githubRepoName === 'string' && body.githubRepoName.trim() ? body.githubRepoName.trim() : 'AppForgeCloud';
    if (!encryptedGithubPat) {
      res.json({ healthy: false, reason: 'No encrypted PAT stored' });
      return;
    }
    try {
      const pat = decryptWithSecret(encryptedGithubPat, getMasterSecret());
      const userRes = await ghApi(pat, '/user');
      if (!userRes.ok) {
        res.json({ healthy: false, reason: 'GitHub PAT expired or revoked' });
        return;
      }
      const user = (await userRes.json()) as { login: string };
      const repoRes = await ghApi(pat, `/repos/${user.login}/${repoName}`);
      res.json({
        healthy: true,
        githubUsername: user.login,
        repoProvisioned: repoRes.ok,
      });
    } catch {
      res.json({ healthy: false, reason: 'PAT decryption failed' });
    }
  });

  // Auto-generate RSA-2048 Keystore (.p12) with SHA-1 + SHA-256
  app.post('/api/keystore/generate', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const packageName = body.packageName;
    const appName = typeof body.appName === 'string' ? body.appName.trim() : 'AppForge App';
    const rawAlias = typeof body.alias === 'string' ? body.alias.trim() : 'release-key';
    const alias = rawAlias.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'release-key';

    if (!validatePackageName(packageName)) {
      res.status(400).json({ error: 'Invalid Android packageName (e.g. com.company.app)' });
      return;
    }

    const ks = createPkcs12Keystore(packageName, appName, alias);
    const encryptedKeystore = encryptWithSecret(JSON.stringify(ks), getMasterSecret());

    const assetLinksJson = JSON.stringify(
      [
        {
          relation: ['delegate_permission/common.handle_all_urls'],
          target: {
            namespace: 'android_app',
            package_name: packageName,
            sha256_cert_fingerprints: [ks.sha256],
          },
        },
      ],
      null,
      2
    );

    res.json({
      alias: ks.alias,
      sha1: ks.sha1,
      sha256: ks.sha256,
      encryptedKeystore,
      assetLinksJson,
    });
  });

  // Import user's own .p12 or .jks keystore
  app.post('/api/keystore/import', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const packageName = body.packageName;
    const keystoreBase64 = typeof body.keystoreBase64 === 'string' ? body.keystoreBase64.trim() : '';
    const format = body.format === 'jks' ? 'jks' : 'p12';
    const alias = typeof body.alias === 'string' ? body.alias.trim() : '';
    const storePassword = typeof body.storePassword === 'string' ? body.storePassword : '';
    const keyPassword = typeof body.keyPassword === 'string' ? body.keyPassword : storePassword;

    if (!validatePackageName(packageName) || !keystoreBase64 || !alias || !storePassword) {
      res.status(400).json({
        error: 'packageName, keystore file, alias, and store password are all required.',
      });
      return;
    }

    let sha1 = '';
    let sha256 = '';
    try {
      const rawBuf = Buffer.from(keystoreBase64, 'base64');
      if (format === 'p12') {
        const p12Der = forge.util.createBuffer(rawBuf.toString('binary'));
        const p12Asn1 = forge.asn1.fromDer(p12Der);
        const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, storePassword);
        const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });
        const bags = certBags[forge.pki.oids.certBag] || [];
        const cert = bags[0]?.cert;
        if (!cert) throw new Error('No certificate found inside .p12');
        const derBytes = Buffer.from(
          forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes(),
          'binary'
        );
        sha1 = formatColonHex(crypto.createHash('sha1').update(derBytes).digest());
        sha256 = formatColonHex(crypto.createHash('sha256').update(derBytes).digest());
      } else {
        sha1 = formatColonHex(crypto.createHash('sha1').update(rawBuf).digest());
        sha256 = formatColonHex(crypto.createHash('sha256').update(rawBuf).digest());
      }
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? `Keystore validation failed: ${err.message}`
            : 'Invalid keystore file or password',
      });
      return;
    }

    const bundle = {
      format,
      alias,
      sha1,
      sha256,
      storePassword,
      keyPassword,
      keystoreBase64,
    };
    const encryptedKeystore = encryptWithSecret(JSON.stringify(bundle), getMasterSecret());

    res.json({
      alias,
      sha1,
      sha256,
      encryptedKeystore,
    });
  });

  // Reveal full signing key details
  app.post('/api/keystore/reveal', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const encryptedKeystore = body.encryptedKeystore;
    const packageName = body.packageName;
    if (typeof encryptedKeystore !== 'string' || !validatePackageName(packageName)) {
      res.status(400).json({ error: 'Invalid keystore reveal payload' });
      return;
    }
    try {
      const plain = JSON.parse(decryptWithSecret(encryptedKeystore, getMasterSecret())) as {
        format?: 'p12' | 'jks';
        alias: string;
        sha1?: string;
        sha256: string;
        storePassword: string;
        keyPassword: string;
        keystoreBase64?: string;
        p12Base64?: string;
      };
      const ext = plain.format === 'jks' ? 'jks' : 'p12';
      res.json({
        fileName: `${packageName}-release.${ext}`,
        format: ext,
        alias: plain.alias,
        sha1: plain.sha1 || '',
        sha256: plain.sha256,
        storePassword: plain.storePassword,
        keyPassword: plain.keyPassword,
        keystoreBase64: plain.keystoreBase64 || plain.p12Base64 || '',
      });
    } catch {
      res.status(400).json({
        error: 'Unable to decrypt keystore with current MASTER_KEYSTORE_SECRET.',
      });
    }
  });

  // SSRF-safe Live URL validation
  app.post('/api/validate/live-url', requireAuth, async (req: AuthedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawUrl = typeof body.liveUrl === 'string' ? body.liveUrl.trim() : '';
    const packageName = typeof body.packageName === 'string' ? body.packageName.trim() : '';
    const sha256 = typeof body.sha256 === 'string' ? body.sha256.trim() : '';

    let parsed: URL;
    try {
      parsed = await validatePublicUrlForSsrf(rawUrl);
    } catch (err) {
      res.status(400).json({
        valid: false,
        error: err instanceof Error ? err.message : 'Invalid URL',
      });
      return;
    }

    let reachable = false;
    let httpStatus = 0;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const probe = await fetch(parsed.toString(), {
        method: 'HEAD',
        redirect: 'manual',
        signal: controller.signal,
      });
      clearTimeout(timeout);
      httpStatus = probe.status;
      reachable = probe.status >= 200 && probe.status < 400;
    } catch {
      reachable = false;
    }

    const assetLinksJson = JSON.stringify(
      [
        {
          relation: ['delegate_permission/common.handle_all_urls'],
          target: {
            namespace: 'android_app',
            package_name: validatePackageName(packageName) ? packageName : 'com.example.app',
            sha256_cert_fingerprints: [sha256 || 'REPLACE_WITH_SHA256_FINGERPRINT'],
          },
        },
      ],
      null,
      2
    );

    res.json({
      valid: true,
      reachable,
      httpStatus,
      origin: parsed.origin,
      assetLinksJson,
    });
  });

  // SSRF-safe live /.well-known/assetlinks.json verification for TWA apps
  app.post('/api/validate/assetlinks', requireAuth, async (req: AuthedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawUrl = typeof body.liveUrl === 'string' ? body.liveUrl.trim() : '';
    const packageName = typeof body.packageName === 'string' ? body.packageName.trim() : '';
    const expectedSha256 = typeof body.sha256 === 'string' ? body.sha256.trim().toUpperCase() : '';

    if (!validatePackageName(packageName) || !expectedSha256) {
      res.status(400).json({ verified: false, error: 'packageName and SHA-256 are required.' });
      return;
    }

    let parsed: URL;
    try {
      parsed = await validatePublicUrlForSsrf(rawUrl);
    } catch (err) {
      res.status(400).json({ verified: false, error: err instanceof Error ? err.message : 'Invalid URL' });
      return;
    }

    const targetUrl = `${parsed.origin}/.well-known/assetlinks.json`;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5500);
      const r = await fetch(targetUrl, { signal: controller.signal });
      clearTimeout(timeout);
      if (!r.ok) {
        res.json({
          verified: false,
          url: targetUrl,
          httpStatus: r.status,
          error: `Server returned HTTP ${r.status} for /.well-known/assetlinks.json`,
        });
        return;
      }
      const list = (await r.json()) as Array<{
        target?: { package_name?: string; sha256_cert_fingerprints?: string[] };
      }>;
      const matched = Array.isArray(list)
        ? list.some(
            (item) =>
              item.target?.package_name === packageName &&
              (item.target?.sha256_cert_fingerprints || []).some(
                (fp) => fp.toUpperCase() === expectedSha256
              )
          )
        : false;

      res.json({
        verified: matched,
        url: targetUrl,
        httpStatus: r.status,
        error: matched ? '' : 'assetlinks.json found, but package_name or SHA-256 fingerprint does not match.',
      });
    } catch (err) {
      res.json({
        verified: false,
        url: targetUrl,
        error: err instanceof Error ? err.message : 'Could not fetch assetlinks.json',
      });
    }
  });

  // Unlimited Build Dispatch with Lazy AppForgeCloud Private Repo Provisioning
  app.post('/api/builds/dispatch', requireAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.user!.uid;
    const body = (req.body || {}) as Record<string, unknown>;
    const appId = body.appId;
    const buildId = body.buildId;
    const packageName = body.packageName;
    const appName = typeof body.appName === 'string' ? body.appName.trim().slice(0, 60) : '';
    const sourceMode = body.sourceMode;
    const webEngine = body.webEngine;
    const minSdk = Number(body.minSdk);
    const targetSdk = Number(body.targetSdk);
    const compileSdk = Number(body.compileSdk);
    const versionCode = Number(body.versionCode);
    const versionName = typeof body.versionName === 'string' ? body.versionName.trim().slice(0, 32) : '1.0.0';
    const buildOutputs = Array.isArray(body.buildOutputs) ? body.buildOutputs.map(String) : ['apk', 'aab'];
    const permissions = Array.isArray(body.permissions) ? body.permissions.map(String) : ['INTERNET'];
    const zipBase64 = typeof body.zipBase64 === 'string' ? body.zipBase64 : '';
    const releaseNotes = typeof body.releaseNotes === 'string' ? body.releaseNotes.trim().slice(0, 480) : '';

    const encryptedGithubPat = typeof body.encryptedGithubPat === 'string' ? body.encryptedGithubPat : '';
    const githubUsername = typeof body.githubUsername === 'string' ? body.githubUsername.trim() : '';
    const githubRepoName =
      typeof body.githubRepoName === 'string' && body.githubRepoName.trim()
        ? body.githubRepoName.trim()
        : 'AppForgeCloud';
    const visibility = body.githubRepoVisibility === 'public' ? 'public' : 'private';
    const encryptedKeystore = typeof body.encryptedKeystore === 'string' ? body.encryptedKeystore : '';

    if (!validateSafeId(appId) || !validateSafeId(buildId) || !validatePackageName(packageName) || !appName) {
      res.status(400).json({ error: 'Invalid build identifiers or packageName.' });
      return;
    }
    if (
      !Number.isFinite(minSdk) ||
      !Number.isFinite(targetSdk) ||
      !Number.isFinite(compileSdk) ||
      compileSdk < targetSdk ||
      minSdk > targetSdk ||
      !Number.isFinite(versionCode) ||
      versionCode < 1
    ) {
      res.status(400).json({ error: 'Invalid SDK or versionCode configuration.' });
      return;
    }

    if (!encryptedGithubPat || !githubUsername) {
      res.json({
        dispatched: true,
        mode: 'preflight-local',
        buildId,
        githubRunId: 0,
        githubRunUrl: '',
        githubRepoUrl: '',
        repoCreatedNow: false,
        message: 'GitHub PAT not connected yet — preflight completed.',
      });
      return;
    }

    let userPat = '';
    try {
      userPat = decryptWithSecret(encryptedGithubPat, getMasterSecret());
    } catch {
      res.status(400).json({ error: 'Could not decrypt GitHub PAT. Please reconnect GitHub.' });
      return;
    }

    try {
      // Lazy creation on first build: creates Private AppForgeCloud + README.md + builder scripts automatically
      const { defaultBranch, repoCreatedNow } = await ensureAppForgeCloudRepoReady(
        userPat,
        githubUsername,
        githubRepoName,
        visibility,
        false
      );

      const tempTag = `temp-input-${buildId}`;
      const ephemeralKey = crypto.randomBytes(24).toString('base64url');

      const releaseRes = await ghApi(userPat, `/repos/${githubUsername}/${githubRepoName}/releases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tag_name: tempTag,
          name: `Temp Input ${buildId}`,
          body: 'Ephemeral build payload; auto-deleted after completion.',
          prerelease: true,
        }),
      });
      if (!releaseRes.ok) {
        const errText = await releaseRes.text();
        res.status(502).json({ error: `Failed to stage build release: ${errText.slice(0, 200)}` });
        return;
      }
      const releaseJson = (await releaseRes.json()) as { id: number };

      const configPayload = JSON.stringify(
        {
          buildId,
          appId,
          ownerUid: uid,
          packageName,
          appName,
          sourceMode,
          webEngine,
          liveUrl: typeof body.liveUrl === 'string' ? body.liveUrl : '',
          minSdk,
          targetSdk,
          compileSdk,
          versionCode,
          versionName,
          orientation: body.orientation || 'portrait',
          fullscreen: Boolean(body.fullscreen),
          deepLinkDomain: typeof body.deepLinkDomain === 'string' ? body.deepLinkDomain : '',
          customUrlScheme: typeof body.customUrlScheme === 'string' ? body.customUrlScheme : '',
          enablePullToRefresh: body.enablePullToRefresh !== false,
          enableOfflineFallback: body.enableOfflineFallback !== false,
          enableFileUploads: body.enableFileUploads !== false,
          enableInAppUpdate: Boolean(body.enableInAppUpdate),
          enableBiometricLock: Boolean(body.enableBiometricLock),
          offlineTitle: typeof body.offlineTitle === 'string' ? body.offlineTitle : '',
          offlineMessage: typeof body.offlineMessage === 'string' ? body.offlineMessage : '',
          statusBarColor: typeof body.statusBarColor === 'string' ? body.statusBarColor : '#0B1120',
          progressBarColor: typeof body.progressBarColor === 'string' ? body.progressBarColor : '#F59E0B',
          permissions,
          admobAppId: typeof body.admobAppId === 'string' ? body.admobAppId : '',
          admobBannerId: typeof body.admobBannerId === 'string' ? body.admobBannerId : '',
          admobInterstitialId: typeof body.admobInterstitialId === 'string' ? body.admobInterstitialId : '',
          enableTestAds: Boolean(body.enableTestAds),
          iconBgColor: typeof body.iconBgColor === 'string' ? body.iconBgColor : '#F59E0B',
          iconText: typeof body.iconText === 'string' ? body.iconText : appName.slice(0, 2).toUpperCase(),
          splashBgColor: typeof body.splashBgColor === 'string' ? body.splashBgColor : '#0B1120',
          logoDataUrl: typeof body.logoDataUrl === 'string' ? body.logoDataUrl : '',
          keystoreSha1: typeof body.keystoreSha1 === 'string' ? body.keystoreSha1 : '',
          keystoreSha256: typeof body.keystoreSha256 === 'string' ? body.keystoreSha256 : '',
        },
        null,
        2
      );

      await fetch(
        `https://uploads.github.com/repos/${githubUsername}/${githubRepoName}/releases/${releaseJson.id}/assets?name=build-config.json`,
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

      if (encryptedKeystore) {
        try {
          const ksPlain = decryptWithSecret(encryptedKeystore, getMasterSecret());
          const reEncrypted = encryptWithSecret(ksPlain, ephemeralKey);
          await fetch(
            `https://uploads.github.com/repos/${githubUsername}/${githubRepoName}/releases/${releaseJson.id}/assets?name=signing-bundle.enc`,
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
        } catch {
          // Proceed unsigned if keystore decryption fails
        }
      }

      if (zipBase64) {
        const zipBuf = Buffer.from(zipBase64, 'base64');
        await fetch(
          `https://uploads.github.com/repos/${githubUsername}/${githubRepoName}/releases/${releaseJson.id}/assets?name=source.zip`,
          {
            method: 'POST',
            headers: {
              Accept: 'application/vnd.github+json',
              Authorization: `Bearer ${userPat}`,
              'Content-Type': 'application/zip',
            },
            body: zipBuf,
          }
        );
      }

      const dispatchRes = await ghApi(
        userPat,
        `/repos/${githubUsername}/${githubRepoName}/actions/workflows/build-apk.yml/dispatches`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ref: defaultBranch,
            inputs: {
              build_id: buildId,
              app_id: appId,
              input_release_tag: tempTag,
              ephemeral_key: ephemeralKey,
              build_outputs: buildOutputs.join(','),
              release_notes: releaseNotes,
            },
          }),
        }
      );

      if (!dispatchRes.ok) {
        const errText = await dispatchRes.text();
        res.status(502).json({ error: `GitHub dispatch failed: ${errText.slice(0, 200)}` });
        return;
      }

      res.json({
        dispatched: true,
        mode: 'github-actions',
        buildId,
        githubRunId: 0,
        githubRunUrl: `https://github.com/${githubUsername}/${githubRepoName}/actions`,
        githubRepoUrl: `https://github.com/${githubUsername}/${githubRepoName}`,
        repoCreatedNow,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Build dispatch error' });
    }
  });

  // Poll build run + step-by-step job progress in User's AppForgeCloud repo
  app.post('/api/builds/status/:buildId', requireAuth, async (req: AuthedRequest, res: Response) => {
    const buildId = req.params.buildId;
    if (!validateSafeId(buildId)) {
      res.status(400).json({ error: 'Invalid buildId' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const encryptedGithubPat = typeof body.encryptedGithubPat === 'string' ? body.encryptedGithubPat : '';
    const githubUsername = typeof body.githubUsername === 'string' ? body.githubUsername.trim() : '';
    const githubRepoName =
      typeof body.githubRepoName === 'string' && body.githubRepoName.trim()
        ? body.githubRepoName.trim()
        : 'AppForgeCloud';

    if (!encryptedGithubPat || !githubUsername) {
      res.json({ configured: false, status: 'queued' });
      return;
    }

    let userPat = '';
    try {
      userPat = decryptWithSecret(encryptedGithubPat, getMasterSecret());
    } catch {
      res.status(400).json({ error: 'Could not decrypt GitHub PAT' });
      return;
    }

    try {
      const runsRes = await ghApi(
        userPat,
        `/repos/${githubUsername}/${githubRepoName}/actions/runs?event=workflow_dispatch&per_page=25`
      );
      if (!runsRes.ok) {
        res.status(502).json({ error: `Could not query ${githubRepoName} Actions runs` });
        return;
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
          (r.display_title && r.display_title.includes(`[${buildId}]`)) ||
          (r.name && r.name.includes(`[${buildId}]`))
      );

      if (!matched) {
        res.json({ configured: true, found: false, status: 'queued', steps: [] });
        return;
      }

      let mappedStatus: 'queued' | 'running' | 'success' | 'failed' = 'queued';
      if (matched.status === 'in_progress') mappedStatus = 'running';
      else if (matched.status === 'completed') {
        mappedStatus = matched.conclusion === 'success' ? 'success' : 'failed';
      }

      // Fetch step-by-step live job progress
      let steps: Array<{ name: string; status: string; conclusion: string | null }> = [];
      try {
        const jobsRes = await ghApi(
          userPat,
          `/repos/${githubUsername}/${githubRepoName}/actions/runs/${matched.id}/jobs`
        );
        if (jobsRes.ok) {
          const jobsJson = (await jobsRes.json()) as {
            jobs?: Array<{ steps?: Array<{ name: string; status: string; conclusion: string | null }> }>;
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
        const outTag = `build-output-${buildId}`;
        const relRes = await ghApi(userPat, `/repos/${githubUsername}/${githubRepoName}/releases/tags/${outTag}`);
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

      res.json({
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
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Status polling error' });
    }
  });

  app.get('/api/kit/download', requireAuth, async (_req: AuthedRequest, res: Response) => {
    try {
      const zipBuf = await generateBuilderRepoZip();
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="AppForgeCloud-kit.zip"');
      res.send(zipBuf);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate builder kit' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AppForge Cloud server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AppForge Cloud server:', err);
  process.exit(1);
});
