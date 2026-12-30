# APK Cloud Builder — User guide

## Before you start

APK Cloud Builder uploads your project to GitHub and runs its build scripts on GitHub's servers. Use a private repository and only upload code you trust.

## Connect GitHub

Choose **Connect to GitHub**. Paste a GitHub personal access token with repository and workflow permissions, or use the device flow with an OAuth client ID. You can disconnect at any time; this deletes the stored token.

## Build an APK

1. Drop a ZIP file or project folder into the import area, or use **Browse ZIP** / **Browse folder**.
2. Check the detected project type. Change it manually if needed.
3. Choose **Create a private repository** or select an existing repository.
4. Choose debug or release. Review the app name, package ID, and version fields.
5. Leave **Exclude likely secret files** enabled unless you intentionally need those files.
6. Accept the security notice and select **Start cloud build**.
7. Wait for the run to finish. You can cancel it or inspect live logs while it runs.
8. Select **Download APK**, then choose a folder on your computer.

If the build fails, read the plain-language diagnostics. Use **Auto-fix and retry** when a safe fix is offered.

## Troubleshooting

- If GitHub authentication fails, check the token permissions and expiration.
- If no APK is produced, open the Actions run and inspect the logs.
- If ADB installation is unavailable, install Android Platform Tools and make sure `adb` is on your `PATH`.
- Files larger than 100 MB are skipped; split or remove them before uploading.

## Short French guide

Voir `USER_GUIDE_FR.md`.
