# ZIP থেকে APK/AAB অটো-বিল্ড সিস্টেম: ব্লুপ্রিন্ট

এই ডকুমেন্টে একটি সিস্টেমের পরিকল্পনা দেওয়া আছে, যেখানে:

- একটি ওয়েব অ্যাপের ZIP থেকে সাইন করা APK ও AAB তৈরি হবে
- বিল্ডের আগে Android-এর Target SDK ও Minimum SDK নিজে সিলেক্ট করা যাবে
- বিল্ড হওয়ার পর কোন সেটিং বদলানো যাবে আর কোনটি স্থায়ী, তা স্পষ্টভাবে জানা থাকবে
- GitHub Actions ও GitHub REST API দিয়ে বিল্ড চালানো হবে
- প্যানেল থেকে যে কেউ বিল্ড চালাতে পারবে এবং আপডেট দিতে পারবে

---

## ১. সিস্টেমের সামগ্রিক ছবি

```
[প্যানেল (HTML)]
      |  ZIP + config
      v
[Worker / সার্ভারলেস প্রক্সি]  ---- GitHub token এখানে লুকানো
      |  workflow_dispatch (REST API)
      v
[GitHub Actions রিপো]
      |  ১. ZIP যাচাই
      |  ২. config থেকে Android প্রজেক্ট তৈরি
      |  ৩. Gradle দিয়ে AAB + APK
      |  ৪. keystore দিয়ে সাইন
      |  ৫. Play Store asset প্যাকেজ
      |  ৬. artifact / release হিসেবে আউটপুট
      v
[ডাউনলোড বা Play Console-এ আপলোড]
```

---

## ২. Build-time সেটিং (বিল্ডের সময় সিলেক্ট করা যাবে)

প্যানেলের ফর্মে এই ফিল্ডগুলো থাকবে। প্রতিটি বিল্ডে আলাদা মান দেওয়া যাবে।

| ফিল্ড | উদাহরণ | ব্যাখ্যা |
|---|---|---|
| `minSdk` | `24` | সর্বনিম্ন Android ভার্সন। এর নিচের ডিভাইসে অ্যাপ ইনস্টল হবে না |
| `targetSdk` | `35` | যে ভার্সনের আচরণে অ্যাপ চলবে। Play Store-এর নতুন অ্যাপের জন্য সাম্প্রতিক লেভেল লাগে |
| `compileSdk` | `35` | বিল্ড করার SDK। সাধারণত `targetSdk`-এর সমান বা বেশি রাখা হয় |
| `versionCode` | `3` | প্রতি আপডেটে বাড়াতে হবে (প্যানেল নিজে বাড়াবে) |
| `versionName` | `1.2.0` | ব্যবহারকারীর দেখার ভার্সন |
| `buildType` | `apk` / `aab` / `both` | কোন আউটপুট চাই |
| `webEngine` | `twa` / `capacitor` / `webview` | ZIP কীভাবে অ্যাপে মোড়ানো হবে |
| `orientation` | `portrait` / `landscape` / `auto` | স্ক্রিন ওরিয়েন্টেশন |
| `fullscreen` | `true` / `false` | স্ট্যাটাস বার লুকানো কিনা |
| `permissions` | `INTERNET`, `CAMERA`... | শুধু যা দরকার তাই |
| `admobAppId` | `ca-app-pub-...~...` | AdMob App ID (না থাকলে বিজ্ঞাপন বন্ধ) |
| `enableTestAds` | `true` | টেস্ট বিজ্ঞাপন ID ব্যবহার, প্রকাশের আগে বন্ধ রাখতে হবে |

### minSdk ও targetSdk সম্পর্কে গুরুত্বপূর্ণ নোট

- `minSdk` বাড়ালে পুরনো ডিভাইসের ব্যবহারকারী হারাতে পারেন। কমালে WebView ও Android API-র কিছু ফিচার সমস্যা করতে পারে, তাই প্যানেলে নির্বাচিত মানের সাথে সতর্কবার্তা দেখানো উচিত।
- `targetSdk` Google-এর বর্তমান নিয়মে সময়ে সময়ে বাধ্যতামূলকভাবে বাড়াতে হয়। প্যানেলে এর নিচের মান নির্বাচন করলে সতর্কবার্তা বা বিল্ড ব্লক করার নিয়ম রাখুন।
- প্যানেল `minSdk` ও `targetSdk`-এর তালিকা একটি JSON ফাইলে রাখবে, যাতে ভবিষ্যতে সেটি শুধু একটি ফাইল বদলে আপডেট করা যায়।

---

## ৩. বিল্ড হওয়ার পর কী বদলানো যাবে, কী যাবে না

এটি সিস্টেমের সবচেয়ে গুরুত্বপূর্ণ অংশ। প্যানেলে এই তালিকাটি দেখাতে হবে।

### স্থায়ী (একবার সেট হলে বদলানো যাবে না)

| ফিল্ড | কারণ |
|---|---|
| `packageName` (যেমন `com.yourname.myapp`) | Play Store এটিকে অ্যাপের পরিচয় হিসেবে ধরে। বদলালে নতুন অ্যাপ হয়ে যাবে |
| Signing key (keystore) | একই key দিয়ে সাইন না হলে Play Store আপডেট গ্রহণ করবে না। এটি হারালে আপডেট বন্ধ হয়ে যায় |
| অ্যাপের প্রজেক্ট ID (সিস্টেমের ভেতরে) | প্রতিটি অ্যাপের স্থায়ী পরিচয়, ইতিহাস ও keystore এর সাথে যুক্ত |

### পরিবর্তনযোগ্য (আপডেট দিয়ে বদলানো যাবে)

| ফিল্ড | আপডেট নোট |
|---|---|
| `versionCode` | প্রতি আপডেটে অবশ্যই বাড়তে হবে, কমানো যাবে না |
| `versionName` | যেকোনো সময় বদলানো যাবে |
| অ্যাপের নাম (app label) | বদলানো যাবে |
| আইকন ও Play Store asset | বদলানো যাবে |
| ওয়েব কোড (ZIP) | নতুন ZIP দিলে নতুন build |
| `minSdk` | বদলানো যাবে, তবে ব্যবহারকারীর ওপর প্রভাব পড়ে (ওপরের নোট দেখুন) |
| `targetSdk` | বদলানো যাবে, তবে Play-এর নিয়মের নিচে যাওয়া যাবে না |
| Permission | বদলানো যাবে, নতুন permission-এর জন্য ব্যবহারকারীর অনুমতি আবার লাগতে পারে |
| AdMob ID | বদলানো যাবে |
| Orientation, fullscreen | বদলানো যাবে |

প্যানেলে একটি নিয়ম থাকবে: স্থায়ী ফিল্ড শুধু প্রথম বিল্ডে এডিট করা যাবে। পরের বিল্ডে সেগুলো লক থাকবে এবং শুধু দেখানো হবে।

---

## ৪. Config ফাইলের কাঠামো

প্রতিটি অ্যাপের জন্য রিপোতে একটি ফাইল থাকবে, যেমন `apps/<appId>/config.json`:

```json
{
  "appId": "myapp-001",
  "immutable": {
    "packageName": "com.yourname.myapp",
    "createdAt": "2026-12-05"
  },
  "mutable": {
    "appName": "আমার অ্যাপ",
    "versionCode": 3,
    "versionName": "1.2.0",
    "minSdk": 24,
    "targetSdk": 35,
    "compileSdk": 35,
    "webEngine": "twa",
    "orientation": "portrait",
    "fullscreen": false,
    "permissions": ["INTERNET"],
    "admobAppId": "",
    "enableTestAds": true,
    "buildOutputs": ["apk", "aab"]
  }
}
```

- `immutable` অংশে লেখা কেউ বদলাতে পারবে না। GitHub Action শুধু পড়বে।
- `mutable` অংশ প্যানেল থেকে আপডেট হবে।
- ZIP-এর সাথে `app/` ফোল্ডারে ওয়েব কোড থাকবে (`index.html`, `manifest.json`, assets)।

---

## ৫. GitHub Actions ওয়ার্কফ্লো

### ট্রিগার

- `workflow_dispatch` — প্যানেল বা API থেকে চালানো হবে। ইনপুট হিসেবে `appId`, `buildOutputs`, `minSdk`, `targetSdk` ইত্যাদি যাবে।
- ইনপুট সীমিত রাখুন, কারণ GitHub `workflow_dispatch`-এর ইনপুট সংখ্যা ও আকারে সীমা আছে। বড় ZIP সরাসরি ইনপুটে না দিয়ে আগে একটি স্টোরেজে (যেমন GitHub Release asset বা R2/S3) রাখুন এবং ইনপুটে শুধু URL দিন।

### ধাপসমূহ

1. **Checkout** — রিপো ও ZIP ডাউনলোড।
2. **Validate** — `index.html` আছে কিনা, manifest আছে কিনা, মানগুলো বৈধ কিনা (যেমন `minSdk` তালিকায় আছে কিনা)।
3. **Immutable চেক** — আগের বিল্ডের সাথে `packageName` মিলছে কিনা। না মিললে বিল্ড বন্ধ।
4. **Generate** — config থেকে `AndroidManifest.xml`, `strings.xml`, `build.gradle` (minSdk/targetSdk সহ), আইকন তৈরি।
5. **Build** — Gradle দিয়ে AAB ও/বা APK। GitHub-এর Ubuntu runner-এ Android SDK আগে থেকে থাকে।
6. **Sign** — keystore GitHub Secrets-এ base64 আকারে থাকবে। বিল্ডের সময় decode করে সাইন, শেষে মুছে ফেলা।
7. **Package listing** — আইকন, feature graphic, description ও privacy policy খসড়া একটি ZIP-এ।
8. **Output** — Artifact হিসেবে সংরক্ষণ এবং GitHub Release তৈরি।
9. **Optional upload** — Google Play Developer API বা `r0adkll/upload-google-play` দিয়ে internal testing track-এ আপলোড।

### Secrets (GitHub Settings → Secrets)

- `ANDROID_KEYSTORE_BASE64` — keystore ফাইল
- `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`
- `PLAY_SERVICE_ACCOUNT_JSON` — যদি অটো-আপলোড চান
- `GITHUB_TOKEN` স্বয়ংক্রিয়ভাবে থাকে, আলাদা করে লাগে না

Secrets কখনো রিপোতে কমিট করবেন না।

---

## ৬. GitHub REST API দিয়ে বিল্ড চালানো

### প্রক্রিয়া

প্যানেল সরাসরি GitHub-এর কাছে যাবে না, কারণ token ব্রাউজারে ফাঁস হবে। একটি ছোট প্রক্সি (Cloudflare Worker বা Vercel Function) ব্যবহার করুন:

1. প্যানেল → Worker-এ ZIP URL ও config পাঠায়।
2. Worker ব্যবহারকারীর লগইন/পাসওয়ার্ড যাচাই করে (কে বিল্ড চালাতে পারবে)।
3. Worker GitHub API-তে `workflow_dispatch` পাঠায়।
4. Worker run ID ফেরত দেয়। প্যানেল status polling করে।

### API কল উদাহরণ

```bash
curl -X POST \
  -H "Accept: application/vnd.github+json" \
  -H "Authorization: Bearer $GITHUB_PAT" \
  https://api.github.com/repos/OWNER/REPO/actions/workflows/build-apk.yml/dispatches \
  -d '{
    "ref": "main",
    "inputs": {
      "appId": "myapp-001",
      "zipUrl": "https://example.com/uploads/myapp.zip",
      "buildOutputs": "aab,apk"
    }
  }'
```

### Status ও ডাউনলোড

- চলমান run দেখতে: `GET /repos/OWNER/REPO/actions/runs?event=workflow_dispatch`
- Artifact বা Release-এর লিংক সংগ্রহ করে প্যানেলে দেখানো।
- Personal Access Token-এর জন্য fine-grained token ব্যবহার করুন, শুধু এই রিপোর `Actions` ও `Contents` পারমিশন দিয়ে।

---

## ৭. প্যানেলের ফিচার

- **অ্যাপের তালিকা** — প্রতিটি অ্যাপের বর্তমান version, সর্বশেষ build, status
- **নতুন অ্যাপ** — নাম, packageName, ZIP আপলোড, minSdk/targetSdk সিলেক্ট
- **আপডেট** — নতুন ZIP দিলে versionCode অটো বাড়বে, মুখ্য সেটিং আগের মতো থাকবে
- **বিল্ড ইতিহাস** — কোন বিল্ড কখন, কোন SDK-তে, কার দ্বারা
- **ডাউনলোড** — APK, AAB, listing asset
- **Immutable ফিল্ড লক** — স্থায়ী ফিল্ড শুধু প্রথম বিল্ডে এডিটযোগ্য
- **অনুমতি ব্যবস্থাপনা** — কে বিল্ড চালাতে পারবে, কে শুধু দেখতে পারবে
- **Rollback** — আগের সফল build-এর AAB আবার আপলোড

---

## ৮. আপডেট ফ্লোর ধাপ

1. প্যানেলে অ্যাপ বেছে নিন।
2. নতুন ZIP আপলোড বা বর্তমান ZIP-এর সংশোধিত সংস্করণ দিন।
3. পরিবর্তনযোগ্য ফিল্ড (যেমন minSdk, versionName) চাইলে বদলান। স্থায়ী ফিল্ড লক থাকবে।
4. `versionCode` স্বয়ংক্রিয়ভাবে +1 হবে।
5. বিল্ড চলবে একই keystore দিয়ে।
6. সফল হলে AAB internal track-এ যাবে, তারপর production-এ প্রোমোট করা হবে।

---

## ৯. যা যোগ করা যেতে পারে

- **একাধিক অ্যাপ** — একটি রিপোতে অনেক অ্যাপের config
- **Automatic screenshot** — Playwright দিয়ে ওয়েব অ্যাপের screenshot
- **Bengali/English localization** — `strings.xml` দুই ভাষায়
- **Crash reporting** — Firebase Crashlytics অপশনাল
- **Store listing টেমপ্লেট** — বিবরণ ও privacy policy-র খসড়া
- **Validation lint** — বিল্ডের আগে HTML/JS/manifest যাচাই
- **Rate limit ও কোটা** — GitHub Actions মিনিট ও API কল সীমা মনিটর

---

## ১০. ঝুঁকি ও সতর্কতা

- **Keystore হারানো** — সবচেয়ে বড় ঝুঁকি। একাধিক নিরাপদ ব্যাকআপ রাখুন এবং Play App Signing ব্যবহার করুন।
- **Play নীতি** — শুধু ওয়েবভিউ দিয়ে মোড়ানো পাতলা অ্যাপ রিজেক্ট হতে পারে। প্রতিটি অ্যাপে আসল কার্যকারিতা থাকা দরকার।
- **অনেক অ্যাপ, অনেক বিজ্ঞাপন** — স্প্যাম বা নীতি লঙ্ঘনের ঝুঁকি বাড়ে। প্রতিটি অ্যাপের আলাদা পরিচয় ও মান রাখুন।
- **Token নিরাপত্তা** — GitHub token ও Play service account কখনো ব্রাউজারে বা রিপোতে নয়।
- **Package name** — একবার প্রকাশের পর বদলানো যায় না। প্রথম বিল্ডে ভালোভাবে যাচাই করুন।

---

## ১১. পরবর্তী ধাপ

1. রিপো তৈরি: `apk-builder` (একটি GitHub repo)
2. `build-apk.yml` ওয়ার্কফ্লো লেখা
3. `config.json` টেমপ্লেট ও `targetSdk`/`minSdk` তালিকা
4. Cloudflare Worker প্রক্সি
5. প্যানেল (single-file HTML)
6. একটি টেস্ট অ্যাপ দিয়ে প্রথম end-to-end বিল্ড

প্রতিটি ধাপের কোড চাইলে বলুন, কোন ধাপ থেকে শুরু করবেন।
