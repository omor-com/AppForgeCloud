import forge from 'node-forge';
import firebaseConfig from '../../firebase-applet-config.json';
import type { RevealedKeystoreDetails } from './types.ts';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function formatColonHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(':');
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function importAesKeyFromSecret(secret: string): Promise<CryptoKey> {
  const encoded = new TextEncoder().encode(secret);
  const hash = await crypto.subtle.digest('SHA-256', toArrayBuffer(encoded));
  return crypto.subtle.importKey('raw', hash, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export function getUserVaultSecret(uid: string): string {
  return `AppForgeCloud::StaticVault::v3::${firebaseConfig.projectId}::${uid}`;
}

export function randomUrlSafeSecret(byteLen = 24): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLen));
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export async function encryptWithSecret(plaintext: string, secret: string): Promise<string> {
  const key = await importAesKeyFromSecret(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const encryptedBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv), tagLength: 128 },
    key,
    toArrayBuffer(encoded)
  );
  const encryptedBytes = new Uint8Array(encryptedBuf);
  const ct = encryptedBytes.slice(0, encryptedBytes.length - 16);
  const tag = encryptedBytes.slice(encryptedBytes.length - 16);

  return JSON.stringify({
    v: 1,
    alg: 'aes-256-gcm',
    iv: bytesToBase64(iv),
    ct: bytesToBase64(ct),
    tag: bytesToBase64(tag),
  });
}

export async function decryptWithSecret(payloadStr: string, secret: string): Promise<string> {
  const parsed = JSON.parse(payloadStr) as { iv: string; ct: string; tag: string };
  const key = await importAesKeyFromSecret(secret);
  const iv = base64ToBytes(parsed.iv);
  const ct = base64ToBytes(parsed.ct);
  const tag = base64ToBytes(parsed.tag);
  const combined = new Uint8Array(ct.length + tag.length);
  combined.set(ct, 0);
  combined.set(tag, ct.length);

  const decryptedBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv), tagLength: 128 },
    key,
    toArrayBuffer(combined)
  );
  return new TextDecoder().decode(decryptedBuf);
}

export async function encryptForUser(uid: string, plaintext: string): Promise<string> {
  return encryptWithSecret(plaintext, getUserVaultSecret(uid));
}

export async function decryptForUser(uid: string, payloadStr: string): Promise<string> {
  return decryptWithSecret(payloadStr, getUserVaultSecret(uid));
}

function generateRsaKeyPairAsync(bits = 2048): Promise<forge.pki.rsa.KeyPair> {
  return new Promise((resolve, reject) => {
    forge.pki.rsa.generateKeyPair({ bits }, (err, keypair) => {
      if (err || !keypair) reject(err || new Error('Failed to generate RSA-2048 keypair'));
      else resolve(keypair);
    });
  });
}

export async function generatePkcs12KeystoreInBrowser(params: {
  uid: string;
  packageName: string;
  appName: string;
  alias?: string;
}) {
  const alias = (params.alias || 'release-key').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'release-key';
  const keys = await generateRsaKeyPairAsync(2048);

  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = Array.from(crypto.getRandomValues(new Uint8Array(8)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 25);

  const safeCn = params.appName.replace(/[^\w .-]/g, '').slice(0, 48) || 'AppForgeApp';
  const attrs = [
    { name: 'commonName', value: safeCn },
    { name: 'organizationName', value: params.packageName },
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

  const derStr = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
  const derBytes = new Uint8Array(derStr.length);
  for (let i = 0; i < derStr.length; i++) derBytes[i] = derStr.charCodeAt(i);

  const sha1Buf = await crypto.subtle.digest('SHA-1', toArrayBuffer(derBytes));
  const sha256Buf = await crypto.subtle.digest('SHA-256', toArrayBuffer(derBytes));
  const sha1 = formatColonHex(new Uint8Array(sha1Buf));
  const sha256 = formatColonHex(new Uint8Array(sha256Buf));

  const storePassword = randomUrlSafeSecret(14);
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], storePassword, {
    friendlyName: alias,
    algorithm: '3des',
  });
  const p12DerStr = forge.asn1.toDer(p12Asn1).getBytes();
  const p12Bytes = new Uint8Array(p12DerStr.length);
  for (let i = 0; i < p12DerStr.length; i++) p12Bytes[i] = p12DerStr.charCodeAt(i);
  const keystoreBase64 = bytesToBase64(p12Bytes);

  const ks = {
    format: 'p12' as const,
    alias,
    sha1,
    sha256,
    storePassword,
    keyPassword: storePassword,
    keystoreBase64,
  };

  const encryptedKeystore = await encryptForUser(params.uid, JSON.stringify(ks));
  return {
    alias,
    sha1,
    sha256,
    encryptedKeystore,
  };
}

export async function importKeystoreInBrowser(params: {
  uid: string;
  format: 'p12' | 'jks';
  alias: string;
  storePassword: string;
  keyPassword: string;
  rawBytes: Uint8Array;
}) {
  let sha1 = '';
  let sha256 = '';

  if (params.format === 'p12') {
    let rawBin = '';
    for (let i = 0; i < params.rawBytes.length; i++) {
      rawBin += String.fromCharCode(params.rawBytes[i]);
    }
    const p12Der = forge.util.createBuffer(rawBin);
    const p12Asn1 = forge.asn1.fromDer(p12Der);
    const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, params.storePassword);
    const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });
    const bags = certBags[forge.pki.oids.certBag] || [];
    const cert = bags[0]?.cert;
    if (!cert) {
      throw new Error('No certificate found inside .p12 keystore');
    }
    const derStr = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
    const derBytes = new Uint8Array(derStr.length);
    for (let i = 0; i < derStr.length; i++) derBytes[i] = derStr.charCodeAt(i);
    sha1 = formatColonHex(new Uint8Array(await crypto.subtle.digest('SHA-1', toArrayBuffer(derBytes))));
    sha256 = formatColonHex(new Uint8Array(await crypto.subtle.digest('SHA-256', toArrayBuffer(derBytes))));
  } else {
    sha1 = formatColonHex(new Uint8Array(await crypto.subtle.digest('SHA-1', toArrayBuffer(params.rawBytes))));
    sha256 = formatColonHex(new Uint8Array(await crypto.subtle.digest('SHA-256', toArrayBuffer(params.rawBytes))));
  }

  const keystoreBase64 = bytesToBase64(params.rawBytes);
  const bundle = {
    format: params.format,
    alias: params.alias,
    sha1,
    sha256,
    storePassword: params.storePassword,
    keyPassword: params.keyPassword || params.storePassword,
    keystoreBase64,
  };
  const encryptedKeystore = await encryptForUser(params.uid, JSON.stringify(bundle));
  return {
    alias: params.alias,
    sha1,
    sha256,
    encryptedKeystore,
  };
}

export async function revealKeystoreInBrowser(params: {
  uid: string;
  packageName: string;
  encryptedKeystore: string;
}): Promise<RevealedKeystoreDetails> {
  let plainStr = '';
  try {
    plainStr = await decryptForUser(params.uid, params.encryptedKeystore);
  } catch {
    throw new Error(
      'This signing key was encrypted on an earlier backend instance or cannot be decrypted. Please generate or re-import the keystore for new builds.'
    );
  }

  const plain = JSON.parse(plainStr) as {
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
  return {
    fileName: `${params.packageName}-release.${ext}`,
    format: ext,
    alias: plain.alias,
    sha1: plain.sha1 || '',
    sha256: plain.sha256,
    storePassword: plain.storePassword,
    keyPassword: plain.keyPassword,
    keystoreBase64: plain.keystoreBase64 || plain.p12Base64 || '',
  };
}
