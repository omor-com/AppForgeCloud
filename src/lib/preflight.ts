import JSZip from 'jszip';
import { PLAY_MIN_TARGET_SDK } from './sdkRules.ts';
import type {
  AppProject,
  LanguageCode,
  PolicyCheckItem,
  SourceMode,
  WebEngine,
  ZipInspectionReport,
} from './types.ts';

export async function inspectSourceZip(file: File): Promise<ZipInspectionReport> {
  const zip = await JSZip.loadAsync(file);
  const paths = Object.keys(zip.files).filter((p) => !zip.files[p].dir);

  const hasIndexHtml = paths.some((p) => /(^|\/)index\.html$/i.test(p));
  const hasPackageJson = paths.some((p) => /(^|\/)package\.json$/i.test(p));
  const hasManifestJson = paths.some((p) => /(^|\/)manifest\.json$/i.test(p));
  const hasGradleWrapper = paths.some((p) => /(^|\/)(gradlew|build\.gradle(\.kts)?)$/i.test(p));
  const hasPubspecYaml = paths.some((p) => /(^|\/)pubspec\.yaml$/i.test(p));
  const hasCapacitorConfig = paths.some((p) => /(^|\/)capacitor\.config\.(ts|js|json)$/i.test(p));
  const hasCordovaConfig = paths.some(
    (p) => /(^|\/)config\.xml$/i.test(p) && paths.some((x) => /(^|\/)www\//i.test(x))
  );

  let pkgDepsText = '';
  const pkgPath = paths.find((p) => /(^|\/)package\.json$/i.test(p));
  if (pkgPath) {
    try {
      pkgDepsText = await zip.files[pkgPath].async('string');
    } catch {
      pkgDepsText = '';
    }
  }

  let detectedKind: ZipInspectionReport['detectedKind'] = 'unknown';
  if (hasPubspecYaml) {
    detectedKind = 'flutter';
  } else if (pkgDepsText.includes('"react-native"') || pkgDepsText.includes("'react-native'")) {
    detectedKind = 'react-native';
  } else if (hasCapacitorConfig || pkgDepsText.includes('@capacitor/core')) {
    detectedKind = 'capacitor';
  } else if (hasCordovaConfig) {
    detectedKind = 'cordova';
  } else if (hasGradleWrapper) {
    detectedKind = 'gradle-android';
  } else if (
    hasPackageJson &&
    (pkgDepsText.includes('"vite"') ||
      pkgDepsText.includes('"react"') ||
      pkgDepsText.includes('"vue"') ||
      pkgDepsText.includes('"next"'))
  ) {
    detectedKind = 'web-react-vite';
  } else if (hasIndexHtml) {
    detectedKind = paths.some((p) => /assets\/index-[a-z0-9]+\.js/i.test(p))
      ? 'web-spa'
      : 'web-static';
  }

  const absolutePathWarnings: string[] = [];
  const autoFixes: ZipInspectionReport['autoFixes'] = [];

  const indexPath = paths.find((p) => /(^|\/)index\.html$/i.test(p));
  if (indexPath) {
    const htmlContent = await zip.files[indexPath].async('string');
    if (/(src|href)=["']\/(assets|static|js|css)\//i.test(htmlContent)) {
      absolutePathWarnings.push(
        'index.html references root-relative paths (/assets/...).'
      );
      autoFixes.push({
        bn: 'index.html-এর রুট-রিলেটিভ পাথ (/assets/...) স্বয়ংক্রিয়ভাবে ./assets/-এ রূপান্তরিত হবে',
        en: 'Root-relative paths (/assets/...) in index.html will be normalized to ./assets/',
      });
    }
  }

  if (detectedKind === 'web-react-vite') {
    autoFixes.push({
      bn: 'প্রজেক্ট বিল্ড: ক্লাউড রানারে স্বয়ংক্রিয়ভাবে npm install ও npm run build চালানো হবে',
      en: 'Source build: npm install & npm run build will compile automatically before APK packaging',
    });
  }

  let detectedAgpVersion: string | null = null;
  let detectedSdkHint: number | null = null;
  const gradlePath = paths.find((p) => /(^|\/)build\.gradle(\.kts)?$/i.test(p));
  if (gradlePath) {
    const gradleText = await zip.files[gradlePath].async('string');
    const agpMatch =
      gradleText.match(/com\.android\.tools\.build:gradle:([^\s'"]+)/) ||
      gradleText.match(
        /id\s*\(\s*["']com\.android\.application["']\s*\)\s*version\s*["']([^"']+)["']/
      );
    if (agpMatch) {
      detectedAgpVersion = agpMatch[1];
      autoFixes.push({
        bn: `AGP ${detectedAgpVersion} অনুযায়ী সঠিক JDK (8/11/17) ও Gradle Wrapper স্বয়ংক্রিয়ভাবে ম্যাচ করা হবে`,
        en: `JDK (8/11/17) and Gradle Wrapper will be auto-matched for AGP ${detectedAgpVersion}`,
      });
    }
    const sdkMatch = gradleText.match(/compileSdk(?:Version)?\s*=?\s*(\d+)/);
    if (sdkMatch) detectedSdkHint = Number(sdkMatch[1]);
    autoFixes.push({
      bn: 'local.properties, android:exported ও ডেভেলপার-লিখিত অভ্যন্তরীণ পারমিশন অক্ষত রেখে সেলফ-হিল হবে',
      en: 'Self-heal injects local.properties & android:exported while preserving developer permissions',
    });
  }

  const issues: ZipInspectionReport['issues'] = [];
  if (detectedKind === 'unknown') {
    issues.push({
      level: 'error',
      bn: 'ZIP ফাইলে index.html, package.json, build.gradle বা pubspec.yaml পাওয়া যায়নি।',
      en: 'No index.html, package.json, build.gradle, or pubspec.yaml detected inside archive.',
    });
  }
  if (absolutePathWarnings.length > 0) {
    issues.push({
      level: 'warn',
      bn: 'HTML-এ রুট-রিলেটিভ পাথ (/assets/...) পাওয়া গেছে—ZIP Doctor অটো-ফিক্স করবে।',
      en: 'Root-relative paths (/assets/...) detected — ZIP Doctor will auto-heal.',
    });
  }
  if (file.size > 40 * 1024 * 1024) {
    issues.push({
      level: 'warn',
      bn: 'ফাইলটি ৪০ MB-এর বড়—আপলোডে একটু সময় লাগতে পারে।',
      en: 'Archive exceeds 40 MB; staging upload may take extra time.',
    });
  }
  if (issues.length === 0) {
    issues.push({
      level: 'info',
      bn: 'সোর্স আর্কাইভ বৈধ ও বিল্ডের জন্য প্রস্তুত।',
      en: 'Source archive validated and ready for cloud compilation.',
    });
  }

  return {
    fileName: file.name,
    sizeBytes: file.size,
    totalFiles: paths.length,
    detectedKind,
    hasIndexHtml,
    hasPackageJson,
    hasManifestJson,
    hasGradleWrapper,
    hasPubspecYaml,
    absolutePathWarnings,
    detectedAgpVersion,
    detectedSdkHint,
    issues,
    autoFixes,
  };
}

export async function resizeImageFileToDataUrl(file: File, size = 192): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid PNG or JPG image'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas context unavailable'));

        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

        let dataUrl = canvas.toDataURL('image/png');
        if (dataUrl.length > 130000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function evaluatePlayPolicy(params: {
  packageName: string;
  sourceMode: SourceMode;
  webEngine: WebEngine;
  liveUrl: string;
  deepLinkDomain: string;
  minSdk: number;
  targetSdk: number;
  compileSdk: number;
  admobAppId: string;
  admobBannerId: string;
  admobInterstitialId: string;
  enableTestAds: boolean;
  permissions: string[];
  hasKeystore: boolean;
  zipReport: ZipInspectionReport | null;
}): PolicyCheckItem[] {
  const items: PolicyCheckItem[] = [];

  const pkgValid = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(params.packageName);
  items.push({
    id: 'package-name',
    status: pkgValid ? 'pass' : 'fail',
    titleBn: 'Package Name বৈধতা',
    titleEn: 'Package Name Format',
    detailBn: pkgValid
      ? `${params.packageName} ফরম্যাট সঠিক (প্রথম বিল্ডের পর অপরিবর্তনীয়)।`
      : 'অবৈধ package name (যেমন com.company.myapp ব্যবহার করুন)।',
    detailEn: pkgValid
      ? `${params.packageName} is valid (permanent after first build).`
      : 'Invalid package name (must use reverse-domain like com.company.myapp).',
  });

  if (params.targetSdk < PLAY_MIN_TARGET_SDK) {
    items.push({
      id: 'target-sdk',
      status: 'warn',
      titleBn: 'Google Play Target SDK শর্ত',
      titleEn: 'Google Play Target SDK',
      detailBn: `targetSdk ${params.targetSdk} — নতুন Play Store রিলিজের জন্য API ${PLAY_MIN_TARGET_SDK}+ প্রয়োজন।`,
      detailEn: `targetSdk ${params.targetSdk} is below Play Store API ${PLAY_MIN_TARGET_SDK} baseline.`,
    });
  } else {
    items.push({
      id: 'target-sdk',
      status: 'pass',
      titleBn: 'Google Play Target SDK শর্ত',
      titleEn: 'Google Play Target SDK',
      detailBn: `targetSdk ${params.targetSdk} এবং compileSdk ${params.compileSdk} Play Store নীতিসম্মত।`,
      detailEn: `targetSdk ${params.targetSdk} & compileSdk ${params.compileSdk} meet Play Store requirements.`,
    });
  }

  if (params.compileSdk < params.targetSdk) {
    items.push({
      id: 'compile-sdk',
      status: 'fail',
      titleBn: 'Compile SDK সামঞ্জস্য',
      titleEn: 'Compile SDK Alignment',
      detailBn: 'compileSdk অবশ্যই targetSdk-এর সমান বা বড় হতে হবে।',
      detailEn: 'compileSdk must be >= targetSdk.',
    });
  }

  if (params.sourceMode === 'live-url') {
    const isHttps = /^https:\/\/.+/i.test(params.liveUrl.trim());
    items.push({
      id: 'twa-https',
      status: isHttps ? 'pass' : 'fail',
      titleBn: 'লাইভ URL HTTPS যাচাই',
      titleEn: 'Live URL HTTPS Check',
      detailBn: isHttps
        ? 'HTTPS URL বৈধ। ফুলস্ক্রিন TWA চাইলে /.well-known/assetlinks.json হোস্ট করুন।'
        : 'লাইভ মোডের জন্য অবশ্যই বৈধ https:// URL দিতে হবে।',
      detailEn: isHttps
        ? 'Valid HTTPS origin. Host /.well-known/assetlinks.json for fullscreen TWA.'
        : 'Valid https:// origin URL is required.',
    });
  } else if (params.zipReport) {
    const badZip = params.zipReport.detectedKind === 'unknown';
    items.push({
      id: 'zip-check',
      status: badZip ? 'fail' : 'pass',
      titleBn: 'ZIP সোর্স যাচাই',
      titleEn: 'ZIP Archive Verification',
      detailBn: badZip
        ? 'ZIP-এ index.html, package.json বা Gradle/Flutter প্রজেক্ট পাওয়া যায়নি।'
        : `শনাক্তকৃত প্রজেক্ট: ${params.zipReport.detectedKind} (${params.zipReport.totalFiles} ফাইল)।`,
      detailEn: badZip
        ? 'Missing index.html, package.json, or Gradle/Flutter root inside ZIP.'
        : `Detected ${params.zipReport.detectedKind} (${params.zipReport.totalFiles} files).`,
    });
  }

  if (params.admobAppId.trim()) {
    const admobOk = /^ca-app-pub-\d{16}~\d{10}$/.test(params.admobAppId.trim());
    const bannerOk =
      !params.admobBannerId.trim() ||
      /^ca-app-pub-\d{16}\/\d{10}$/.test(params.admobBannerId.trim());
    const interOk =
      !params.admobInterstitialId.trim() ||
      /^ca-app-pub-\d{16}\/\d{10}$/.test(params.admobInterstitialId.trim());
    const allOk = admobOk && bannerOk && interOk;

    items.push({
      id: 'admob-id',
      status: allOk ? (params.enableTestAds ? 'warn' : 'pass') : 'fail',
      titleBn: 'Google AdMob কনফিগারেশন',
      titleEn: 'Google AdMob Configuration',
      detailBn: !allOk
        ? 'AdMob App ID (~) বা Unit ID (/) ফরম্যাট সঠিক নয়।'
        : params.enableTestAds
          ? 'Test Ads চালু আছে—Play Store রিলিজের আগে বন্ধ করুন।'
          : 'প্রোডাকশন AdMob ID ও Unit ID বৈধ।',
      detailEn: !allOk
        ? 'Invalid AdMob App ID (~) or Ad Unit ID (/) format.'
        : params.enableTestAds
          ? 'Test Ads enabled — switch off before Play Store release.'
          : 'Production AdMob IDs validated.',
    });
  }

  if (params.deepLinkDomain.trim()) {
    const cleanHost = /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(params.deepLinkDomain.trim());
    items.push({
      id: 'deeplink',
      status: cleanHost ? 'pass' : 'warn',
      titleBn: 'Deep Link ডোমেইন',
      titleEn: 'Deep Link Domain',
      detailBn: cleanHost
        ? `${params.deepLinkDomain} ডোমেইনের জন্য Android App Links ইনজেক্ট হবে।`
        : 'শুধু ডোমেইন নাম লিখুন (যেমন shop.example.com)।',
      detailEn: cleanHost
        ? `Android App Links intent filter configured for ${params.deepLinkDomain}.`
        : 'Enter hostname only without https:// (e.g. shop.example.com).',
    });
  }

  const restrictedPerms = params.permissions.filter((p) =>
    ['ACCESS_BACKGROUND_LOCATION', 'SEND_SMS'].includes(p)
  );
  if (restrictedPerms.length > 0) {
    items.push({
      id: 'restricted-perms',
      status: 'warn',
      titleBn: 'সীমাবদ্ধ Play Store পারমিশন',
      titleEn: 'Restricted Play Permissions',
      detailBn: `${restrictedPerms.join(', ')} সাইডলোড APK-তে কাজ করবে, তবে Play Console-এ বিশেষ অনুমতি ফর্ম লাগবে।`,
      detailEn: `${restrictedPerms.join(', ')} work in sideloaded APKs, but require special Play Console declaration forms.`,
    });
  }

  const sensitivePerms = params.permissions.filter((p) =>
    ['CAMERA', 'RECORD_AUDIO', 'ACCESS_FINE_LOCATION', 'READ_MEDIA_IMAGES', 'READ_CONTACTS'].includes(p)
  );
  if (sensitivePerms.length > 0) {
    items.push({
      id: 'sensitive-perms',
      status: 'warn',
      titleBn: 'সংবেদনশীল পারমিশন ও Data Safety',
      titleEn: 'Sensitive Permissions & Data Safety',
      detailBn: `${sensitivePerms.join(', ')} ব্যবহারের জন্য Play Console-এ Privacy Policy ও Data Safety দিন।`,
      detailEn: `${sensitivePerms.join(', ')} require Play Console Data Safety & Privacy Policy declarations.`,
    });
  }

  items.push({
    id: 'keystore-check',
    status: params.hasKeystore ? 'pass' : 'warn',
    titleBn: 'রিলিজ সাইনিং Keystore',
    titleEn: 'Release Signing Keystore',
    detailBn: params.hasKeystore
      ? 'এনক্রিপ্টেড রিলিজ Keystore সংযুক্ত আছে।'
      : 'ধাপ ৪-এ অটো Keystore তৈরি করুন বা নিজস্ব .p12/.jks আপলোড করুন।',
    detailEn: params.hasKeystore
      ? 'Encrypted release keystore attached and locked.'
      : 'Generate or upload a release keystore in Step 4 before launching build.',
  });

  return items;
}

export function buildPrivacyPolicyHtml(app: Pick<AppProject, 'appName' | 'packageName' | 'permissions' | 'admobAppId'>): string {
  const permsHtml = app.permissions.map((p) => `<li><code>android.permission.${p}</code></li>`).join('\n      ');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Privacy Policy — ${app.appName}</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 760px; margin: 40px auto; padding: 0 20px; line-height: 1.65; color: #0f172a; }
    h1 { font-size: 1.75rem; } code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; }
  </style>
</head>
<body>
  <h1>Privacy Policy — ${app.appName}</h1>
  <p><strong>Package Identifier:</strong> <code>${app.packageName}</code></p>
  <p>${app.appName} values user privacy and only requests device permissions necessary to deliver core application features.</p>
  <h2>Requested Permissions</h2>
  <ul>
      ${permsHtml}
  </ul>
  <h2>Advertising & Third-Party SDKs</h2>
  <p>${app.admobAppId ? 'This app integrates Google AdMob to display advertisements subject to Google privacy standards.' : 'This application does not embed third-party ad network SDKs.'}</p>
</body>
</html>`;
}

export function buildDataSafetySummary(app: Pick<AppProject, 'permissions' | 'admobAppId'>) {
  return {
    collectsOrSharesData: Boolean(app.admobAppId) || app.permissions.some((p) => ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'READ_CONTACTS'].includes(p)),
    encryptedInTransit: true,
    locationAccess: app.permissions.some((p) => p.includes('LOCATION')),
    cameraOrMic: app.permissions.some((p) => p === 'CAMERA' || p === 'RECORD_AUDIO'),
    adMobEnabled: Boolean(app.admobAppId),
  };
}

export function getAppHealthAlerts(app: AppProject, lang: LanguageCode): string[] {
  const alerts: string[] = [];
  if (app.targetSdk < PLAY_MIN_TARGET_SDK) {
    alerts.push(
      lang === 'bn'
        ? `Target SDK (${app.targetSdk}) Play Store API ${PLAY_MIN_TARGET_SDK}-এর নিচে`
        : `Target SDK (${app.targetSdk}) below API ${PLAY_MIN_TARGET_SDK}`
    );
  }
  if (app.admobAppId && app.enableTestAds) {
    alerts.push(
      lang === 'bn'
        ? 'AdMob Test Ads এখনো চালু আছে'
        : 'AdMob Test Ads still enabled'
    );
  }
  if (app.sourceMode === 'live-url' && app.webEngine === 'twa') {
    alerts.push(
      lang === 'bn'
        ? 'TWA ফুলস্ক্রিনের জন্য সাইটে assetlinks.json যাচাই করুন'
        : 'Verify assetlinks.json on domain for TWA fullscreen'
    );
  }
  return alerts;
}

function renderIconCanvasBlob(
  bgColor: string,
  iconText: string,
  logoDataUrl: string,
  size: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return reject(new Error('Canvas unavailable'));

    const radius = Math.round(size * 0.22);
    ctx.beginPath();
    ctx.roundRect(0, 0, size, size, radius);
    ctx.clip();

    if (logoDataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, size, size);
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Failed to encode icon PNG'));
        }, 'image/png');
      };
      img.onerror = () => {
        ctx.fillStyle = bgColor || '#F59E0B';
        ctx.fillRect(0, 0, size, size);
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Failed to encode icon PNG'));
        }, 'image/png');
      };
      img.src = logoDataUrl;
      return;
    }

    ctx.fillStyle = bgColor || '#F59E0B';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#0B1120';
    ctx.font = `700 ${Math.round(size * 0.42)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((iconText || 'AF').slice(0, 3).toUpperCase(), size / 2, size / 2 + size * 0.02);

    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode icon PNG'));
    }, 'image/png');
  });
}

function renderFeatureGraphicBlob(bgColor: string, appName: string, packageName: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 500;
    const ctx = canvas.getContext('2d');
    if (!ctx) return reject(new Error('Canvas unavailable'));

    ctx.fillStyle = '#0B1120';
    ctx.fillRect(0, 0, 1024, 500);

    ctx.fillStyle = bgColor || '#F59E0B';
    ctx.fillRect(0, 0, 14, 500);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 58px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(appName || 'AppForge App', 72, 230);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 26px "JetBrains Mono", monospace';
    ctx.fillText(packageName || 'com.example.app', 72, 290);

    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode feature graphic'));
    }, 'image/png');
  });
}

export async function generateStoreListingPackageZip(
  app: Pick<
    AppProject,
    | 'appId'
    | 'appName'
    | 'packageName'
    | 'versionCode'
    | 'versionName'
    | 'minSdk'
    | 'targetSdk'
    | 'compileSdk'
    | 'sourceMode'
    | 'webEngine'
    | 'liveUrl'
    | 'orientation'
    | 'fullscreen'
    | 'permissions'
    | 'admobAppId'
    | 'enableTestAds'
    | 'iconBgColor'
    | 'iconText'
    | 'splashBgColor'
    | 'logoDataUrl'
    | 'keystoreSha256'
  >
): Promise<Blob> {
  const zip = new JSZip();

  const densities: Array<[string, number]> = [
    ['mipmap-mdpi/ic_launcher.png', 48],
    ['mipmap-hdpi/ic_launcher.png', 72],
    ['mipmap-xhdpi/ic_launcher.png', 96],
    ['mipmap-xxhdpi/ic_launcher.png', 144],
    ['mipmap-xxxhdpi/ic_launcher.png', 192],
    ['play-store/icon-512x512.png', 512],
  ];

  for (const [pathName, size] of densities) {
    const blob = await renderIconCanvasBlob(app.iconBgColor, app.iconText, app.logoDataUrl, size);
    zip.file(pathName, blob);
  }

  const featureBlob = await renderFeatureGraphicBlob(
    app.splashBgColor || app.iconBgColor,
    app.appName,
    app.packageName
  );
  zip.file('play-store/feature-graphic-1024x500.png', featureBlob);

  zip.file(
    'play-store/assetlinks.json',
    JSON.stringify(
      [
        {
          relation: ['delegate_permission/common.handle_all_urls'],
          target: {
            namespace: 'android_app',
            package_name: app.packageName,
            sha256_cert_fingerprints: [app.keystoreSha256 || 'REPLACE_WITH_SHA256'],
          },
        },
      ],
      null,
      2
    )
  );

  zip.file('play-store/privacy-policy.html', buildPrivacyPolicyHtml(app));
  zip.file(
    'play-store/data-safety-guide.json',
    JSON.stringify(buildDataSafetySummary(app), null, 2)
  );

  zip.file(
    'android-config-preview/build.gradle.kts',
    `android {\n` +
      `    namespace = "${app.packageName}"\n` +
      `    compileSdk = ${app.compileSdk}\n\n` +
      `    defaultConfig {\n` +
      `        applicationId = "${app.packageName}"\n` +
      `        minSdk = ${app.minSdk}\n` +
      `        targetSdk = ${app.targetSdk}\n` +
      `        versionCode = ${app.versionCode}\n` +
      `        versionName = "${app.versionName}"\n` +
      `    }\n` +
      `}\n`
  );

  const manifestPerms = app.permissions
    .map((p) => `    <uses-permission android:name="android.permission.${p}" />`)
    .join('\n');

  zip.file(
    'android-config-preview/AndroidManifest.xml',
    `<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n` +
      `${manifestPerms}\n` +
      `    <application android:label="${app.appName}" android:icon="@mipmap/ic_launcher">\n` +
      (app.admobAppId
        ? `        <meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="${app.admobAppId}" />\n`
        : '') +
      `    </application>\n` +
      `</manifest>\n`
  );

  return zip.generateAsync({ type: 'blob' });
}
