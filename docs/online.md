# Goalbook Online

Run `python3 site/online.py`, then `python3 -m http.server 8000 --bind 127.0.0.1 --directory _site`. Open [the planner](http://127.0.0.1:8000/app/). Without Firebase configuration, the browser-only option stores one 2027 plan per browser profile. Never enter private data on a shared profile.

## Enable Google sign-in

1. Create a dedicated Firebase project and register a web app. Use the Spark plan. Enable Google under Authentication and add the Pages hostname (for this project, `shix13.github.io`) to authorized domains.
2. Create the default Realtime Database in locked mode. Publish [these rules](../database.rules.json) to the dedicated database before enabling sign-in. Replacing rules on a shared database can disrupt unrelated apps.
3. Set the repository Actions variable `GOALBOOK_FIREBASE` to a JSON object containing the public web app fields `apiKey`, `authDomain`, `projectId`, `databaseURL` and `appId`. Never include admin credentials or private keys. Run the Goalbook website workflow again.
4. Verify Google sign-in, save a test goal, sign out and reopen it on another device. Check that a second account starts with a fresh plan.

The web planner restores a valid Firebase session on this browser until sign-out. Drive access may require reconnecting. Unsynced plan drafts are stored unencrypted in browser storage, separated by Google account or guest and year, and cleared after saving. Use a private browser profile. The plan, including journal and money entries, is stored under `plans/<uid>` with a revision and a JSON payload limited to one million characters. Database administrators can read the plan. Browser-only plans stay separate. Desktop sync requires explicit opt-in. Keep the tab open until the save indicator confirms success.

For isolated rules tests, start Firebase Auth on port 9099 and Realtime Database on port 9000 with the demo project ID `demo-goalbook`. Run `python3 tests/online_rules.py`. The test only uses loopback addresses.

## Desktop sync

The desktop source build connects from the default http://127.0.0.1:18727 address. Open Settings → Firebase sync in one desktop tab. Allow the Google pop-up. The sign-in frame on GitHub Pages keeps Firebase credentials in memory and exchanges plan data with the desktop over a private message channel. Forks must update the Pages URL in app/sync.js and app/server.py and authorize their own Pages domain.

The whole 2027 plan syncs, including progress, journal, finances, settings and companion. The PIN and other plans stay local. Before Google sign-in, select the media checkbox to upload the 2027 journal and Time Capsule files to Drive while connected. This is a one-way desktop backup. Open the web Journal with the same Google account to browse the backups. A private cloud-sync.json file beside the local plan holds the account ID and previous plan for merging. Disconnecting ends the session and keeps these local files. Protect the data directory like a backup.

While connected, changes on either device trigger updates. Independent edits merge on reconnect. For concurrent changes to the same field, review the result before continuing. Wait for **Firebase synced** in Settings before switching devices. The desktop save indicator confirms local storage. Locking or closing the tab stops cloud sync.

## Optional Drive backup

Enable Google Drive API in the Firebase project's Google Cloud Console. Under Google Auth Platform → Data Access, add the non-sensitive scope `https://www.googleapis.com/auth/drive.file`. The Google sign-in provider requests the extra scope only when the user opts in. No Drive credential belongs in repository secrets or the plan.

The browser keeps local media in account-specific IndexedDB and sends uploads directly to Google. It discovers private backups by Drive app properties and fetches videos on demand. The Drive folder and files must remain private. Drive storage counts against the user's quota. Reconnect after an expired token. Check backups manually after uploading on another device. The web app keeps only the current version in the Journal. Older files can still be found in My Drive. Pausing backup stops new transfers after any current upload. To revoke access, manage third-party connections in the Google account.

Run `node tests/test_drive.mjs` for offline protocol tests. To verify a deployment, opt in with a test account, upload a small photo and clip, wait for confirmation, then use the same account in another browser and check playback. Verify that a different account sees neither file.

## Account and device storage

**Plan on this device** creates a browser-only plan. In Account & data, use Connect Google to sign in, review the destination, and copy either goals or the full plan. This replaces the selected content after confirmation and starts a backup download. The browser plan remains separate. Choose Keep separate to cancel. A signed-in user can also choose Review browser plan. Photos and videos transfer separately through Journal after enabling Drive.

The profile button opens preferences, save status, and Privacy & recovery. Clear plan data resets the selected 2027 plan after confirmation and starts an unencrypted JSON download. Check that the backup was saved. Undo is available immediately. Clearing a plan keeps media, the Google account, other devices’ unsynced drafts and separate browser plans. Close other tabs and finish syncing first.

The bell lists unfinished calendar items through the next seven days, this week's open priorities and the weekly check-in. These reminders appear inside Goalbook. A browser that offers installation shows Install Goalbook in Account & data. On iOS use Share, then Add to Home Screen. Once the service worker has installed, browser plans reopen offline. Signed-in plans require a connection to reopen. If connectivity drops during editing, leave the tab open until the save indicator confirms success. Only public app files go into the offline cache.

## Money

List accounts under any balance. Use a nickname, a provider and a color. A named row needs an amount, including zero for an empty account. Matching names and providers trigger a duplicate check. Account numbers and credentials are unnecessary.

Closing the editor keeps unfinished rows in unencrypted local browser storage for that plan, year, month and category. Reopen the same editor to continue. Save total applies the entries. Discard removes the draft. Drafts stay on this device, including after sign-out, and require browser storage. If the underlying balances have changed, the editor leaves the older draft unapplied. The desktop PIN and paired phone editions do not persist unfinished account forms.

Choose a month in Accounts. A date next to a balance tells you when it was last entered. Comparisons use the same account ID, so keep the original row when updating a balance. A manually entered aggregate supersedes an older breakdown. Only usual monthly investment contributions carry forward into the next transfer form.

Transfer records a move between two listed cash or emergency fund balances for the selected period. It does not initiate a bank payment. Choosing Starting point changes opening balances. Later explicit snapshots remain unchanged. Cloud transfers and history restores require a confirmed save. History covers the last 20 Money edits in the open tab and clears on reload. Restoring replaces all monetary entries and targets in this year while preserving other plan data. Export a plan backup for longer retention.

Savings rate divides savings by positive income across the check-in period. Skipped months share the rate for that period. Monthly gain compares adjacent investment valuations after subtracting net deposits. It is a currency amount. A missing prior valuation leaves a gap.

The provider icons bundled in extras.css come from the public site icons of [BPI](https://www.bpi.com.ph/), [Maya](https://www.maya.ph/), [GoTyme](https://www.gotyme.com.ph/), [GCash](https://gcash.com/), [Metrobank](https://www.metrobank.com.ph/) and [Tonik](https://tonikbank.com/). Other names use initials. Choosing a bank makes no requests to that bank.
