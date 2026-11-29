# Slate — Native Android 8.1+ (API 27) Options

This folder is a complete offline Android project targeting **Android 8.1 Oreo (minSdk = 27)** and newer, with zero internet permission required.

## Option 1 — Direct Install on Tablet (No PC, No Android Studio)

1. Open Chrome on your Android tablet and visit the Shared App URL (`https://ais-pre-xf6rzro7dfsjw5xt7nqmdk-682067227457.asia-east1.run.app`).
2. Tap **Install Android App** (or Chrome menu `⋮` → **Install app** / **Add to Home screen**).
3. Android automatically packages Slate into your tablet's **Home screen & App Drawer** and caches every file locally so it opens full-screen and works 100% offline.

## Option 2 — Build a `.apk` in the Cloud Without Android Studio (GitHub Actions)

1. Export/upload this project folder to a free **GitHub** repository (a `.github/workflows/build-apk.yml` workflow is already included).
2. Open the repository's **Actions** tab on GitHub (even right from your tablet browser) and run **Build Slate Android APK**.
3. Download the generated **Slate-Android-APK** zip, unzip `app-debug.apk` into your tablet's **Downloads** folder, tap it in the **Files** app, allow **Install unknown apps** if asked, and tap **Install**.

## Option 3 — Local Build with Android Studio (Optional)

1. Run `npm run android:sync` from the root folder.
2. Open `android/` in **Android Studio** and run **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
3. Output APK: `android/app/build/outputs/apk/debug/app-debug.apk`
