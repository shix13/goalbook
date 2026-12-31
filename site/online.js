import {prepare, next} from "./firebase.js";
import {restorePlan} from "./backup.js";
import {openLibrary} from "./library.js";
import config from "./config.js";

const $ = id => document.getElementById(id);
const localKey = "goalbook-online-2027";
const error = message => { $("error").textContent = message; };

const guest = {
  label: "this browser",
  read: () => JSON.parse(localStorage.getItem(localKey)),
  write(edit) {
    const save = () => {
      const value = next(this.read(), edit);
      if (value) localStorage.setItem(localKey, JSON.stringify(value));
      return value;
    };
    return navigator.locks ? navigator.locks.request(localKey, save) : save();
  },
  leave: () => location.reload()
};

async function openPlan(plan) {
  const initial = await (await fetch("example.json")).json();
  initial.settings.welcome = true;
  // Use the desktop store's existing revision checks and conflict merge.
  plan.fetch = async (path, options) => {
    if (!/^\/api\/(state|revision)(\?|$)/.test(path)) return Response.json({error:"Desktop feature"}, {status:400});
    try {
      if (options.body) {
        const saved = await plan.write(JSON.parse(options.body));
        return saved ? Response.json({revision:saved.revision}) : Response.json({error:"Plan changed. Review the latest version and try again."}, {status:409});
      }
      const record = await plan.read();
      const data = record ? JSON.parse(record.payload) : {state:initial, saves:[]};
      return Response.json({...data, revision:record?.revision ?? 0, year:2027});
    } catch (e) {
      if (e instanceof RangeError || e.name === "QuotaExceededError") return Response.json({error:e.message}, {status:400});
      throw e;
    }
  };
  plan.restorePlan = restorePlan;
  window.Online = plan;
  plan.openLibrary = openLibrary;
  window.CapsuleVideos = window.Videos;
  window.Videos = undefined;
  $("gate").hidden = true;
  document.documentElement.classList.remove("pin-locked");
  const script = document.createElement("script");
  script.src = "app.js";
  document.head.append(script);
}

$("guest").onclick = async () => {
  try {
    localStorage.setItem(localKey + "-check", "1");
    localStorage.removeItem(localKey + "-check");
    await openPlan(guest);
  } catch { error("Browser storage is unavailable. Allow site storage and reload."); }
};

if (config) {
  $("cloud").hidden = false;
  $("google").disabled = true;
  try {
    const signIn = await prepare(config);
    try { $("include-drive").checked = localStorage.getItem("gb-drive-choice")==="yes"; } catch {}
    $("google").disabled = false;
    $("google").onclick = async () => {
      $("guest").disabled = $("google").disabled = true;
      error("");
      try {
        const plan = await signIn(() => window.Online?.refresh?.(), () => error("Cloud access ended. Reload to sign in again."), $("include-drive").checked);
        try { localStorage.setItem("gb-drive-choice",$("include-drive").checked ? "yes" : "no"); } catch {}
        await openPlan(plan);
      } catch {
        error("Couldn’t open your cloud plan. Allow pop-ups, check your connection and try again.");
        $("guest").disabled = $("google").disabled = false;
      }
    };
  } catch { error("Google sign-in is unavailable. Reload to try again."); }
}
