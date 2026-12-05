import { useState } from 'react';
import {
  CheckCircle2,
  FileArchive,
  GitBranch,
  KeyRound,
  Languages,
  Lock,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { t } from '../lib/i18n.ts';
import { inspectSourceZip } from '../lib/preflight.ts';
import type { LanguageCode, ZipInspectionReport } from '../lib/types.ts';
import { DonateButton } from './DonateButton.tsx';

interface LandingShowcaseProps {
  lang: LanguageCode;
  languageSelected: boolean;
  signingIn: boolean;
  authError: string;
  onChooseLanguage: (lang: LanguageCode) => void;
  onSignIn: () => void;
}

export function LandingShowcase({
  lang,
  languageSelected,
  signingIn,
  authError,
  onChooseLanguage,
  onSignIn,
}: LandingShowcaseProps) {
  const dict = t(lang);

  // Interactive Try-Without-Login Sandbox state
  const [sandboxName, setSandboxName] = useState('Amar Shop');
  const [sandboxColor, setSandboxColor] = useState('#F59E0B');
  const [sandboxSplash, setSandboxSplash] = useState('#0B1120');
  const [sandboxReport, setSandboxReport] = useState<ZipInspectionReport | null>(null);
  const [sandboxErr, setSandboxErr] = useState('');

  const handleSandboxZip = async (file: File | null) => {
    if (!file) return;
    setSandboxErr('');
    try {
      const report = await inspectSourceZip(file);
      setSandboxReport(report);
    } catch (err) {
      setSandboxErr(err instanceof Error ? err.message : 'Unable to inspect ZIP');
    }
  };

  // First-Screen Language Selection Gate
  if (!languageSelected) {
    return (
      <div className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-lg bg-[#111827] border border-slate-800 rounded-2xl p-8 space-y-7 text-center">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-mono text-amber-400">
              <Languages className="w-4 h-4" />
              <span>AppForge Cloud · Universal APK & AAB Studio</span>
            </div>
            <h1 className="text-2xl font-semibold text-slate-100">
              আপনার ভাষা নির্বাচন করুন / Choose Your Language
            </h1>
            <p className="text-xs text-slate-400 leading-relaxed">
              প্রথমে বাংলা অথবা English বেছে নিন — অ্যাকাউন্ট খোলার আগেই দেখতে পারবেন প্ল্যাটফর্মটি কীভাবে কাজ করে।
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onChooseLanguage('bn')}
              className="p-5 rounded-xl bg-slate-950 border border-slate-800 hover:border-amber-500 text-left transition-colors group"
            >
              <div className="text-base font-semibold text-slate-100 group-hover:text-amber-400">
                বাংলা (Bangla)
              </div>
              <div className="text-xs text-slate-400 mt-1">
                সম্পূর্ণ বাংলা ইন্টারফেস, গাইড ও বাংলা এরর ডায়াগনোসিস
              </div>
            </button>

            <button
              type="button"
              onClick={() => onChooseLanguage('en')}
              className="p-5 rounded-xl bg-slate-950 border border-slate-800 hover:border-amber-500 text-left transition-colors group"
            >
              <div className="text-base font-semibold text-slate-100 group-hover:text-amber-400">
                English
              </div>
              <div className="text-xs text-slate-400 mt-1">
                Full English developer console, Play policy & diagnostics
              </div>
            </button>
          </div>

          <div className="pt-4 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Developed by <strong className="text-slate-300">{dict.devName}</strong>
            </span>
            <DonateButton lang="bn" size="sm" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col">
      {/* Header */}
      <header className="border-b border-slate-800 bg-[#0B1120]/95 sticky top-0 z-30 backdrop-blur">
        <div className="max-w-6xl mx-auto px-6 py-3.5 flex items-center justify-between gap-4">
          <span className="text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            {dict.brand}
          </span>

          <nav className="hidden lg:flex items-center gap-6 text-xs font-medium text-slate-400">
            <a href="#how-it-works" className="hover:text-slate-100 whitespace-nowrap">
              {lang === 'bn' ? 'কীভাবে কাজ করে' : 'How It Works'}
            </a>
            <a href="#transparency" className="hover:text-slate-100 whitespace-nowrap">
              {lang === 'bn' ? 'কেন কোন তথ্য নেওয়া হয়' : 'Why & Privacy'}
            </a>
            <a href="#sandbox" className="hover:text-slate-100 whitespace-nowrap">
              {lang === 'bn' ? 'লাইভ ডেমো টেস্ট' : 'Try Sandbox'}
            </a>
            <a href="#developer" className="hover:text-slate-100 whitespace-nowrap">
              {lang === 'bn' ? 'ডেভেলপার তথ্য' : 'Developer'}
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="inline-flex items-center p-0.5 bg-[#111827] border border-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => onChooseLanguage('bn')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  lang === 'bn' ? 'bg-slate-800 text-slate-100' : 'text-slate-400'
                }`}
              >
                বাংলা
              </button>
              <button
                type="button"
                onClick={() => onChooseLanguage('en')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  lang === 'en' ? 'bg-slate-800 text-slate-100' : 'text-slate-400'
                }`}
              >
                EN
              </button>
            </div>

            <div className="hidden sm:block">
              <DonateButton lang={lang} size="sm" />
            </div>

            <button
              type="button"
              disabled={signingIn}
              onClick={onSignIn}
              className="px-4 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
            >
              {signingIn ? '...' : dict.signInGoogle}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 space-y-16">
        {/* Hero */}
        <section className="max-w-3xl space-y-5">
          <p className="text-xs font-mono text-amber-400">
            {lang === 'bn'
              ? 'প্রথমে পুরো সিস্টেম দেখুন · তারপর অ্যাকাউন্ট তৈরি করুন'
              : 'Transparent Architecture · Preview Everything Before Creating an Account'}
          </p>
          <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-slate-100 leading-tight text-balance">
            {lang === 'bn'
              ? 'আপনার নিজস্ব প্রাইভেট AppForgeCloud রিপোতে আনলিমিটেড ফ্রি APK ও AAB বিল্ড করুন'
              : 'Build Unlimited Signed APK & AAB Packages Inside Your Own Private AppForgeCloud Repo'}
          </h1>
          <p className="text-base text-slate-400 leading-relaxed max-w-2xl">
            {dict.tagline}
          </p>

          {authError ? (
            <div className="text-xs text-rose-400 bg-rose-950/30 border border-rose-800 rounded-lg px-4 py-3">
              {authError}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              disabled={signingIn}
              onClick={onSignIn}
              className="px-6 py-3 text-sm font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
            >
              {signingIn ? '...' : dict.signInGoogle}
            </button>
            <a
              href="#sandbox"
              className="px-5 py-3 text-sm font-medium bg-[#111827] text-slate-200 border border-slate-800 rounded-lg hover:border-slate-700 transition-colors whitespace-nowrap"
            >
              {lang === 'bn' ? 'লগইন ছাড়াই ZIP ও আইকন টেস্ট করুন' : 'Try ZIP Doctor Without Login'}
            </a>
            <div className="sm:hidden w-full pt-1">
              <DonateButton lang={lang} size="md" fullWidth />
            </div>
          </div>
        </section>

        {/* How Everything Works */}
        <section id="how-it-works" className="space-y-6 border-t border-slate-800 pt-12">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-slate-100">
              {lang === 'bn'
                ? 'এই প্ল্যাটফর্মে সবকিছু কীভাবে কাজ করে?'
                : 'How Everything Works End-to-End'}
            </h2>
            <p className="text-sm text-slate-400">
              {lang === 'bn'
                ? 'অ্যাকাউন্ট খোলার আগেই দেখে নিন সোর্স কোড থেকে ফাইনাল APK/AAB তৈরি হওয়ার ৪টি ধাপ।'
                : 'See the exact 4-stage pipeline from website URL or source ZIP to signed Android releases.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                step: '01',
                title: lang === 'bn' ? 'Google লগইন ও ক্লাসিক টোকেন' : 'Account & Classic Token',
                desc:
                  lang === 'bn'
                    ? 'লগইন করে শুধু একবার GitHub Classic Token দিন। আমরা পরিষ্কারভাবে বলে দিই কোন ২টি স্কোপ লাগবে—আপনার হাতে ম্যানুয়ালি রিপো বানাতে হবে না।'
                    : 'Sign in once and link your GitHub Classic PAT with repo + workflow scopes. No manual repo setup needed.',
              },
              {
                step: '02',
                title: lang === 'bn' ? 'সোর্স, লোগো, পারমিশন ও কী' : '4-Step Universal Setup',
                desc:
                  lang === 'bn'
                    ? 'ওয়েব URL, HTML/React/Vite ZIP, Flutter, RN বা Gradle দিন; কাস্টম লোগো, দৃশ্যমান পারমিশন, AdMob ও অটো/নিজস্ব Keystore বেছে নিন।'
                    : 'Configure URL or any ZIP, upload PNG/JPG logo, select visible Android permissions, optional AdMob, and signing keystore.',
              },
              {
                step: '03',
                title:
                  lang === 'bn'
                    ? 'প্রথম বিল্ডেই Private AppForgeCloud'
                    : 'Lazy Private AppForgeCloud',
                desc:
                  lang === 'bn'
                    ? 'প্রথম অ্যাপ বিল্ড করার মুহূর্তেই আপনার GitHub-এ প্রাইভেট AppForgeCloud রিপো তৈরি হয়ে যাবে এবং সবার আগে একটি স্বচ্ছ README.md ও বিল্ড ইঞ্জিন পুশ হবে।'
                    : 'On your first build, we automatically create your private AppForgeCloud repo with a transparent README.md and builder scripts.',
              },
              {
                step: '04',
                title: lang === 'bn' ? 'সাইনড APK/AAB ও কী ভল্ট' : 'APK, AAB & Key Vault',
                desc:
                  lang === 'bn'
                    ? 'বিল্ড শেষে ড্যাশবোর্ডেই APK/AAB ডাউনলোড, QR স্ক্যান, Play Store হ্যান্ডঅফ ZIP ও আপনার Signing Key (SHA-1/SHA-256/পাসওয়ার্ড) পাবেন।'
                    : 'Download signed APK/AAB, share QR install codes, export Play Store packs, and inspect SHA-1/SHA-256 & keystore backups.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-2.5"
              >
                <div className="text-xs font-mono text-amber-400">STEP {item.step}</div>
                <h3 className="text-sm font-semibold text-slate-100">{item.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Why We Ask For Each Credential (Transparency Center) */}
        <section id="transparency" className="space-y-6 border-t border-slate-800 pt-12">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-slate-100">
              {lang === 'bn'
                ? 'আমরা কী কী তথ্য নেই এবং কেন নেই? (১০০% স্বচ্ছতা)'
                : 'What Permissions We Ask For & Why (100% Transparency)'}
            </h2>
            <p className="text-sm text-slate-400">
              {lang === 'bn'
                ? 'কোনো লুকানো সংগ্রহ নেই—প্রতিটি তথ্যের কাজ নিচে পরিষ্কারভাবে ব্যাখ্যা করা হলো।'
                : 'No hidden tracking or lock-in. Every permission and token has a single clear purpose.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <UserCheck className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {lang === 'bn' ? 'কেন Google অ্যাকাউন্ট?' : 'Why Google Sign-In?'}
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {lang === 'bn'
                  ? 'শুধুমাত্র আপনার নিজের অ্যাপ প্রজেক্ট লিস্ট, ভার্সন নম্বর এবং এনক্রিপ্টেড কীগুলো নিরাপদে আলাদা অ্যাকাউন্টে সংরক্ষণ করার জন্য—যাতে ভবিষ্যতে Play Store আপডেটে +১ ভার্সন ও একই Keystore পান।'
                  : 'Used strictly to isolate and persist your app projects, monotonic version codes, and encrypted key references across sessions.'}
              </p>
            </div>

            <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <GitBranch className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {lang === 'bn'
                    ? 'কেন GitHub Classic Token (repo + workflow)?'
                    : 'Why GitHub PAT (repo + workflow)?'}
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {lang === 'bn'
                  ? 'এতে আপনার কোড আমাদের সার্ভারে নয়, আপনার নিজের প্রাইভেট AppForgeCloud রিপোতে কম্পাইল হয়। টোকেনটি AES-256-GCM এনক্রিপ্টেড থাকে এবং চাইলে যেকোনো সময় GitHub থেকে বাতিল করতে পারবেন।'
                  : 'Compiles inside your own private AppForgeCloud repository for unlimited free builds. Your PAT is AES-256-GCM encrypted and revocable anytime.'}
              </p>
            </div>

            <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <KeyRound className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {lang === 'bn' ? 'কেন Keystore ও লোগো?' : 'Why Keystore & Logo?'}
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {lang === 'bn'
                  ? 'Android APK/AAB সাইন করার জন্য রিলিজ Keystore লাগে। অটো-জেনারেট বা নিজস্ব .p12/.jks যাই ব্যবহার করুন—বিল্ড শেষে সম্পূর্ণ পাসওয়ার্ড ও SHA-1/SHA-256 নিজেই ডাউনলোড করতে পারবেন।'
                  : 'Required by Android to sign APK/AAB updates permanently. Whether auto-generated or imported, you keep full backup access to passwords and SHA fingerprints.'}
              </p>
            </div>
          </div>
        </section>

        {/* Interactive Pre-Login Sandbox */}
        <section id="sandbox" className="bg-[#111827] border border-slate-800 rounded-2xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>
                  {lang === 'bn'
                    ? 'অ্যাকাউন্ট খোলার আগেই ফ্রি স্যান্ডবক্সে টেস্ট করুন'
                    : 'Interactive Sandbox — Test Without Signing In'}
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                {lang === 'bn'
                  ? 'আপনার ব্রাউজারেই ZIP Doctor দিয়ে প্রজেক্ট চেক করুন এবং লাইভ আইকন/স্প্ল্যাশ প্রিভিউ দেখুন।'
                  : 'Run ZIP Doctor locally in your browser and preview Adaptive Icons & Splash screens before registering.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 whitespace-nowrap"
            >
              {dict.signInGoogle}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-4">
              <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-slate-700 hover:border-amber-500 bg-slate-950 rounded-xl p-6 cursor-pointer transition-colors">
                <FileArchive className="w-6 h-6 text-amber-400" />
                <span className="text-sm font-medium text-slate-200 text-center">
                  {sandboxReport
                    ? `${sandboxReport.fileName} (${(sandboxReport.sizeBytes / 1024).toFixed(1)} KB)`
                    : dict.dropZipTitle}
                </span>
                <span className="text-xs text-slate-500 text-center">{dict.dropZipHint}</span>
                <input
                  type="file"
                  accept=".zip"
                  className="hidden"
                  onChange={(e) => handleSandboxZip(e.target.files?.[0] || null)}
                />
              </label>

              {sandboxErr ? <p className="text-xs text-rose-400">{sandboxErr}</p> : null}

              {sandboxReport ? (
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2 text-xs">
                  <div className="font-mono text-slate-200">
                    Type: {sandboxReport.detectedKind} · Files: {sandboxReport.totalFiles}
                  </div>
                  {sandboxReport.autoFixes.map((fix, i) => (
                    <div key={i} className="flex items-start gap-2 text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{lang === 'bn' ? fix.bn : fix.en}</span>
                    </div>
                  ))}
                  {sandboxReport.issues.map((iss, i) => (
                    <div
                      key={i}
                      className={
                        iss.level === 'error'
                          ? 'text-rose-400'
                          : iss.level === 'warn'
                            ? 'text-amber-400'
                            : 'text-slate-300'
                      }
                    >
                      {lang === 'bn' ? iss.bn : iss.en}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="lg:col-span-5 bg-slate-950 border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    {dict.appNameLabel}
                  </label>
                  <input
                    type="text"
                    value={sandboxName}
                    onChange={(e) => setSandboxName(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-[#111827] border border-slate-800 rounded text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    {lang === 'bn' ? 'আইকন ও স্প্ল্যাশ রঙ' : 'Colors'}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={sandboxColor}
                      onChange={(e) => setSandboxColor(e.target.value)}
                      className="w-8 h-7 rounded bg-transparent border border-slate-700 cursor-pointer"
                    />
                    <input
                      type="color"
                      value={sandboxSplash}
                      onChange={(e) => setSandboxSplash(e.target.value)}
                      className="w-8 h-7 rounded bg-transparent border border-slate-700 cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              <div
                className="h-32 rounded-xl border border-slate-800 flex flex-col items-center justify-center gap-2"
                style={{ backgroundColor: sandboxSplash }}
              >
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center text-sm font-bold text-slate-950"
                  style={{ backgroundColor: sandboxColor }}
                >
                  {(sandboxName.slice(0, 2) || 'AF').toUpperCase()}
                </div>
                <span className="text-xs font-medium text-slate-200">
                  {sandboxName || 'AppForge App'}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Developer Info & Shining Yellow Donate Card */}
        <section
          id="developer"
          className="bg-[#111827] border border-amber-500/30 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6"
        >
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-mono text-amber-400">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{dict.devRole}</span>
            </div>
            <h2 className="text-lg font-semibold text-slate-100">{dict.devName}</h2>
            <p className="text-xs text-slate-400 leading-relaxed">{dict.devBio}</p>
            <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
              <Lock className="w-3 h-3 text-slate-500" />
              <span>
                {lang === 'bn'
                  ? '১০০% ফ্রি · আপনার সাপোর্ট সার্ভার ও নতুন ইঞ্জিন ডেভেলপমেন্ট চালু রাখতে সাহায্য করে।'
                  : '100% Free SaaS · Community donations help maintain infrastructure and new Android wrappers.'}
              </span>
            </div>
          </div>

          <div className="shrink-0">
            <DonateButton lang={lang} size="md" />
          </div>
        </section>
      </main>
    </div>
  );
}
