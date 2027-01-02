import {prepare, next} from "./firebase.js";
import {restorePlan} from "./backup.js";
import {openLibrary} from "./library.js";
import {mount} from "./account.js";
import config from "./config.js";

const $ = id => document.getElementById(id);
const localKey = "goalbook-online-2027";
const error = message => { $("error").textContent = message; };

let offlineReady = false;
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").then(() => navigator.serviceWorker.ready).then(() => {
    offlineReady = true;
    if (window.Online) window.Online.offlineReady = true;
  }).catch(() => {});
}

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
  const saveKey = "gb-saved:" + (plan.cloud ? "user:" + plan.uid : "guest");
  try {
    const last = JSON.parse(localStorage.getItem(saveKey));
    if (last && Number.isFinite(last.time) && last.revision === plan.read()?.revision) plan.savedAt = new Date(last.time);
  } catch { /* Optional timestamp only. */ }
  plan.mount = mount;
  plan.offlineReady = offlineReady;
  plan.browserPlan = () => {
    try {
      const state = JSON.parse(guest.read()?.payload || "null")?.state;
      return Array.isArray(state?.goals) ? state : null;
    }
    catch { return null; }
  };
  if (plan.cloud) {
    try {
      plan.fromGuest = sessionStorage.getItem("gb-transfer") === plan.uid;
      sessionStorage.removeItem("gb-transfer");
    } catch {}
  }
  // Use the desktop store's existing revision checks and conflict merge.
  plan.fetch = async (path, options) => {
    if (!/^\/api\/(state|revision)(\?|$)/.test(path)) return Response.json({error:"Desktop feature"}, {status:400});
    try {
      if (options.body) {
        const saved = await plan.write(JSON.parse(options.body));
        if (saved) {
          plan.savedAt = new Date();
          try { localStorage.setItem(saveKey, JSON.stringify({revision:saved.revision,time:plan.savedAt.getTime()})); } catch {}
        }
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
  $("guest").disabled = true;
  try {
    localStorage.setItem(localKey + "-check", "1");
    localStorage.removeItem(localKey + "-check");
    await openPlan(guest);
  } catch { $("guest").disabled = false; error("Browser storage is unavailable. Allow site storage and reload."); }
};

if (config) {
  try { $("include-drive").checked = localStorage.getItem("gb-drive-choice")==="yes"; } catch {}
  $("cloud").hidden = false;
  $("google").disabled = true;
  try {
    $("login-progress").textContent = "Checking for a saved session…";
    const signIn = await prepare(config, true);
    $("login-progress").textContent = "";
    guest.connect = async () => {
      const cloud = await signIn(() => {}, () => {});
      try { sessionStorage.setItem("gb-transfer", cloud.uid); } catch {}
      location.reload();
    };
    async function enter(resume) {
      if ($("guest").disabled) return;
      $("guest").disabled = $("google").disabled = true;
      error("");
      $("login-progress").textContent = resume ? "Checking for a saved session…" : "Opening your plan…";
      try {
        const withDrive = !resume && $("include-drive").checked;
        const plan = await signIn(() => window.Online?.refresh?.(),
          () => error("Cloud access ended. Reload to sign in again."), withDrive, resume);
        if (!plan) return;
        if (!resume) {
          try { localStorage.setItem("gb-drive-choice", withDrive ? "yes" : "no"); } catch {}
        }
        await openPlan(plan);
      } catch {
        error(resume ? "Couldn’t reopen your plan. Check your connection or sign in again."
          : "Couldn’t open your cloud plan. Allow pop-ups, check your connection and try again.");
      } finally {
        $("login-progress").textContent = "";
        $("guest").disabled = $("google").disabled = false;
      }
    }
    $("google").onclick = () => enter(false);
    await enter(true);
  } catch {
    $("login-progress").textContent = "";
    error("Cloud sign-in needs a connection. You can still use a separate plan on this device.");
  }
}
