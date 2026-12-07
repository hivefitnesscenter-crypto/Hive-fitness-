# HiveFitness Android App & Mobile Installation Guide

HiveFitness supports **two Android installation paths** using the same live Firebase backend and Express API:

---

## Option 1: Instant Android PWA Install (No Play Store / APK Required)
1. Open the HiveFitness web app in **Google Chrome on Android**.
2. Tap the **Install App** banner at the bottom of the screen (or tap **⋮ Menu → Install App / Add to Home Screen**).
3. Chrome installs **HiveFitness** onto your Android Home Screen and App Drawer with standalone full-screen experience (`display: standalone`), offline shell caching, camera QR scanning, and GPS check-in.

---

## Option 2: Native Android APK / AAB Build via Capacitor

This repository includes the `@capacitor/android` wrapper (`capacitor.config.json` and `android/`). Because native `.apk` / `.aab` compilation requires Android Studio + Gradle SDKs, build the signed Android package locally using the steps below:

### Prerequisites
- Node.js 20+
- Android Studio (with Android SDK 34+ & Java 17 JDK installed)
- Production hosted backend URL (set your Firebase authorized domain and API origin before releasing)

### Step-by-Step Build Commands
```bash
# 1. Install dependencies & build the Vite production bundle
npm install
npm run build

# 2. Sync web assets into the Capacitor Android project
npx cap sync android

# 3. Open the Android project in Android Studio
npx cap open android
```

### Permissions Configured in `android/app/src/main/AndroidManifest.xml`
- `android.permission.INTERNET` — Firebase Auth, Firestore, Razorpay & Maps
- `android.permission.ACCESS_FINE_LOCATION` & `ACCESS_COARSE_LOCATION` — Member GPS Gym Check-In
- `android.permission.CAMERA` — Staff / Reception QR Code Entry Scanner

### Producing a Release APK or Play Store AAB
In **Android Studio**:
- **Testing APK**: `Build → Build Bundle(s) / APK(s) → Build APK(s)`
- **Play Store Bundle (.aab)**: `Build → Generate Signed Bundle / APK... → Android App Bundle`
