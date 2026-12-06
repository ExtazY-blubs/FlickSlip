# Installing DeskCast APK on Your Nothing Phone (3a) Pro

This repository includes an automated **GitHub Actions Android APK Builder** (`.github/workflows/build-android-apk.yml`) so you never need to install Android Studio locally.

## 3-Step APK Download & Install

1. **Push to GitHub**: Click **Save to GitHub** in the top toolbar to create your GitHub repository.
2. **Download the compiled APK**:
   - Open your new repository on GitHub and click the **Actions** tab.
   - Click the **Build DeskCast Android APK** workflow run (wait ~2 minutes for the green checkmark).
   - Under **Artifacts**, download **`DeskCast-Android-APK`** and unzip **`DeskCast-Nothing3aPro.apk`**.
3. **Install on your Nothing Phone (3a) Pro**:
   - Transfer `DeskCast-Nothing3aPro.apk` to your phone (or download directly from GitHub on your phone).
   - Tap the file and allow **Install unknown apps** if prompted.
   - Open **DeskCast** on your phone—it opens directly in **Phone Sender** mode. Enter your PC's DeskCast URL (same Wi-Fi IP or hosted URL) and 6-digit pairing code to start mirroring.
