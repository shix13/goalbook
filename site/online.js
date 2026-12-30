import {restorePlan} from "./backup.js";
import config from "./config.js";

const $ = id => document.getElementById(id);
const localKey = "goalbook-online-2027";
const sdk = "https://www.gstatic.com/firebasejs/13.5.1/";
const error = message => { $("error").textContent = message; };

function next(current, edit) {
  if ((current?.revision ?? 0) !== edit.revision) return;
  const {saves} = current ? JSON.parse(current.payload) : {saves: []};
  const payload = JSON.stringify({state: edit.state, saves: edit.save ? [...saves.slice(-15), edit.save] : saves});
  if (payload.length > 1000000) throw new RangeError("The plan is full. Shorten some entries and try again.");
  return {revision: edit.revision + 1, payload};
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
    const [app, login, db] = await Promise.all(["app","auth","database"].map(name => import(sdk + "firebase-" + name + ".js")));
    const firebase = app.initializeApp(config);
    const auth = login.initializeAuth(firebase, {persistence:login.inMemoryPersistence, popupRedirectResolver:login.browserPopupRedirectResolver});
    const database = db.getDatabase(firebase);
    $("google").disabled = false;
    $("google").onclick = async () => {
      $("guest").disabled = $("google").disabled = true;
      error("");
      try {
        const {user} = await login.signInWithPopup(auth, new login.GoogleAuthProvider());
        const ref = db.ref(database, "plans/" + user.uid);
        let current;
        // Keep the transaction's starting snapshot current without polling the server.
        await new Promise((resolve, reject) => db.onValue(ref, snapshot => {
          current = snapshot.val();
          resolve();
          window.Online?.refresh?.();
        }, reject));
        await openPlan({
          cloud: true,
          label: "Firebase for " + user.email,
          read: () => current,
          async write(edit) {
            const result = await db.runTransaction(ref, value => next(value, edit), {applyLocally:false});
            current = result.snapshot.val();
            return result.committed ? current : null;
          },
          async leave() { await login.signOut(auth); location.reload(); }
        });
      } catch {
        await login.signOut(auth);
        error("Couldn’t open your cloud plan. Allow pop-ups, check your connection and try again.");
        $("guest").disabled = $("google").disabled = false;
      }
    };
  } catch { error("Google sign-in is unavailable. Reload to try again."); }
}
