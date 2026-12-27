# Goalbook 2027

[![Tests](https://github.com/shix13/goalbook/actions/workflows/test.yml/badge.svg)](https://github.com/shix13/goalbook/actions/workflows/test.yml) · [Apache 2.0](LICENSE)

Turn annual goals into monthly actions and weekly habits. Goalbook runs on your computer and opens in your browser. Each month has its own island that grows as you complete your plan.

[Download the launch video (MP4, 1 min 7 sec)](https://github.com/shix13/goalbook/releases/download/v2.11.1/Goalbook-Launch.mp4) · [English captions (SRT)](https://github.com/shix13/goalbook/releases/download/v2.11.1/Goalbook-Launch.en.srt)

![Voyage dashboard showing twelve islands and a demo year in progress](docs/voyage.png)

| Weekly habits and streaks | Annual goals and progress |
| --- | --- |
| [![Weekly planner with daily habits and a weekly review](docs/week.png)](docs/week.png) | [![Annual goals grouped by category](docs/goals.png)](docs/goals.png) |

## Try it locally

You need Python 3.8 or newer and a modern browser. No package installation or online account is required.

On macOS, choose the [encrypted vault](#encrypted-vault-on-macos) before entering personal data if you want encryption at rest. The standard launch stores data in plain files.

1. [Download the source ZIP](https://github.com/shix13/goalbook/archive/refs/heads/main.zip) and unzip it, or clone this repository.
2. Open a terminal in the project folder and run `python3 app/server.py`.
3. Visit [127.0.0.1:18727](http://127.0.0.1:18727). Create a six-digit PIN and save the recovery code somewhere safe. It appears once.
4. Choose the example plan to explore the app or start with a blank year. Check your country and currency before entering amounts.

Keep the terminal open while using Goalbook. Press Ctrl+C to stop it.

### Install on macOS

This release is distributed as source. Apple has not notarized the installer. For a Desktop shortcut, review [the installer](Install%20Goalbook.command) and run `bash "Install Goalbook.command"` from the project folder. It creates **Goalbook 2027.app** on your Desktop and starts a local server. Allow Desktop access if prompted. Running the installer again updates the app and keeps your data.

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

Run the core suites from the repository root with Python 3 and a recent Node.js release. The server tests use temporary data and local ports.

```sh
python3 tests/test_server.py
node tests/test_render.js
```

On macOS, `python3 tests/test_vault.py` tests disposable encrypted images. Run `bash scripts/package-macos.sh --check` to build and verify a temporary installer image. For distribution, set `SIGN_IDENTITY` to a Developer ID Application identity and `NOTARY_PROFILE` to a local notarytool Keychain profile. Run the same script without `--check` to sign, notarize and staple the installer.

## License

Goalbook is licensed under the [Apache License 2.0](LICENSE). Bundled assets include [Figtree and Bricolage Grotesque](app/fonts/LICENSE.txt), [Microsoft Fluent Emoji](app/pets/LICENSE.txt) and [QR Code Generator](app/vendor/LICENSE.txt). Each link opens the corresponding license.
