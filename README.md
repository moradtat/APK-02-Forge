# APK Cloud Builder

APK Cloud Builder is a desktop app that turns an Android, Flutter, React Native, Expo, Capacitor, Cordova, or plain web project into an APK using GitHub Actions. The project is uploaded to a private GitHub repository, a project-specific workflow is injected, and the resulting APK artifact is downloaded to a folder you choose.

## Features

- Electron, TypeScript, and React desktop UI for Windows, Linux, and macOS.
- Drag-and-drop ZIP or folder import with safe extraction and zip-slip protection.
- Automatic project detection with manual override.
- GitHub personal access token and OAuth device-flow authentication.
- GitHub token storage in the operating system credential store through `keytar`.
- Private repository creation or use of an existing repository.
- Git Data API uploads with generated `.github/workflows/build-apk.yml`.
- Live workflow status, jobs, elapsed time, logs, cancellation, and retry helpers.
- APK artifact extraction, local download, history, artifact cleanup, repository cleanup, and optional ADB installation.
- Separate workflow templates for native Android, Flutter, React Native, Expo, Capacitor, Cordova, and plain web projects.
- English, French, and Arabic UI with RTL support and dark/light themes.
- Optional project metadata updates, APK manifest metadata, icon densities, local keystore generation, and post-download repository cleanup.

## Project structure

```text
electron/                 Main process, preload, GitHub and build services
shared/                   Shared types, detection, paths, and error parsing
src/                      React renderer and translations
workflows/                One GitHub Actions template per project type
tests/                    Unit tests and sample fixture projects
docs/                     Short user guides
electron-builder.yml      Windows, Linux, and macOS packaging configuration
```

## Development

Requirements: Node.js 22 or newer and npm.

```bash
npm install
npm run dev
```

Useful checks:

```bash
npm run typecheck
npm test
npm run build
```

The production renderer is written to `dist/`; the Electron main and preload bundles are written to `dist-electron/`.

## Packaging

```bash
npm run dist
```

On Windows, electron-builder produces an NSIS installer in `release/`, named similar to `APK-Cloud-Builder-Setup-1.0.0.exe`. Linux AppImage and macOS DMG targets are also configured. Native modules such as `keytar` are rebuilt by electron-builder during packaging.

## GitHub authentication

### Personal access token

Create a token on GitHub and grant access only to repositories you intend to use.

For a classic token, the app requests the `repo` and `workflow` scopes. For a fine-grained token, grant:

- Actions: read and write
- Contents: read and write
- Metadata: read
- Administration: write only when the app should create repositories

Paste the token into **Connect to GitHub**. It is stored with `keytar` in Windows Credential Manager, macOS Keychain, or the appropriate Linux secret service. It is never written to build history, logs, or source files. Use **Disconnect** to delete it.

### Device flow

The app can also use GitHub's OAuth device flow. Create a GitHub OAuth app with device flow enabled and enter its public client ID in the app. The user code is entered at `https://github.com/login/device`. No OAuth client secret is required or stored by the app.

## Using the app

1. Read and accept the notice that project build scripts will run on GitHub's servers.
2. Connect to GitHub with a token or device flow.
3. Drop a ZIP or project folder, or use the browse buttons. The original input is not modified.
4. Review the detected project type and override it if necessary.
5. Choose a new private repository or an existing repository you own.
6. Select debug or release, review app settings, and optionally exclude likely secret files.
7. Start the cloud build and watch jobs and logs.
8. When the run completes, choose **Download APK** and select an output folder.
9. Use **Install via ADB** when `adb` is available on `PATH` and a device is connected.

The importer excludes `.git`, `node_modules`, Gradle and Dart caches, IDE folders, existing APKs, `local.properties`, and operating-system junk. Files larger than 100 MB are skipped with a warning because of GitHub's per-file limit. Likely secrets such as `.env`, keystores, private keys, and service-account files are flagged; exclusion is enabled by default.

## Workflow templates

The templates in `workflows/` use `ubuntu-latest`, Temurin Java, Android SDK setup, dependency caching where applicable, APK artifact upload, log artifact upload, and a debug-key fallback for release signing.

| Project type | Template | Build path |
| --- | --- | --- |
| Native Android | `native-android.yml` | Gradle wrapper detection and `assembleDebug`/`assembleRelease` |
| Flutter | `flutter.yml` | `flutter pub get` and `flutter build apk` |
| React Native | `react-native.yml` | npm/yarn install and Android Gradle build |
| Expo | `expo.yml` | `expo prebuild` and Android Gradle build |
| Capacitor | `capacitor.yml` | web build, `cap sync android`, Gradle build |
| Cordova | `cordova.yml` | Cordova Android platform and build |
| Plain web | `web.yml` | Capacitor wrapper generation and Gradle build |

If a keystore is supplied, the app stores its base64 content, alias, and passwords as GitHub Actions repository secrets. The workflow decodes and uses them with `apksigner`. Without a keystore, release builds use a generated debug keystore. Keep any real keystore and its passwords backed up separately.

## Error helper

Failed logs are scanned for common Java, Android SDK, Gradle, memory, AndroidX, namespace, minSdk, dependency, Flutter, and Node failures. The UI explains each condition in plain language. Safe automatic fixes are currently applied for Gradle heap exhaustion and missing AndroidX/Jetifier properties; other diagnostics require manual project changes.

## Troubleshooting

- **Connect to GitHub fails:** verify the token scopes, token expiration, and repository access.
- **Workflow dispatch returns 404/422:** confirm the repository allows Actions and that `.github/workflows/build-apk.yml` was pushed to the default branch.
- **Rate limit:** wait for GitHub's rate-limit window or use a token with appropriate access.
- **Large file skipped:** remove or externalize files larger than 100 MB.
- **No APK artifact:** open the GitHub Actions run, inspect the failed step, and use the error helper or logs.
- **ADB unavailable:** install Android Platform Tools separately and add `adb` to `PATH`; ADB is optional and is not bundled.
- **Local keystore generation unavailable:** install a JDK so `keytool` is available on `PATH`.
- **Packaging native-module error:** run `npm run dist` on the target OS with the electron-builder native rebuild toolchain available.

## Project and artifact helpers

- Optionally apply the app name, package ID, version name, and version code to the imported project copy's Gradle, manifest, resource, Flutter, Expo, and Capacitor files. The original input is never modified.
- Read the package name, version name, and version code from downloaded APK manifests and show them with the file size.
- Generate `ic_launcher` and `ic_launcher_round` images for mdpi through xxxhdpi densities from one icon image.
- Generate a local JKS keystore with `keytool` when a JDK is installed. Passwords are passed to `keytool` through environment variables rather than command-line arguments. Back up the keystore and passwords separately.
- Optionally delete the build repository after a successful APK download. Cleanup failures are reported without discarding the downloaded APK.

QR-based LAN file serving is intentionally not implemented because it would expose project or APK files to other devices on the network. Use the downloaded APK or an authenticated GitHub artifact instead.

## License

MIT
