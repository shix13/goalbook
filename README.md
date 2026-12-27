# Goalbook 2027

Turn annual goals into monthly actions and weekly habits. Goalbook runs on your computer and opens in your browser. Each month has its own island that grows as you complete your plan.

[Download the launch video (MP4, 1 min 7 sec)](https://github.com/shix13/goalbook/releases/download/v2.11.1/Goalbook-Launch.mp4) · [English captions (SRT)](https://github.com/shix13/goalbook/releases/download/v2.11.1/Goalbook-Launch.en.srt)

![Voyage dashboard showing twelve islands and a demo year in progress](docs/voyage.png)

## Try it locally

You need Python 3.8 or newer and a modern browser. No package installation or online account is required.

1. [Download the source ZIP](https://github.com/shix13/goalbook/archive/refs/heads/main.zip) and unzip it, or clone this repository.
2. Open a terminal in the project folder and run `python3 app/server.py`.
3. Visit [127.0.0.1:18727](http://127.0.0.1:18727). Create a six-digit PIN and save the recovery code somewhere safe. It appears once.
4. Choose the example plan to explore the app or start with a blank year. Check your country and currency before entering amounts.

Keep the terminal open while using Goalbook. Press Ctrl+C to stop it.

### Install on macOS

For a Desktop shortcut, review [the installer](Install%20Goalbook.command) and run `bash "Install Goalbook.command"` from the project folder. It creates **Goalbook 2027.app** on your Desktop and starts a local server. Allow Desktop access if prompted. Running the installer again updates the app and keeps your data.

## Plan your year

- **Voyage** shows monthly progress. Select an island to open that month.
- **Goals** connects annual goals to quarterly milestones, counters and habits.
- **Planner** brings daily check-ins and calendar dates into your weekly review.
- **Money** tracks balances, income and net worth without connecting to a bank.
- **Journal** collects reflections, photos and videos for your year in review.

The [user guide](docs/guide.txt) covers optional phone access, PIN recovery, backups and troubleshooting.

## Keep your data private

On macOS, plans live in `~/Library/Application Support/Goal Tracker 2027/data`. For a separate plan, use `python3 app/server.py --data /path/to/private-folder` and choose a folder outside the repository.

**The PIN locks the interface. Saved plans and exported backups are unencrypted.** Keep them private. Automatic snapshots exclude photos and videos. Export a full `.goalbook` backup to include media before moving computers or updating.

## Development

Run both suites from the repository root with Python 3 and a recent Node.js release. The server tests use temporary data and local ports.

```sh
python3 tests/test_server.py
node tests/test_render.js
```

Bundled assets include [Figtree and Bricolage Grotesque](app/fonts/LICENSE.txt), [Microsoft Fluent Emoji](app/pets/LICENSE.txt) and [QR Code Generator](app/vendor/LICENSE.txt). Each link opens the corresponding license.
