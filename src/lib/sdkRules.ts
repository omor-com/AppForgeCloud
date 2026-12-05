export interface SdkLevelOption {
  api: number;
  androidVersion: string;
  codename: string;
  deviceShareHint: string;
  noteBn: string;
  noteEn: string;
}

export type PermissionCategory =
  | 'network'
  | 'camera-mic'
  | 'media-storage'
  | 'location'
  | 'notifications'
  | 'phone-contacts'
  | 'bluetooth-biometric';

export interface PermissionOption {
  id: string;
  category: PermissionCategory;
  labelBn: string;
  labelEn: string;
  risk: 'normal' | 'sensitive' | 'restricted';
  playNoteBn: string;
  playNoteEn: string;
}

export const PLAY_MIN_TARGET_SDK = 35;
export const RECOMMENDED_COMPILE_SDK = 35;

export const MIN_SDK_OPTIONS: SdkLevelOption[] = [
  {
    api: 21,
    androidVersion: '5.0',
    codename: 'Lollipop',
    deviceShareHint: '~99.5%',
    noteBn: 'খুব পুরনো ডিভাইসও সাপোর্ট করে, কিন্তু আধুনিক WebView ও কিছু API সীমিত হতে পারে।',
    noteEn: 'Maximum device reach, though legacy WebView versions may lack modern JS APIs.',
  },
  {
    api: 23,
    androidVersion: '6.0',
    codename: 'Marshmallow',
    deviceShareHint: '~98.8%',
    noteBn: 'রানটাইম পারমিশন মডেল শুরু; পুরনো বাজেট ফোনের জন্য ভালো।',
    noteEn: 'Introduces runtime permissions; good balance for legacy budget devices.',
  },
  {
    api: 24,
    androidVersion: '7.0',
    codename: 'Nougat',
    deviceShareHint: '~97.5%',
    noteBn: 'WebView, Capacitor এবং AdMob-এর জন্য সবচেয়ে স্থিতিশীল ও প্রস্তাবিত মান।',
    noteEn: 'Recommended baseline for Capacitor, modern WebView, and AdMob SDKs.',
  },
  {
    api: 26,
    androidVersion: '8.0',
    codename: 'Oreo',
    deviceShareHint: '~94.5%',
    noteBn: 'Adaptive Icons ও Notification Channels সম্পূর্ণভাবে কাজ করে।',
    noteEn: 'Full native Adaptive Icons and notification channel support.',
  },
  {
    api: 28,
    androidVersion: '9.0',
    codename: 'Pie',
    deviceShareHint: '~90.2%',
    noteBn: 'HTTPS বাই-ডিফল্ট enforced; অনেক পুরনো ডিভাইস বাদ পড়বে।',
    noteEn: 'Strict HTTPS cleartext restrictions; drops older Android 7/8 devices.',
  },
  {
    api: 30,
    androidVersion: '11',
    codename: 'Android 11',
    deviceShareHint: '~80.0%',
    noteBn: 'Scoped Storage ও আধুনিক সিকিউরিটি এনফোর্সড, তবে প্রায় ২০% ইউজার বাদ পড়বে।',
    noteEn: 'Modern scoped storage baseline, excludes roughly 20% older devices.',
  },
];

export const TARGET_SDK_OPTIONS: SdkLevelOption[] = [
  {
    api: 33,
    androidVersion: '13',
    codename: 'Tiramisu',
    deviceShareHint: 'Legacy',
    noteBn: 'সতর্কতা: নতুন Play Store রিলিজে API 33 গ্রহণযোগ্য নয় (টেস্ট/সাইডলোডের জন্য)।',
    noteEn: 'Warning: Below current Google Play targetSdk requirement (sideloading only).',
  },
  {
    api: 34,
    androidVersion: '14',
    codename: 'Upside Down Cake',
    deviceShareHint: 'Minimum',
    noteBn: 'বিদ্যমান অ্যাপের এক্সটেনশন ছাড়া নতুন অ্যাপে API 35 ব্যবহার করাই নিরাপদ।',
    noteEn: 'Only permitted with Play extension; API 35 is recommended for new releases.',
  },
  {
    api: 35,
    androidVersion: '15',
    codename: 'Vanilla Ice Cream',
    deviceShareHint: 'Play Compliant',
    noteBn: 'Google Play Store-এর বর্তমান বাধ্যতামূলক ও প্রস্তাবিত Target SDK।',
    noteEn: 'Current Google Play Store compliant and recommended Target SDK.',
  },
  {
    api: 36,
    androidVersion: '16',
    codename: 'Baklava',
    deviceShareHint: 'Preview / Next',
    noteBn: 'সর্বশেষ Android প্রিভিউ API; টেস্টিং ও ফিউচার-প্রুফিংয়ের জন্য।',
    noteEn: 'Latest Android API level for forward-compatibility testing.',
  },
];

export const PERMISSION_CATEGORIES: Array<{
  id: PermissionCategory;
  labelBn: string;
  labelEn: string;
}> = [
  { id: 'network', labelBn: 'ইন্টারনেট ও নেটওয়ার্ক', labelEn: 'Network & Wi-Fi' },
  { id: 'camera-mic', labelBn: 'ক্যামেরা ও মাইক্রোফোন', labelEn: 'Camera & Mic' },
  { id: 'media-storage', labelBn: 'ছবি, ভিডিও ও স্টোরেজ', labelEn: 'Photos, Media & Storage' },
  { id: 'location', labelBn: 'লোকেশন (GPS)', labelEn: 'Location (GPS)' },
  { id: 'notifications', labelBn: 'নোটিফিকেশন ও ভাইব্রেশন', labelEn: 'Notifications & Haptics' },
  { id: 'phone-contacts', labelBn: 'ফোন, কন্টাক্ট ও SMS', labelEn: 'Phone, Contacts & SMS' },
  { id: 'bluetooth-biometric', labelBn: 'ব্লুটুথ ও বায়োমেট্রিক লক', labelEn: 'Bluetooth & Biometrics' },
];

export const PERMISSION_CATALOG: PermissionOption[] = [
  {
    id: 'INTERNET',
    category: 'network',
    labelBn: 'ইন্টারনেট অ্যাক্সেস (INTERNET)',
    labelEn: 'Internet Access (INTERNET)',
    risk: 'normal',
    playNoteBn: 'ওয়েব অ্যাপ, TWA এবং AdMob-এর জন্য আবশ্যক।',
    playNoteEn: 'Required for Web apps, TWA, and AdMob.',
  },
  {
    id: 'ACCESS_NETWORK_STATE',
    category: 'network',
    labelBn: 'নেটওয়ার্ক স্ট্যাটাস (অফলাইন ডিটেকশন)',
    labelEn: 'Network State (Offline Check)',
    risk: 'normal',
    playNoteBn: 'ইন্টারনেট চলে গেলে অফলাইন স্ক্রিন দেখাতে লাগে।',
    playNoteEn: 'Detects connectivity to display custom offline screen.',
  },
  {
    id: 'ACCESS_WIFI_STATE',
    category: 'network',
    labelBn: 'Wi-Fi অবস্থা দেখা',
    labelEn: 'View Wi-Fi State',
    risk: 'normal',
    playNoteBn: 'ওয়েব অ্যাপে Wi-Fi vs মোবাইল ডাটা শনাক্ত করতে সহায়ক।',
    playNoteEn: 'Checks Wi-Fi availability safely.',
  },
  {
    id: 'CAMERA',
    category: 'camera-mic',
    labelBn: 'ক্যামেরা (ছবি/QR/ভিডিও কল)',
    labelEn: 'Camera (Photo / QR / Video)',
    risk: 'sensitive',
    playNoteBn: 'রানটাইম পপআপ দেখাবে ও ওয়েব ক্যামেরা সাপোর্ট দেবে।',
    playNoteEn: 'Prompts runtime camera access and WebRTC/file upload support.',
  },
  {
    id: 'RECORD_AUDIO',
    category: 'camera-mic',
    labelBn: 'মাইক্রোফোন / ভয়েস রেকর্ডিং',
    labelEn: 'Microphone (RECORD_AUDIO)',
    risk: 'sensitive',
    playNoteBn: 'ভয়েস সার্চ বা অডিও রেকর্ডিং ফিচার থাকলে তবেই সিলেক্ট করুন।',
    playNoteEn: 'Enable only if the app records voice or audio.',
  },
  {
    id: 'READ_MEDIA_IMAGES',
    category: 'media-storage',
    labelBn: 'গ্যালারির ছবি পড়া (Android 13+)',
    labelEn: 'Read Photos / Images (Android 13+)',
    risk: 'sensitive',
    playNoteBn: 'নতুন Android ভার্সনে গ্যালারি থেকে ছবি আপলোডে লাগে।',
    playNoteEn: 'Allows uploading/selecting gallery images on Android 13+.',
  },
  {
    id: 'READ_MEDIA_VIDEO',
    category: 'media-storage',
    labelBn: 'ভিডিও ফাইল পড়া (Android 13+)',
    labelEn: 'Read Video Files (Android 13+)',
    risk: 'sensitive',
    playNoteBn: 'ডিভাইস থেকে ভিডিও আপলোড বা প্লে করার জন্য।',
    playNoteEn: 'Allows reading device videos on Android 13+.',
  },
  {
    id: 'READ_MEDIA_AUDIO',
    category: 'media-storage',
    labelBn: 'অডিও / মিউজিক ফাইল পড়া',
    labelEn: 'Read Audio / Music Files',
    risk: 'sensitive',
    playNoteBn: 'ডিভাইস থেকে অডিও ফাইল নির্বাচন বা আপলোডের জন্য।',
    playNoteEn: 'Allows accessing local audio files on Android 13+.',
  },
  {
    id: 'READ_EXTERNAL_STORAGE',
    category: 'media-storage',
    labelBn: 'স্টোরেজ রিড (Android 12 ও পুরোনো)',
    labelEn: 'Read Storage (Android <= 12)',
    risk: 'sensitive',
    playNoteBn: 'পুরোনো Android ফোনে ফাইল/ছবি পড়ার জন্য।',
    playNoteEn: 'Backward-compatible file read access on Android 12 and below.',
  },
  {
    id: 'WRITE_EXTERNAL_STORAGE',
    category: 'media-storage',
    labelBn: 'স্টোরেজ রাইট / ডাউনলোড সেভ',
    labelEn: 'Write Storage / Save Downloads',
    risk: 'sensitive',
    playNoteBn: 'Android 9 ও নিচের ফোনে PDF/ইমেজ ডাউনলোড সেভ করতে লাগে।',
    playNoteEn: 'Needed on Android <= 9 to save downloaded files.',
  },
  {
    id: 'ACCESS_FINE_LOCATION',
    category: 'location',
    labelBn: 'সঠিক GPS লোকেশন (Fine)',
    labelEn: 'Precise GPS Location',
    risk: 'sensitive',
    playNoteBn: 'ম্যাপ, ডেলিভারি বা রাইড অ্যাপের জন্য নিখুঁত লোকেশন।',
    playNoteEn: 'Precise GPS for maps, delivery, or location check-in.',
  },
  {
    id: 'ACCESS_COARSE_LOCATION',
    category: 'location',
    labelBn: 'সাধারণ লোকেশন (শহর/এলাকা)',
    labelEn: 'Approximate Location (Coarse)',
    risk: 'sensitive',
    playNoteBn: 'সঠিক GPS ছাড়াই আনুমানিক এলাকা শনাক্ত করে।',
    playNoteEn: 'City/neighborhood-level approximate location.',
  },
  {
    id: 'ACCESS_BACKGROUND_LOCATION',
    category: 'location',
    labelBn: 'ব্যাকগ্রাউন্ড লোকেশন (সর্বদা)',
    labelEn: 'Background Location (Always)',
    risk: 'restricted',
    playNoteBn: 'Play Store সতর্কতা: কেবল ট্র্যাকিং/ডেলিভারি অ্যাপ ছাড়া অনুমোদন পাওয়া কঠিন।',
    playNoteEn: 'Play Store Restricted: Requires explicit Play Console justification.',
  },
  {
    id: 'POST_NOTIFICATIONS',
    category: 'notifications',
    labelBn: 'পুশ নোটিফিকেশন (Android 13+)',
    labelEn: 'Push Notifications (Android 13+)',
    risk: 'normal',
    playNoteBn: 'নতুন Android ডিভাইসে নোটিফিকেশন দেখাতে আবশ্যক।',
    playNoteEn: 'Required to display alerts on Android 13+ devices.',
  },
  {
    id: 'VIBRATE',
    category: 'notifications',
    labelBn: 'ভাইব্রেশন ও হ্যাপটিক ফিডব্যাক',
    labelEn: 'Vibration / Haptics (VIBRATE)',
    risk: 'normal',
    playNoteBn: 'বাটন চাপ বা নোটিফিকেশনে ভাইব্রেশনের জন্য নিরাপদ পারমিশন।',
    playNoteEn: 'Normal permission for haptic vibration.',
  },
  {
    id: 'READ_CONTACTS',
    category: 'phone-contacts',
    labelBn: 'ফোন কন্টাক্ট পড়া',
    labelEn: 'Read Contacts',
    risk: 'sensitive',
    playNoteBn: 'ইউজার কন্টাক্ট লিস্ট থেকে নম্বর বাছাই করলে তবেই দিন।',
    playNoteEn: 'Only include if the app reads user contacts.',
  },
  {
    id: 'CALL_PHONE',
    category: 'phone-contacts',
    labelBn: 'সরাসরি ফোন কল করা',
    labelEn: 'Direct Phone Call',
    risk: 'sensitive',
    playNoteBn: 'সাধারণ tel: লিংক ডায়ালার খুলতে এটি লাগে না; ডাইরেক্ট কলেই লাগে।',
    playNoteEn: 'Opening dialer via tel: works without this; needed for instant direct calls.',
  },
  {
    id: 'READ_PHONE_STATE',
    category: 'phone-contacts',
    labelBn: 'ডিভাইস / কল অবস্থা দেখা',
    labelEn: 'Read Phone State',
    risk: 'sensitive',
    playNoteBn: 'কল চলাকালীন মিডিয়া পজ বা সিম তথ্য পড়ার জন্য।',
    playNoteEn: 'Used to pause playback on calls or inspect carrier state.',
  },
  {
    id: 'SEND_SMS',
    category: 'phone-contacts',
    labelBn: 'সরাসরি SMS পাঠানো',
    labelEn: 'Send SMS',
    risk: 'restricted',
    playNoteBn: 'Play Store সতর্কতা: ডিফল্ট SMS/অটোমেশন ছাড়া Play Store-এ অনুমোদিত নয়।',
    playNoteEn: 'Play Store Restricted: Allowed only for approved SMS/banking flows.',
  },
  {
    id: 'BLUETOOTH_CONNECT',
    category: 'bluetooth-biometric',
    labelBn: 'ব্লুটুথ কানেক্ট (POS প্রিন্টার/অডিও)',
    labelEn: 'Bluetooth Connect (Printers / Audio)',
    risk: 'sensitive',
    playNoteBn: 'থার্মাল প্রিন্টার বা ব্লুটুথ ডিভাইসে কানেক্ট করতে লাগে।',
    playNoteEn: 'Connects to paired Bluetooth printers or headsets.',
  },
  {
    id: 'BLUETOOTH_SCAN',
    category: 'bluetooth-biometric',
    labelBn: 'ব্লুটুথ ডিভাইস স্ক্যান',
    labelEn: 'Bluetooth Scan',
    risk: 'sensitive',
    playNoteBn: 'আশেপাশের ব্লুটুথ ডিভাইস খুঁজে বের করতে লাগে।',
    playNoteEn: 'Discovers nearby Bluetooth peripherals.',
  },
  {
    id: 'USE_BIOMETRIC',
    category: 'bluetooth-biometric',
    labelBn: 'ফিঙ্গারপ্রিন্ট / ফেস লক (Biometric)',
    labelEn: 'Fingerprint / Face Unlock (Biometric)',
    risk: 'normal',
    playNoteBn: 'অ্যাপে বায়োমেট্রিক লক চালু করলে নিরাপদভাবে কাজ করে।',
    playNoteEn: 'Enables device Fingerprint/Face unlock prompt.',
  },
];

export const TEST_ADMOB_APP_ID = 'ca-app-pub-3940256099942544~3347511713';
