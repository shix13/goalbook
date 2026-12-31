# Goalbook 2027

[![Tests](https://github.com/shix13/goalbook/actions/workflows/test.yml/badge.svg)](https://github.com/shix13/goalbook/actions/workflows/test.yml) · [Apache 2.0](LICENSE)

Turn annual goals into monthly actions and weekly habits. Goalbook runs on your computer and opens in your browser. Each month has its own island that grows as you complete your plan.

[Download the Goalbook video (MP4, 43 sec)](https://github.com/shix13/goalbook/releases/download/v2.13/Goalbook-Ad.mp4) · [English captions (SRT)](https://github.com/shix13/goalbook/releases/download/v2.13/Goalbook-Ad.en.srt)

## [Use Goalbook online](https://shix13.github.io/goalbook/app/)

The 2027 web planner works without installing anything. Browser-only plans stay in that browser profile and are lost if you clear site data. Anyone using the profile can open them. Open **Settings → Backup and restore** to export a private JSON file or import a 2027 plan. Sign in first to save it to Firebase. **Restore goals only** keeps the rest of your plan. Clear it for a full plan replacement. Full .goalbook archives require the desktop app.

**Journal → Time Capsule** keeps yearly conversations in the 2027 plan. Pick the year you recorded a message, upload the video, then choose **Record reaction**. Each video has its own player and download. Send a written message to next year and return on January 1 to answer. This is an in-app date prompt, not a secure time lock or email service.

Time Capsule appears at the top of Voyage from December 1 through January 7. The 2025 → 2026 and 2026 → 2027 messages and reactions stay separate.

**Google Drive backup** is optional. Select the backup checkbox before Google sign-in or choose **Enable Drive backup** in Journal. Existing and new photos, monthly videos, saved Time Capsule messages and reactions for that account automatically upload to the user's own Goalbook folder in My Drive. For guest media on this browser, choose **Import browser-only media** after connecting. Check that the correct account is shown first. Existing slots are skipped. Written messages, replies and finances use the plan's storage.

Keep the tab open until **Backed up to Google Drive** appears. Use the same Google account with Drive enabled on a new device or after clearing site data. Reconnect when access expires. Clearing site data before upload can lose files. JSON exports exclude media. Removing or replacing a file in Goalbook retains the old backup in Drive. Record up to five minutes or choose an MP4, MOV or WebM up to 4 GB, subject to browser and disk limits. [Firebase setup for maintainers](docs/online.md).

**Desktop sync is available from source.** On the 2027 plan, open **Settings → Firebase sync → Continue with Google**. Check the email and goal counts before choosing **Use cloud plan**. Goalbook saves a local snapshot before replacing your desktop plan. An empty account offers **Upload desktop plan**. Keep the desktop tab unlocked and check Settings for **Firebase synced**. After a lock or reload, sign in again and choose **Resume sync** to merge offline edits. [Sync details and privacy](docs/online.md#desktop-sync).

In the web planner and current source, select **Adopt a pet → Meet in 3D** to try the four companions. Once adopted, tap your pet and choose **Play in 3D**. Drag to turn, zoom, or tap to pet. Each daily task earns one meal. Feeding fills one segment of the daily health bar. Playing never spends a meal. The 3D view requires WebGL.

## [Download Goalbook](https://shix13.github.io/goalbook/#download)

| Computer | Download | Install |
| --- | --- | --- |
| Mac (Apple Silicon and Intel) | [Mac disk image](https://github.com/shix13/goalbook/releases/download/v2.13/Goalbook-2.13-Mac-Universal.dmg) | Open the DMG, drag **Goalbook** to **Applications**, then open it there. |
| Windows 10 or 11 (x64) | [Windows setup](https://github.com/shix13/goalbook/releases/download/v2.13/Goalbook-2.13-Windows-x64-Setup.exe) | Run the installer and open **Goalbook** from Start. |
| Ubuntu or Debian desktop | [Linux package](https://github.com/shix13/goalbook/releases/download/v2.13/Goalbook-2.13-Linux.deb) | Open the DEB in your software installer, install the required packages and find **Goalbook** in the app menu. |

**Keep the Goalbook window open** while you use the browser. Choose **Open in browser** to reopen your plan. Wait for “All saved” before closing the window. Close any older Goalbook server before starting the new app.

The Mac and Windows apps include Python. On Linux the package manager installs Python and Tk. The Windows build supports the desktop planner. Phone pairing requires network tools typically available on macOS and Linux.

**First launch.** The Mac build lacks Apple notarization and the Windows installer is unsigned. You may see a warning. Only proceed if you trust the download. See [Apple’s first-open guidance](https://support.apple.com/en-us/102445) if the Mac app is blocked.

These downloads use the standard local library. They leave the separate encrypted vault unchanged. The PIN locks the app interface. Standard files and exports remain unencrypted.

![Voyage dashboard showing twelve islands and a demo year in progress](docs/voyage.png)

| Weekly habits and streaks | Annual goals and progress |
| --- | --- |
| [![Weekly planner with daily habits and a weekly review](docs/week.png)](docs/week.png) | [![Annual goals grouped by category](docs/goals.png)](docs/goals.png) |

## Automatic updates

Install 2.13 manually once if you have 2.12 or earlier. In the desktop window, enable **Install updates from GitHub when I quit**. The app checks GitHub on startup and once a day while open. It downloads newer stable installers, verifies the Goalbook signature and checksum, then installs on quit. Linux may ask for administrator approval. On Mac, keep Goalbook in a writable Applications folder. Reopen the app after installation. Uncheck the option to cancel a pending installation.

Checking is off by default. Update requests go to GitHub without your plan, PIN or journals. The source launcher and encrypted vault use manual updates.

## Run from source

You need Python 3.8 or newer and a modern browser. No package installation or online account is required.

On macOS, choose the [encrypted vault](#encrypted-vault-on-macos) before entering personal data if you want encryption at rest. The standard launch stores data in plain files.

1. [Download the source ZIP](https://github.com/shix13/goalbook/archive/refs/heads/main.zip) and unzip it, or clone this repository.
2. Open a terminal in the project folder and run `python3 app/server.py`.
3. Visit [127.0.0.1:18727](http://127.0.0.1:18727). Create a six-digit PIN and save the recovery code somewhere safe. It appears once.
4. Choose the example plan to explore the app or start with a blank year. Check your country and currency before entering amounts.

Keep the terminal open while using Goalbook. Press Ctrl+C to stop it.

### Alternative macOS shortcut for source users

For a Desktop shortcut that uses your own Python installation, review [the installer](Install%20Goalbook.command) and run `bash "Install Goalbook.command"` from the project folder. It creates **Goalbook 2027.app** on your Desktop and starts a local server. Allow Desktop access if prompted. Running the installer again updates the app and keeps your data.

## Plan your year

- **Voyage** shows monthly progress. Select an island to open that month.
- **Goals** connects annual goals to quarterly milestones, counters and habits.
- **Planner** brings daily check-ins and calendar dates into your weekly review.
- **Money** tracks balances, income and net worth without connecting to a bank.
- **Journal** collects reflections, photos and videos for your year in review.

The [user guide](docs/guide.txt) covers optional phone access, PIN recovery, backups and troubleshooting.

## Keep your data private

On macOS, plans live in `~/Library/Application Support/Goal Tracker 2027/data`. For a separate plan, use `python3 app/server.py --data /path/to/private-folder` and choose a folder outside the repository.

**The PIN locks the interface. Standard plans and .goalbook exports are unencrypted.** Keep them private. Automatic snapshots exclude photos and videos. Export a full `.goalbook` backup to include media before moving computers or updating.

### Encrypted vault on macOS

Run `python3 vault.py` in Terminal from the source folder. Choose a passphrase of at least 12 characters and open [the vault on port 18728](http://127.0.0.1:18728). The vault stores plans, finances, journals, media and snapshots in an AES-256 encrypted disk image. Press Ctrl+C in Terminal and wait for ejection to protect the files at rest. Locking the interface or closing the browser leaves the image mounted.

**Keep your passphrase safe.** The PIN and recovery code cannot recover it. Always use `python3 vault.py` to reopen this library. The Desktop shortcut opens the standard library.

To migrate, export a full backup from the standard library, import it into the vault, then reopen the vault and check your plans and media. The original library and download remain unencrypted. Protect those copies separately.

### Encrypt a backup on macOS

Run `python3 vault.py --seal "/path/to/backup.goalbook"`. This creates a separate password-protected `.goalbook.dmg` alongside the original. Open the DMG in Finder, then import the enclosed `.goalbook` file from **Backup and restore**. Eject the disk image when finished. Store only the encrypted copy off-device if you need confidentiality.

## Development

The [Desktop packages workflow](.github/workflows/desktop.yml) builds and tests these downloads from a clean checkout. The [launcher](packaging-desktop/desktop.py) starts the same local server as the source version.

Run the core suites from the repository root with Python 3 and a recent Node.js release. The server tests use temporary data and local ports.

```sh
python3 tests/test_server.py
node tests/test_render.js
```

On macOS, `python3 tests/test_vault.py` tests disposable encrypted images. Run `bash scripts/package-macos.sh --check` to build and verify a temporary installer image. For distribution, set `SIGN_IDENTITY` to a Developer ID Application identity and `NOTARY_PROFILE` to a local notarytool Keychain profile. Run the same script without `--check` to sign, notarize and staple the installer.

### Publishing a desktop release

1. Keep the version in `app/server.py`, `app/launch.sh`, the desktop package scripts and Windows workflow filename in sync. Run **Desktop packages** on main.
2. Use the five files from **Signed-release** together. The signing job uses the main-only `goalbook-signing` environment. Retain the same signing key so installed apps can verify future releases.
3. Attach the installers, `SHA256SUMS.txt` and `goalbook-update.txt` to a draft tagged `vX.Y` or `vX.Y.Z` at the tested commit. Publish as the latest stable release after verification. GitHub Pages refreshes the site on publication. If you add assets later, rerun **Goalbook website**.

## License

Goalbook is licensed under the [Apache License 2.0](LICENSE). Bundled assets include [Figtree and Bricolage Grotesque](app/fonts/LICENSE.txt), [Three.js r160](app/pets/LICENSE.txt) and [QR Code Generator](app/vendor/LICENSE.txt). Each link opens the corresponding license.
