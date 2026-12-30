# Goalbook Online

Run `python3 site/online.py`, then `python3 -m http.server 8000 --bind 127.0.0.1 --directory _site`. Open [the planner](http://127.0.0.1:8000/app/). Without Firebase configuration, the browser-only option stores one 2027 plan per browser profile. Never enter private data on a shared profile.

## Enable Google sign-in

1. Create a dedicated Firebase project and register a web app. Use the Spark plan. Enable Google under Authentication and add the Pages hostname (for this project, `shix13.github.io`) to authorized domains.
2. Create the default Realtime Database in locked mode. Publish [these rules](../database.rules.json) to the dedicated database before enabling sign-in. Replacing rules on a shared database can disrupt unrelated apps.
3. Set the repository Actions variable `GOALBOOK_FIREBASE` to a JSON object containing the public web app fields `apiKey`, `authDomain`, `projectId`, `databaseURL` and `appId`. Never include admin credentials or private keys. Run the Goalbook website workflow again.
4. Verify Google sign-in, save a test goal, sign out and reopen it on another device. Check that a second account starts with a fresh plan.

Cloud mode keeps authentication in memory. Sign in again after reload. The plan, including journal and money entries, is stored under `plans/<uid>` with a revision and a JSON payload limited to one million characters. Database administrators can read the plan. Browser plans and desktop files are separate and never uploaded automatically. Keep the tab open until the save indicator confirms success.

For isolated rules tests, start Firebase Auth on port 9099 and Realtime Database on port 9000 with the demo project ID `demo-goalbook`. Run `python3 tests/online_rules.py`. The test only uses loopback addresses.
