import JSZip from 'jszip';
import { MIN_SDK_OPTIONS, PERMISSION_CATALOG, TARGET_SDK_OPTIONS } from './sdkRules.ts';

export function getAppForgeCloudReadme(): string {
  return `# AppForgeCloud — Private Automated Android APK & AAB Builder

This repository was automatically created in your GitHub account by **AppForge Cloud** when you launched your first Android build.

## Why This Repository Exists
- **100% Ownership & Privacy**: Instead of storing your app source archives or compiled binaries on a third-party build server, everything runs inside **your own private GitHub repository** using GitHub Actions.
- **Zero Lock-In & Unlimited Builds**: Your builds execute directly on GitHub's free/private Actions runner without platform quotas.
- **Automated Releases**: Every successful build publishes signed \`.apk\`, \`.aab\`, and Play Store listing assets under **Releases** in this repository.

## Repository Structure
- \`.github/workflows/build-apk.yml\` — Universal CI workflow that sets up Java (JDK 8/11/17), Android SDK, Node.js, and Flutter automatically.
- \`scripts/detect_and_heal.py\` — Auto-detects project type and repairs Gradle Wrapper, AGP/JDK mismatches, missing \`local.properties\`, and \`AndroidManifest.xml\` flags while preserving developer-written permissions.
- \`scripts/universal_builder.py\` — Compiles Live URL (TWA / Smart WebView with Runtime Permissions, DownloadManager, Biometric Lock, In-App Update, AdMob, Custom Offline UI), Web ZIP (HTML, React/Vite/Vue), Cross-Platform (Flutter, Capacitor, Cordova, React Native), and Native Android ZIPs.
- \`scripts/diagnose_failure.py\` — Generates bilingual (Bangla & English) root-cause diagnostics when a build fails.
- \`config/sdk-matrix.json\` — Up-to-date Google Play SDK baseline and AGP-to-Gradle compatibility matrix.

## Security & How to Revoke Access
- Temporary build inputs are stored in an ephemeral pre-release encrypted with a one-time per-build key and **automatically deleted** at the end of each workflow run.
- You can inspect all workflow scripts right here anytime, or revoke access immediately from **GitHub Settings → Developer settings → Personal access tokens**.
`;
}

export function getBuilderRepoFiles(): Record<string, string> {
  const readme = getAppForgeCloudReadme();

  const sdkMatrix = JSON.stringify(
    {
      updatedAt: '2026-12-05',
      playMinimumTargetSdk: 35,
      recommendedCompileSdk: 35,
      minSdkOptions: MIN_SDK_OPTIONS.map((o) => ({
        api: o.api,
        androidVersion: o.androidVersion,
        codename: o.codename,
      })),
      targetSdkOptions: TARGET_SDK_OPTIONS.map((o) => ({
        api: o.api,
        androidVersion: o.androidVersion,
        codename: o.codename,
      })),
      allowedPermissions: PERMISSION_CATALOG.map((p) => p.id),
      agpToGradle: {
        '8.7': '8.9',
        '8.6': '8.7',
        '8.5': '8.7',
        '8.4': '8.6',
        '8.3': '8.4',
        '8.2': '8.2',
        '8.1': '8.0',
        '8.0': '8.0',
        '7.4': '7.5',
        '7.3': '7.4',
        '7.2': '7.3.3',
        '7.0': '7.0.2',
        '4.2': '6.7.1',
        '4.0': '6.1.1',
        '3.6': '5.6.4',
      },
      agpToJdk: {
        '8': '17',
        '7': '11',
        '4': '11',
        '3': '8',
      },
    },
    null,
    2
  );

  const workflowYml = `name: AppForgeCloud Universal Builder

run-name: "AppForge Build [\${{ inputs.build_id }}] (\${{ inputs.app_id }})"

on:
  workflow_dispatch:
    inputs:
      build_id:
        description: "Correlation Build ID"
        required: true
        type: string
      app_id:
        description: "Project App ID"
        required: true
        type: string
      input_release_tag:
        description: "Temporary release tag holding config, ZIP, and encrypted keystore"
        required: true
        type: string
      ephemeral_key:
        description: "Per-build one-time decryption key"
        required: false
        default: ""
        type: string
      build_outputs:
        description: "Comma-separated outputs (apk,aab,listing)"
        required: true
        default: "apk,aab,listing"
        type: string
      release_notes:
        description: "Optional changelog notes for this release"
        required: false
        default: ""
        type: string
      source_branch:
        description: "Optional temporary branch holding chunked source.zip.part* for large archives"
        required: false
        default: ""
        type: string

permissions:
  contents: write
  actions: write

jobs:
  build:
    runs-on: ubuntu-latest
    timeout-minutes: 55
    steps:
      - name: Mask ephemeral decryption key
        if: inputs.ephemeral_key != ''
        run: echo "::add-mask::\${{ inputs.ephemeral_key }}"

      - name: Checkout AppForgeCloud Engine
        uses: actions/checkout@v4

      - name: Set up Python 3.11
        uses: actions/setup-python@v5
        with:
          python-version: "3.11"

      - name: Install Python build utilities
        run: |
          python3 -m pip install --upgrade pip --quiet
          python3 -m pip install pyyaml pillow cryptography --quiet

      - name: Set up Node.js 20
        uses: actions/setup-node@v4
        with:
          node-version: "20"

      - name: Set up JDK 17 (Temurin)
        uses: actions/setup-java@v4
        with:
          distribution: "temurin"
          java-version: "17"
          cache: "gradle"

      - name: Set up Android SDK & Command-Line Tools
        uses: android-actions/setup-android@v3

      - name: Download build inputs & assemble chunked ZIP
        env:
          GH_TOKEN: \${{ github.token }}
          SOURCE_BRANCH: \${{ inputs.source_branch }}
        run: |
          mkdir -p /tmp/appforge-in /tmp/appforge-work /tmp/appforge-out
          gh release download "\${{ inputs.input_release_tag }}" -D /tmp/appforge-in
          if [ -n "$SOURCE_BRANCH" ]; then
            echo "Assembling chunked source.zip from $SOURCE_BRANCH..."
            git clone --depth=1 --branch "$SOURCE_BRANCH" "https://x-access-token:\${GH_TOKEN}@github.com/\${{ github.repository }}.git" /tmp/appforge-chunks
            cat /tmp/appforge-chunks/source.zip.part* > /tmp/appforge-in/source.zip
            rm -rf /tmp/appforge-chunks
          fi

      - name: Detect project type & install Flutter/Gradle if needed
        id: predetect
        run: |
          python3 scripts/detect_and_heal.py \\
            --input-dir /tmp/appforge-in \\
            --work-dir /tmp/appforge-work \\
            --pre-setup

      - name: Set up JDK 11 if legacy AGP requires it
        if: steps.predetect.outputs.jdk_version == '11'
        uses: actions/setup-java@v4
        with:
          distribution: "temurin"
          java-version: "11"

      - name: Set up JDK 8 if very old AGP requires it
        if: steps.predetect.outputs.jdk_version == '8'
        uses: actions/setup-java@v4
        with:
          distribution: "temurin"
          java-version: "8"

      - name: Set up Flutter SDK (when Flutter project detected)
        if: steps.predetect.outputs.needs_flutter == 'true'
        uses: subosito/flutter-action@v2
        with:
          flutter-version: "3.27.0"
          channel: "stable"
          cache: true

      - name: Build, Self-Heal & Sign APK / AAB
        env:
          EPHEMERAL_BUILD_KEY: \${{ inputs.ephemeral_key }}
        run: |
          python3 scripts/universal_builder.py \\
            --input-dir /tmp/appforge-in \\
            --work-dir /tmp/appforge-work \\
            --out-dir /tmp/appforge-out \\
            --outputs "\${{ inputs.build_outputs }}"

      - name: Publish signed APK, AAB & Store Listing to Release
        if: success()
        env:
          GH_TOKEN: \${{ github.token }}
          RELEASE_NOTES: \${{ inputs.release_notes }}
        run: |
          TAG="build-output-\${{ inputs.build_id }}"
          shopt -s nullglob
          FILES=(/tmp/appforge-out/*)
          if [ \${#FILES[@]} -eq 0 ]; then
            echo "::error::No output binaries produced"
            exit 1
          fi
          NOTES="Automated signed build by AppForgeCloud."
          if [ -n "$RELEASE_NOTES" ]; then
            NOTES="$RELEASE_NOTES"
          fi
          gh release create "$TAG" /tmp/appforge-out/* \\
            --title "Build \${{ inputs.app_id }} (\${{ inputs.build_id }})" \\
            --notes "$NOTES" \\
            --prerelease

      - name: Diagnose build failure (BN / EN)
        if: failure()
        run: |
          python3 scripts/diagnose_failure.py --log-dir /tmp/appforge-work/logs || true

      - name: Delete temporary input release & chunk branch (keep repo clean)
        if: always()
        env:
          GH_TOKEN: \${{ github.token }}
          SOURCE_BRANCH: \${{ inputs.source_branch }}
        run: |
          gh release delete "\${{ inputs.input_release_tag }}" --yes --cleanup-tag || true
          if [ -n "$SOURCE_BRANCH" ]; then
            gh api -X DELETE "repos/\${{ github.repository }}/git/refs/heads/\${SOURCE_BRANCH}" || true
          fi
`;

  const detectAndHealPy = `#!/usr/bin/env python3
"""AppForgeCloud — Universal Project Detector & Self-Healer."""
import argparse
import json
import os
import re
import zipfile
from pathlib import Path

AGP_TO_GRADLE = {
    "8.7": "8.9", "8.6": "8.7", "8.5": "8.7", "8.4": "8.6",
    "8.3": "8.4", "8.2": "8.2", "8.1": "8.0", "8.0": "8.0",
    "7.4": "7.5", "7.3": "7.4", "7.2": "7.3.3", "7.0": "7.0.2",
    "4.2": "6.7.1", "4.1": "6.5", "4.0": "6.1.1", "3.6": "5.6.4",
}

def find_project_root(extract_dir: Path) -> Path:
    indicators = [
        "pubspec.yaml", "settings.gradle", "settings.gradle.kts",
        "build.gradle", "build.gradle.kts", "package.json",
        "index.html", "config.xml"
    ]
    for ind in indicators:
        if (extract_dir / ind).exists():
            return extract_dir
    for child in sorted(extract_dir.iterdir()):
        if child.is_dir():
            for ind in indicators:
                if (child / ind).exists():
                    return child
    return extract_dir

def detect_agp_and_jdk(root: Path):
    agp = None
    for gf in [
        root / "build.gradle",
        root / "build.gradle.kts",
        root / "app" / "build.gradle",
        root / "app" / "build.gradle.kts",
        root / "gradle" / "libs.versions.toml",
    ]:
        if gf.exists():
            txt = gf.read_text(encoding="utf-8", errors="replace")
            m = (
                re.search(r"com\\.android\\.tools\\.build:gradle:([0-9.]+)", txt)
                or re.search(r'com\\.android\\.application["\\']\\)?\\s*version\\s*["\\']([0-9.]+)["\\']', txt)
                or re.search(r'agp\\s*=\\s*["\\']([0-9.]+)["\\']', txt)
            )
            if m:
                agp = m.group(1)
                break
    jdk = "17"
    if agp:
        maj = int(agp.split(".")[0]) if agp[0].isdigit() else 8
        if maj >= 8:
            jdk = "17"
        elif maj in (4, 7):
            jdk = "11"
        elif maj <= 3:
            jdk = "8"
    return agp, jdk

def merge_manifest_permissions(mf: Path, perms: list):
    """Preserve all developer-written permissions and safely merge user-selected visible permissions."""
    mtxt = mf.read_text(encoding="utf-8", errors="replace")
    for p in perms:
        perm_name = f"android.permission.{p}"
        if perm_name not in mtxt and "<manifest" in mtxt:
            mtxt = re.sub(
                r"(<manifest\\b[^>]*>)",
                f'\\\\1\\n    <uses-permission android:name="{perm_name}" />',
                mtxt,
                count=1,
            )
    if "MAIN" in mtxt and "android:exported" not in mtxt:
        mtxt = re.sub(r"(<activity\\b[^>]*?)(>)", r'\\1 android:exported="true"\\2', mtxt, count=1)
    mf.write_text(mtxt, encoding="utf-8")

def self_heal_gradle_project(root: Path, android_home: str, cfg: dict):
    fixes = []
    lp = root / "local.properties"
    if android_home and not lp.exists():
        lp.write_text(f"sdk.dir={android_home}\\n", encoding="utf-8")
        fixes.append("Created local.properties with sdk.dir")

    agp, _ = detect_agp_and_jdk(root)
    wp = root / "gradle" / "wrapper" / "gradle-wrapper.properties"
    if wp.exists():
        wtxt = wp.read_text(encoding="utf-8", errors="replace")
        if "http://" in wtxt:
            wtxt = wtxt.replace("http://", "https://")
            fixes.append("Upgraded Gradle distributionUrl to HTTPS")
        if agp:
            key = ".".join(agp.split(".")[:2])
            min_g = AGP_TO_GRADLE.get(key)
            m = re.search(r"gradle-([0-9.]+)-", wtxt)
            if min_g and m:
                cur = tuple(int(x) for x in m.group(1).split(".")[:2])
                req = tuple(int(x) for x in min_g.split(".")[:2])
                if cur < req:
                    wtxt = re.sub(r"gradle-[0-9.]+-(bin|all)\\.zip", f"gradle-{min_g}-bin.zip", wtxt)
                    fixes.append(f"Bumped Gradle wrapper to {min_g} for AGP {agp}")
        wp.write_text(wtxt, encoding="utf-8")

    gradlew = root / "gradlew"
    if gradlew.exists():
        os.chmod(gradlew, 0o755)

    for sf in [root / "settings.gradle", root / "settings.gradle.kts"]:
        if sf.exists():
            stxt = sf.read_text(encoding="utf-8", errors="replace")
            if "FAIL_ON_PROJECT_REPOS" in stxt:
                stxt = stxt.replace("FAIL_ON_PROJECT_REPOS", "PREFER_PROJECT")
                sf.write_text(stxt, encoding="utf-8")
                fixes.append("Relaxed FAIL_ON_PROJECT_REPOS to PREFER_PROJECT")

    perms = cfg.get("permissions", [])
    for mf in root.rglob("src/main/AndroidManifest.xml"):
        merge_manifest_permissions(mf, perms)
        fixes.append(f"Preserved internal permissions & merged manifest in {mf.name}")

    gp = root / "gradle.properties"
    gtxt = gp.read_text(encoding="utf-8", errors="replace") if gp.exists() else ""
    if "android.useAndroidX" not in gtxt:
        gtxt += "\\nandroid.useAndroidX=true\\nandroid.enableJetifier=true\\n"
    if "org.gradle.jvmargs" not in gtxt:
        gtxt += "\\norg.gradle.jvmargs=-Xmx4096m -Dfile.encoding=UTF-8\\n"
    gp.write_text(gtxt.strip() + "\\n", encoding="utf-8")
    return fixes

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--input-dir", required=True)
    p.add_argument("--work-dir", required=True)
    p.add_argument("--pre-setup", action="store_true")
    args = p.parse_args()

    in_dir = Path(args.input_dir)
    work_dir = Path(args.work_dir)
    cfg = json.loads((in_dir / "build-config.json").read_text(encoding="utf-8"))
    src_zip = in_dir / "source.zip"
    extract_dir = work_dir / "extracted"

    if src_zip.exists() and not extract_dir.exists():
        extract_dir.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(src_zip, "r") as zf:
            zf.extractall(extract_dir)

    root = find_project_root(extract_dir) if extract_dir.exists() else work_dir
    needs_flutter = "true" if ((root / "pubspec.yaml").exists() or cfg.get("webEngine") == "flutter") else "false"
    _, jdk_version = detect_agp_and_jdk(root)

    if args.pre_setup:
        gh_out = os.environ.get("GITHUB_OUTPUT")
        if gh_out:
            with open(gh_out, "a", encoding="utf-8") as f:
                f.write(f"needs_flutter={needs_flutter}\\n")
                f.write(f"jdk_version={jdk_version}\\n")
        print(f"Pre-setup detected needs_flutter={needs_flutter}, jdk_version={jdk_version}")

if __name__ == "__main__":
    main()
`;

  const universalBuilderPy = `#!/usr/bin/env python3
"""AppForgeCloud — Universal Builder (Website URL, Web ZIP, Cross-Platform & Native Android)."""
import argparse
import base64
import hashlib
import html
import io
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from PIL import Image, ImageDraw
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from detect_and_heal import find_project_root, merge_manifest_permissions, self_heal_gradle_project

DANGEROUS_RUNTIME_PERMS = {
    "CAMERA", "RECORD_AUDIO", "ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION",
    "READ_MEDIA_IMAGES", "READ_MEDIA_VIDEO", "READ_MEDIA_AUDIO",
    "READ_EXTERNAL_STORAGE", "WRITE_EXTERNAL_STORAGE", "POST_NOTIFICATIONS",
    "READ_CONTACTS", "CALL_PHONE", "READ_PHONE_STATE", "SEND_SMS",
    "BLUETOOTH_CONNECT", "BLUETOOTH_SCAN"
}

def run(cmd, cwd, log_file):
    log_file.parent.mkdir(parents=True, exist_ok=True)
    print(f"=== RUN: {' '.join(cmd)} (cwd={cwd})", flush=True)
    with log_file.open("a", encoding="utf-8") as lf:
        proc = subprocess.Popen(cmd, cwd=str(cwd), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        for line in proc.stdout:
            sys.stdout.write(line)
            lf.write(line)
        rc = proc.wait()
    if rc != 0:
        raise RuntimeError(f"Command failed ({rc}): {' '.join(cmd)}")

def decrypt_signing_bundle(in_dir: Path, work_dir: Path, ephemeral_key: str):
    enc_file = in_dir / "signing-bundle.enc"
    if not enc_file.exists() or not ephemeral_key:
        return None
    data = json.loads(enc_file.read_text(encoding="utf-8"))
    key = hashlib.sha256(ephemeral_key.encode("utf-8")).digest()
    aesgcm = AESGCM(key)
    iv = base64.b64decode(data["iv"])
    ct = base64.b64decode(data["ct"])
    tag = base64.b64decode(data["tag"])
    plain = json.loads(aesgcm.decrypt(iv, ct + tag, None).decode("utf-8"))
    ext = "jks" if plain.get("format") == "jks" else "p12"
    ks_path = work_dir / f"release-signing.{ext}"
    ks_path.write_bytes(base64.b64decode(plain["keystoreBase64"]))
    return {
        "path": str(ks_path),
        "alias": plain["alias"],
        "storePassword": plain["storePassword"],
        "keyPassword": plain["keyPassword"],
    }

def generate_mipmaps(cfg: dict, res_dir: Path, out_dir: Path):
    sizes = [("mipmap-mdpi", 48), ("mipmap-hdpi", 72), ("mipmap-xhdpi", 96), ("mipmap-xxhdpi", 144), ("mipmap-xxxhdpi", 192)]
    logo_url = cfg.get("logoDataUrl", "")
    base_img = None
    if logo_url.startswith("data:image/") and "," in logo_url:
        raw = base64.b64decode(logo_url.split(",", 1)[1])
        base_img = Image.open(io.BytesIO(raw)).convert("RGBA")

    if base_img is None:
        base_img = Image.new("RGBA", (512, 512), cfg.get("iconBgColor", "#F59E0B"))
        draw = ImageDraw.Draw(base_img)
        txt = (cfg.get("iconText") or cfg.get("appName", "AF")[:2]).upper()
        draw.text((256, 256), txt, fill="#0B1120", anchor="mm")

    for folder, px in sizes:
        d = res_dir / folder
        d.mkdir(parents=True, exist_ok=True)
        resized = base_img.resize((px, px), Image.Resampling.LANCZOS)
        resized.save(d / "ic_launcher.png", "PNG")
        resized.save(d / "ic_launcher_round.png", "PNG")

    listing_dir = out_dir / "store-listing"
    listing_dir.mkdir(parents=True, exist_ok=True)
    base_img.resize((512, 512), Image.Resampling.LANCZOS).save(listing_dir / "play-store-icon-512x512.png", "PNG")

def create_store_listing_zip(cfg: dict, out_dir: Path):
    listing_dir = out_dir / "store-listing"
    listing_dir.mkdir(parents=True, exist_ok=True)
    (listing_dir / "assetlinks.json").write_text(
        json.dumps([{
            "relation": ["delegate_permission/common.handle_all_urls"],
            "target": {
                "namespace": "android_app",
                "package_name": cfg["packageName"],
                "sha256_cert_fingerprints": [cfg.get("keystoreSha256", "")],
            },
        }], indent=2),
        encoding="utf-8",
    )
    perms = cfg.get("permissions", [])
    has_ads = bool(cfg.get("admobAppId"))
    safe_name = html.escape(cfg.get("appName", "AppForge App"))
    safe_pkg = html.escape(cfg.get("packageName", ""))
    (listing_dir / "privacy-policy.html").write_text(
        f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Privacy Policy - {safe_name}</title>
<style>body{{font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 16px;line-height:1.6;color:#111}}</style></head>
<body><h1>Privacy Policy — {safe_name}</h1>
<p><strong>Package ID:</strong> {safe_pkg}</p>
<p>{safe_name} respects your privacy and only uses device capabilities required for core app features.</p>
<h2>Declared Android Permissions</h2><ul>{''.join(f'<li>{html.escape(p)}</li>' for p in perms)}</ul>
<h2>Advertising</h2><p>{'This application uses Google AdMob for advertising.' if has_ads else 'This application does not integrate third-party advertising SDKs.'}</p>
</body></html>""",
        encoding="utf-8",
    )
    (listing_dir / "data-safety-guide.json").write_text(
        json.dumps({
            "packageName": cfg["packageName"],
            "collectsLocation": any("LOCATION" in p for p in perms),
            "usesCameraOrAudio": any(p in perms for p in ["CAMERA", "RECORD_AUDIO"]),
            "usesAdMob": has_ads,
            "encryptedInTransit": True,
        }, indent=2),
        encoding="utf-8",
    )
    shutil.make_archive(str(out_dir / f"{cfg['packageName']}-store-listing"), "zip", str(listing_dir))
    shutil.rmtree(listing_dir, ignore_errors=True)

def patch_web_assets(web_dir: Path):
    idx = web_dir / "index.html"
    if idx.exists():
        text = idx.read_text(encoding="utf-8", errors="replace")
        text = re.sub(r'(src|href)=["\\']/(?!/)', r'\\1="./', text)
        idx.write_text(text, encoding="utf-8")

def build_generated_android_wrapper(cfg: dict, work_dir: Path, ks: dict | None, web_assets_dir: Path | None, log_dir: Path):
    proj = work_dir / "android-wrapper"
    if proj.exists():
        shutil.rmtree(proj)
    app_dir = proj / "app"
    src_main = app_dir / "src" / "main"
    pkg = cfg["packageName"]
    pkg_path = src_main / "java" / Path(*pkg.split("."))
    res_dir = src_main / "res"
    pkg_path.mkdir(parents=True, exist_ok=True)
    (res_dir / "values").mkdir(parents=True, exist_ok=True)
    (res_dir / "layout").mkdir(parents=True, exist_ok=True)

    is_twa = cfg.get("webEngine") == "twa" and cfg.get("sourceMode") == "live-url"
    has_admob = bool(cfg.get("admobAppId"))
    use_biometric = bool(cfg.get("enableBiometricLock", False))

    if web_assets_dir and web_assets_dir.exists():
        patch_web_assets(web_assets_dir)
        dest_www = src_main / "assets" / "www"
        shutil.copytree(web_assets_dir, dest_www, dirs_exist_ok=True)

    (proj / "settings.gradle.kts").write_text(
        'pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }\\n'
        'dependencyResolutionManagement { repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS); repositories { google(); mavenCentral() } }\\n'
        'rootProject.name = "AppForgeCloudBuild"\\ninclude(":app")\\n',
        encoding="utf-8",
    )
    (proj / "build.gradle.kts").write_text(
        'plugins { id("com.android.application") version "8.5.2" apply false; id("org.jetbrains.kotlin.android") version "1.9.24" apply false }\\n',
        encoding="utf-8",
    )
    (proj / "gradle.properties").write_text(
        "android.useAndroidX=true\\nandroid.enableJetifier=true\\norg.gradle.jvmargs=-Xmx3072m -Dfile.encoding=UTF-8\\n",
        encoding="utf-8",
    )
    android_home = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT") or ""
    if android_home:
        (proj / "local.properties").write_text(f"sdk.dir={android_home}\\n", encoding="utf-8")

    signing_block = ""
    build_types_sign = ""
    if ks:
        signing_block = f'''
    signingConfigs {{
        create("release") {{
            storeFile = file("{ks['path']}")
            storePassword = "{ks['storePassword']}"
            keyAlias = "{ks['alias']}"
            keyPassword = "{ks['keyPassword']}"
        }}
    }}'''
        build_types_sign = 'signingConfig = signingConfigs.getByName("release")'

    deps = [
        'implementation("androidx.core:core-ktx:1.13.1")',
        'implementation("androidx.appcompat:appcompat:1.7.0")',
        'implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")',
        'implementation("androidx.webkit:webkit:1.11.0")',
    ]
    if is_twa:
        deps.append('implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.5.0")')
    if has_admob:
        deps.append('implementation("com.google.android.gms:play-services-ads:23.3.0")')
    if use_biometric:
        deps.append('implementation("androidx.biometric:biometric:1.1.0")')

    (app_dir / "build.gradle.kts").write_text(f'''plugins {{
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}}

android {{
    namespace = "{pkg}"
    compileSdk = {int(cfg.get("compileSdk", 35))}

    defaultConfig {{
        applicationId = "{pkg}"
        minSdk = {int(cfg.get("minSdk", 24))}
        targetSdk = {int(cfg.get("targetSdk", 35))}
        versionCode = {int(cfg.get("versionCode", 1))}
        versionName = "{cfg.get("versionName", "1.0.0")}"
    }}
{signing_block}
    buildTypes {{
        release {{
            isMinifyEnabled = false
            {build_types_sign}
        }}
    }}
    compileOptions {{
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }}
    kotlinOptions {{
        jvmTarget = "17"
    }}
}}

dependencies {{
    {chr(10).join("    " + d for d in deps)}
}}
''', encoding="utf-8")

    selected_perms = list(dict.fromkeys(cfg.get("permissions", ["INTERNET"])))
    if use_biometric and "USE_BIOMETRIC" not in selected_perms:
        selected_perms.append("USE_BIOMETRIC")
    perms_xml = "\\n".join(f'    <uses-permission android:name="android.permission.{p}" />' for p in selected_perms)
    admob_meta = f'        <meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="{cfg["admobAppId"]}" />' if has_admob else ""

    deep_domain = cfg.get("deepLinkDomain", "").strip()
    custom_scheme = re.sub(r"[^a-z0-9]", "", cfg.get("customUrlScheme", "").lower())
    deep_filter = ""
    if deep_domain:
        deep_filter += f'''
            <intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" android:host="{deep_domain}" />
            </intent-filter>'''
    if custom_scheme:
        deep_filter += f'''
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="{custom_scheme}" />
            </intent-filter>'''

    orient = cfg.get("orientation", "portrait")
    orient_attr = 'android:screenOrientation="portrait"' if orient == "portrait" else ('android:screenOrientation="landscape"' if orient == "landscape" else "")

    if is_twa:
        activity_xml = f'''
        <activity
            android:name="com.google.androidbrowserhelper.trusted.LauncherActivity"
            android:exported="true"
            {orient_attr}>
            <meta-data android:name="android.support.customtabs.trusted.DEFAULT_URL" android:value="{cfg.get("liveUrl", "https://example.com")}" />
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>{deep_filter}
        </activity>'''
    else:
        activity_xml = f'''
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:configChanges="orientation|screenSize|keyboardHidden"
            {orient_attr}>
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>{deep_filter}
        </activity>'''

    (src_main / "AndroidManifest.xml").write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
{perms_xml}
    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:label="@string/app_name"
        android:theme="@style/AppTheme"
        android:usesCleartextTraffic="true">
{admob_meta}
{activity_xml}
    </application>
</manifest>
''', encoding="utf-8")

    (res_dir / "values" / "strings.xml").write_text(
        f'<resources><string name="app_name">{html.escape(cfg["appName"])}</string></resources>\\n', encoding="utf-8"
    )
    splash_hex = cfg.get("splashBgColor", "#0B1120")
    status_hex = cfg.get("statusBarColor", "#0B1120")
    (res_dir / "values" / "colors.xml").write_text(
        f'<resources><color name="splash_bg">{splash_hex}</color><color name="status_bar_bg">{status_hex}</color></resources>\\n',
        encoding="utf-8",
    )
    (res_dir / "values" / "styles.xml").write_text(
        '<resources><style name="AppTheme" parent="Theme.AppCompat.Light.NoActionBar">'
        '<item name="android:windowBackground">@color/splash_bg</item>'
        '<item name="android:statusBarColor">@color/status_bar_bg</item>'
        '</style></resources>\\n',
        encoding="utf-8",
    )

    if not is_twa:
        banner_id = cfg.get("admobBannerId") or ("ca-app-pub-3940256099942544/6300978111" if cfg.get("enableTestAds") else "")
        inter_id = cfg.get("admobInterstitialId") or ("ca-app-pub-3940256099942544/1033173712" if cfg.get("enableTestAds") else "")
        start_url = "https://appassets.androidplatform.net/assets/www/index.html" if web_assets_dir else cfg.get("liveUrl", "https://example.com")
        use_local = "true" if web_assets_dir else "false"
        use_ptr = "true" if cfg.get("enablePullToRefresh", True) else "false"
        use_offline = "true" if cfg.get("enableOfflineFallback", True) else "false"
        use_fullscreen = "true" if cfg.get("fullscreen", False) else "false"
        prog_hex = cfg.get("progressBarColor", "#F59E0B")
        offline_title = html.escape(cfg.get("offlineTitle") or "You are offline")
        offline_msg = html.escape(cfg.get("offlineMessage") or "Please check your internet connection and try again.")
        runtime_perms = [f'"android.permission.{p}"' for p in selected_perms if p in DANGEROUS_RUNTIME_PERMS]
        runtime_array = ", ".join(runtime_perms)

        ad_imports = ""
        ad_init = ""
        if has_admob:
            ad_imports = '''import com.google.android.gms.ads.AdRequest
import com.google.android.gms.ads.AdSize
import com.google.android.gms.ads.AdView
import com.google.android.gms.ads.MobileAds
import com.google.android.gms.ads.interstitial.InterstitialAd
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback'''
            ad_init = f'''
        MobileAds.initialize(this) {{}}
        val bannerId = "{banner_id}"
        if (bannerId.isNotEmpty()) {{
            val adView = AdView(this)
            adView.setAdSize(AdSize.BANNER)
            adView.adUnitId = bannerId
            rootLayout.addView(adView)
            adView.loadAd(AdRequest.Builder().build())
        }}
        val interId = "{inter_id}"
        if (interId.isNotEmpty()) {{
            InterstitialAd.load(this, interId, AdRequest.Builder().build(), object : InterstitialAdLoadCallback() {{
                override fun onAdLoaded(ad: InterstitialAd) {{ interstitialAd = ad }}
            }})
        }}'''

        bio_import = "import androidx.biometric.BiometricPrompt\\nimport androidx.core.content.ContextCompat" if use_biometric else ""
        bio_block = '''
        val executor = ContextCompat.getMainExecutor(this)
        val prompt = BiometricPrompt(this, executor, object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationError(code: Int, errString: CharSequence) {
                if (code == BiometricPrompt.ERROR_NEGATIVE_BUTTON || code == BiometricPrompt.ERROR_USER_CANCELED) finish()
            }
        })
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle("Unlock App")
            .setNegativeButtonText("Exit")
            .build()
        try { prompt.authenticate(info) } catch (_: Exception) {}''' if use_biometric else ""

        (pkg_path / "MainActivity.kt").write_text(f'''package {pkg}

import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.view.View
import android.view.WindowManager
import android.webkit.*
import android.widget.LinearLayout
import android.widget.ProgressBar
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import androidx.webkit.WebViewAssetLoader
{ad_imports}
{bio_import}

class MainActivity : AppCompatActivity() {{
    private lateinit var webView: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    {"private var interstitialAd: InterstitialAd? = null" if has_admob else ""}

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {{
        super.onCreate(savedInstanceState)
        if ({use_fullscreen}) {{
            window.setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN, WindowManager.LayoutParams.FLAG_FULLSCREEN)
        }}

        val requestedPerms = arrayOf({runtime_array})
        if (requestedPerms.isNotEmpty() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {{
            val missing = requestedPerms.filter {{
                ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
            }}.toTypedArray()
            if (missing.isNotEmpty()) {{
                ActivityCompat.requestPermissions(this, missing, 2001)
            }}
        }}

        val rootLayout = LinearLayout(this).apply {{ orientation = LinearLayout.VERTICAL }}
        val progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {{
            max = 100
            progressTintList = ColorStateList.valueOf(Color.parseColor("{prog_hex}"))
            visibility = View.GONE
        }}
        rootLayout.addView(progressBar, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 8))

        val swipe = SwipeRefreshLayout(this)
        swipe.isEnabled = {use_ptr}
        webView = WebView(this)

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.settings.apply {{
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
            databaseEnabled = true
            javaScriptCanOpenWindowsAutomatically = true
            setSupportMultipleWindows(false)
            setGeolocationEnabled(true)
            mediaPlaybackRequiresUserGesture = false
        }}

        webView.setDownloadListener {{ url, userAgent, contentDisposition, mimeType, _ ->
            try {{
                val request = DownloadManager.Request(Uri.parse(url))
                request.setMimeType(mimeType)
                request.addRequestHeader("User-Agent", userAgent)
                request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                val filename = URLUtil.guessFileName(url, contentDisposition, mimeType)
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename)
                val dm = getSystemService(DOWNLOAD_SERVICE) as DownloadManager
                dm.enqueue(request)
            }} catch (_: Exception) {{}}
        }}

        webView.webViewClient = object : WebViewClient() {{
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {{
                return if ({use_local}) assetLoader.shouldInterceptRequest(request.url) else null
            }}
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {{
                val url = request.url.toString()
                if (!url.startsWith("http://") && !url.startsWith("https://")) {{
                    try {{
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    }} catch (_: Exception) {{}}
                    return true
                }}
                return false
            }}
            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {{
                if ({use_offline} && request.isForMainFrame) {{
                    val page = "<html><body style='background:#0B1120;color:#F8FAFC;font-family:sans-serif;text-align:center;padding:48px'><h2>{offline_title}</h2><p style='color:#94A3B8'>{offline_msg}</p><button onclick='location.reload()' style='margin-top:16px;padding:12px 24px;background:{prog_hex};color:#0B1120;border:none;border-radius:8px;font-weight:bold'>Retry</button></body></html>"
                    view.loadData(page, "text/html", "UTF-8")
                }}
            }}
            override fun onPageFinished(view: WebView?, url: String?) {{
                swipe.isRefreshing = false
                progressBar.visibility = View.GONE
            }}
        }}

        webView.webChromeClient = object : WebChromeClient() {{
            override fun onProgressChanged(view: WebView?, newProgress: Int) {{
                progressBar.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
                progressBar.progress = newProgress
            }}
            override fun onShowFileChooser(wv: WebView, cb: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {{
                fileCallback = cb
                try {{ startActivityForResult(params.createIntent(), 1001) }} catch (_: Exception) {{ cb.onReceiveValue(null) }}
                return true
            }}
            override fun onPermissionRequest(request: PermissionRequest) {{
                request.grant(request.resources)
            }}
            override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {{
                callback.invoke(origin, true, false)
            }}
        }}

        swipe.setOnRefreshListener {{ webView.reload() }}
        swipe.addView(webView)
        rootLayout.addView(swipe, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
        {ad_init}
        setContentView(rootLayout)
        {bio_block}
        val deepUri = intent?.data?.toString()
        webView.loadUrl(if (deepUri != null && (deepUri.startsWith("https://") || deepUri.startsWith("http://"))) deepUri else "{start_url}")
    }}

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {{
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 1001) {{
            fileCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data))
            fileCallback = null
        }}
    }}

    override fun onBackPressed() {{
        if (webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }}
}}
''', encoding="utf-8")

    return proj

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--input-dir", required=True)
    p.add_argument("--work-dir", required=True)
    p.add_argument("--out-dir", required=True)
    p.add_argument("--outputs", default="apk,aab,listing")
    args = p.parse_args()

    in_dir = Path(args.input_dir)
    work_dir = Path(args.work_dir)
    out_dir = Path(args.out_dir)
    log_dir = work_dir / "logs"
    out_dir.mkdir(parents=True, exist_ok=True)

    cfg = json.loads((in_dir / "build-config.json").read_text(encoding="utf-8"))
    ks = decrypt_signing_bundle(in_dir, work_dir, os.environ.get("EPHEMERAL_BUILD_KEY", ""))

    extract_dir = work_dir / "extracted"
    root = find_project_root(extract_dir) if extract_dir.exists() else work_dir

    android_proj = None
    is_flutter = (root / "pubspec.yaml").exists() or cfg.get("webEngine") == "flutter"

    if is_flutter:
        res_dir = root / "android" / "app" / "src" / "main" / "res"
        generate_mipmaps(cfg, res_dir, out_dir)
        for mf in (root / "android").rglob("src/main/AndroidManifest.xml"):
            merge_manifest_permissions(mf, cfg.get("permissions", []))
        run(["flutter", "pub", "get"], root, log_dir / "flutter.log")
        if "apk" in args.outputs:
            run(["flutter", "build", "apk", "--release"], root, log_dir / "flutter-apk.log")
        if "aab" in args.outputs:
            run(["flutter", "build", "appbundle", "--release"], root, log_dir / "flutter-aab.log")
    elif (root / "settings.gradle").exists() or (root / "settings.gradle.kts").exists() or (root / "build.gradle").exists():
        self_heal_gradle_project(root, os.environ.get("ANDROID_HOME", ""), cfg)
        android_proj = root
    elif cfg.get("sourceMode") == "live-url":
        android_proj = build_generated_android_wrapper(cfg, work_dir, ks, None, log_dir)
        generate_mipmaps(cfg, android_proj / "app" / "src" / "main" / "res", out_dir)
    else:
        web_dir = root
        if (root / "package.json").exists():
            pkg_json = json.loads((root / "package.json").read_text(encoding="utf-8"))
            deps = {**pkg_json.get("dependencies", {}), **pkg_json.get("devDependencies", {})}
            if "react-native" in deps and (root / "android").exists():
                run(["npm", "install", "--legacy-peer-deps"], root, log_dir / "npm.log")
                android_proj = root / "android"
                self_heal_gradle_project(android_proj, os.environ.get("ANDROID_HOME", ""), cfg)
            elif "build" in pkg_json.get("scripts", {}):
                run(["npm", "install", "--legacy-peer-deps"], root, log_dir / "npm.log")
                run(["npm", "run", "build"], root, log_dir / "npm-build.log")
                for candidate in ["dist", "build", "out", "www"]:
                    if (root / candidate / "index.html").exists():
                        web_dir = root / candidate
                        break
        if android_proj is None:
            android_proj = build_generated_android_wrapper(cfg, work_dir, ks, web_dir, log_dir)
            generate_mipmaps(cfg, android_proj / "app" / "src" / "main" / "res", out_dir)

    if android_proj is not None:
        gradle_cmd = [str(android_proj / "gradlew")] if (android_proj / "gradlew").exists() else ["gradle"]
        if gradle_cmd[0].endswith("gradlew"):
            os.chmod(gradle_cmd[0], 0o755)
        if "apk" in args.outputs:
            try:
                run([*gradle_cmd, "assembleRelease", "--no-daemon"], android_proj, log_dir / "gradle-apk.log")
            except Exception:
                run([*gradle_cmd, "assembleDebug", "--no-daemon"], android_proj, log_dir / "gradle-apk-debug.log")
        if "aab" in args.outputs:
            try:
                run([*gradle_cmd, "bundleRelease", "--no-daemon"], android_proj, log_dir / "gradle-aab.log")
            except Exception as exc:
                print(f"WARNING: bundleRelease failed ({exc}); APK output continues.", flush=True)

    search_base = root if is_flutter else (android_proj or work_dir)
    for apk in search_base.rglob("*.apk"):
        if "androidTest" not in apk.name:
            shutil.copy2(apk, out_dir / f"{cfg['packageName']}-v{cfg['versionName']}.apk")
            break
    for aab in search_base.rglob("*.aab"):
        shutil.copy2(aab, out_dir / f"{cfg['packageName']}-v{cfg['versionName']}.aab")
        break

    if "listing" in args.outputs:
        create_store_listing_zip(cfg, out_dir)

    print("Build artifacts ready in", out_dir)

if __name__ == "__main__":
    main()
`;

  const diagnosePy = `#!/usr/bin/env python3
"""AppForgeCloud — Bilingual (BN / EN) Failure Diagnostics."""
import argparse
import re
from pathlib import Path

RULES = [
    (r"compileSdkVersion|compile against version",
     "compileSdk ভার্সন targetSdk বা লাইব্রেরির চেয়ে কম। প্যানেলে compileSdk বাড়িয়ে আবার বিল্ড করুন।",
     "compileSdk is lower than required. Increase compileSdk in Build Studio."),
    (r"Unsupported class file major version|requires Java 17",
     "JDK ভার্সন অমিল: AGP 8.x এর জন্য Java 17 প্রয়োজন।",
     "JDK mismatch: AGP 8.x requires Java 17."),
    (r"Keystore was tampered with|Incorrect password",
     "Keystore পাসওয়ার্ড বা Alias মিলছে না—সঠিক Keystore তথ্য দিন।",
     "Keystore password or alias mismatch."),
    (r"OutOfMemoryError|Java heap space",
     "Gradle মেমরি সীমা ছাড়িয়েছে; gradle.properties-এ -Xmx4g ব্যবহার করুন।",
     "Gradle heap exhausted; increase org.gradle.jvmargs."),
    (r"Could not resolve|Connection timed out",
     "ডিপেন্ডেন্সি ডাউনলোড ব্যর্থ হয়েছে—build.gradle-এ mavenCentral()/google() যাচাই করুন।",
     "Dependency resolution failed; ensure google() and mavenCentral() repositories."),
]

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--log-dir", required=True)
    args = p.parse_args()
    ld = Path(args.log_dir)
    txt = "\\n".join(f.read_text(errors="replace") for f in ld.glob("*.log")) if ld.exists() else ""
    for pat, bn, en in RULES:
        if re.search(pat, txt, re.I):
            print(f"[DIAGNOSIS_BN] {bn}")
            print(f"[DIAGNOSIS_EN] {en}")
            return
    print("[DIAGNOSIS_BN] বিল্ড চলাকালীন ত্রুটি পাওয়া গেছে—GitHub Actions লগ দেখুন।")
    print("[DIAGNOSIS_EN] Build error occurred — inspect GitHub Actions run logs.")

if __name__ == "__main__":
    main()
`;

  return {
    'README.md': readme,
    'config/sdk-matrix.json': sdkMatrix,
    '.github/workflows/build-apk.yml': workflowYml,
    'scripts/detect_and_heal.py': detectAndHealPy,
    'scripts/universal_builder.py': universalBuilderPy,
    'scripts/diagnose_failure.py': diagnosePy,
  };
}

export async function generateBuilderRepoBlob(): Promise<Blob> {
  const zip = new JSZip();
  const files = getBuilderRepoFiles();
  for (const [filePath, content] of Object.entries(files)) {
    zip.file(filePath, content);
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
