const $ = id => document.getElementById(id);
let install;
globalThis.addEventListener?.("beforeinstallprompt", event => {
  event.preventDefault();
  install = event;
  $("account-install").hidden = false;
});

export function reminders(state, today, {Week,Calendar} = window) {
  const end = Week.sunday(today), w = state.weeks?.[end] || {};
  const horizon = Week.add(today,7);
  const dates = (state.events || []).filter(e => !e.done && Calendar.valid(e.date,2027) && e.date <= horizon)
    .sort((a,b) => a.date.localeCompare(b.date));
  const items = dates.map(e => ({
    label: e.title, detail: (e.date < today ? "Overdue · " : e.date === today ? "Today · " : "") + e.date + (e.time ? " · " + e.time : ""),
    href: "#c" + e.date
  }));
  for (const n of [1,2,3]) {
    if (String(w[`top${n}`] || "").trim() && !w[`done${n}`]) items.push({label:w[`top${n}`], detail:"This week", href:"#week"});
  }
  if (!w.checked) items.push({jump:"checkin",label:"Review your week", detail:today === end ? "Today" : "Sunday · " + end, href:"#week"});
  return items;
}

export function mount({store, toast, welcome, openBackup, askReplace, confirmAction, exportJSON, setMenu}) {
  const plan = window.Online, panel = $("account"), status = $("save-status"), exit = $("lock-button");
  const name = () => store.state.settings?.name || plan.displayName || (plan.cloud ? "My account" : "Guest");
  const header = document.querySelector(".top-right");
  header.insertAdjacentHTML("afterbegin", `<button id="alerts" title="Reminders"><svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 10a7 7 0 0 1 14 0v4l2 4H3l2-4zM10 21h4"/></svg></button>`);
  exit.before(Object.assign(document.createElement("button"), {id:"profile", title:"Account & data"}));
  const profile = $("profile");
  profile.setAttribute("aria-label","Account & data");
  const settings = $("settings");
  $("account-options").append(settings.querySelector(".toggles"));
  $("account-exit").append(exit);
  exit.querySelector("svg")?.remove();
  const accountButton = document.createElement("button");
  accountButton.innerHTML = Views.icon("gear") + "Account & settings";
  settings.before(accountButton);
  settings.hidden = true;
  $("account-label").textContent = plan.cloud ? plan.email : "Only on this browser";
  $("privacy-info").textContent = plan.cloud ? "Firebase stores your plan. Project administrators can read it. Sign out on shared devices." : "Anyone using this browser profile can open this plan. Clearing site data removes it.";
  const time = new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
  let connected = !plan.cloud, kind = status.dataset.kind || "saved";
  function updateStatus() {
    const disconnected = plan.cloud && !connected;
    const issue = kind === "rejected" || kind === "invalid";
    const label = issue ? "Check entry" : disconnected || kind === "offline" ? "Offline" :
      kind === "saving" ? (plan.cloud ? "Syncing" : "Saving") : plan.cloud ? "Saved to cloud" : "Saved in browser";
    if (status.textContent !== label) status.textContent = label;
    status.dataset.disconnected = String(disconnected);
    $("sync-detail").textContent = issue ? status.title : disconnected || kind === "offline"
      ? "Keep this page open. Changes will retry when connected."
      : kind === "saving" ? "Saving your latest edits…" :
      plan.savedAt ? "Last saved from this browser · " + time.format(plan.savedAt) : plan.cloud ? "Cloud plan connected" : "Plan stored on this device";
    $("retry-save").hidden = !store.unsettled;
  }
  plan.status = value => {
    kind = value;
    updateStatus();
  };
  if (plan.cloud) plan.connection(value => {
    connected = value;
    updateStatus();
    if (value) store.refresh();
  });
  $("retry-save").onclick = () => store.save();
  function paint() {
    $("account-name").textContent = name();
    if (!profile.querySelector("img")) profile.textContent = Array.from(name())[0].toUpperCase();
    if (!$("portrait").querySelector("img")) $("portrait").textContent = profile.textContent;
    if (plan.photo && !profile.querySelector("img")) {
      const photo = new Image();
      photo.alt = "";
      photo.referrerPolicy = "no-referrer";
      photo.onload = () => {
        profile.replaceChildren(photo);
        $("portrait").replaceChildren(photo.cloneNode());
      };
      photo.src = plan.photo;
    }
    const items = reminders(store.state, Core.isoDate());
    $("alerts").setAttribute("aria-label", `Reminders (${items.length})`);
    $("alerts").classList.toggle("has-items", items.length > 0);
    $("reminder-items").innerHTML = items.map(i =>
      `<a href="${i.href}" ${i.jump ? 'data-jump="checkin"' : ""}><small>${Core.esc(i.detail)}</small><b>${Core.esc(i.label)}</b></a>`).join("") || "<p>All caught up for this week.</p>";
  }
  plan.paint = paint;
  $("alerts").onclick = () => { paint(); $("reminders").showModal(); };
  for (const dialog of [panel, $("reminders")]) dialog.addEventListener("click", e => {
    if (e.target.closest("a")) dialog.close();
  });
  plan.account = profile.onclick = accountButton.onclick = () => {
    setMenu(false);
    paint();
    updateStatus();
    $("media-detail").textContent = "Photos and videos · " + (plan.media?.summary() || "Check availability in Journal.");
    $("transfer").hidden = plan.cloud || !plan.connect;
    $("preview-guest").hidden = !plan.cloud || !plan.browserPlan();
    $("offline-info").textContent = plan.offlineReady
      ? "Browser plans can open offline. Cloud plans need a connection to reopen."
      : "Connect to the internet before reopening the planner.";
    panel.showModal();
  };
  $("install-app").onclick = async () => {
    await install.prompt();
    install = null;
    $("account-install").hidden = true;
  };
  $("edit-profile").onclick = () => { panel.close(); welcome(true); };
  $("account-backup").onclick = () => { panel.close(); openBackup(); };
  $("clear-plan").onclick = () => {
    if (store.unsettled || store.busy || kind === "invalid" || !connected) return toast("Check your entries and connection before clearing data.");
    const revision = store.revision;
    confirmAction({title:"Clear plan data?",yes:"Clear plan",text:
      `This clears all goals, notes, finances, profile settings and progress in ${plan.label}. A private JSON backup will download first. Media, sign-in and other plans stay unchanged.`},
    async () => {
      if (!connected || store.unsettled || store.revision !== revision) throw Error("Your plan changed. Review it first.");
      exportJSON("before-clear");
      const previous = await store.replace({version:1,goals:[],notes:{},finances:{},settings:{name:""}},revision);
      const cleared = store.revision;
      $("confirm-dialog").close();
      panel.close();
      toast("Plan cleared",async () => {
        try { await store.replace(previous, cleared); toast("Plan restored"); }
        catch { toast("Use your downloaded backup to restore the plan."); }
      });
    });
  };
  $("transfer-login").onclick = async () => {
    if (store.unsettled || store.busy || kind === "invalid") return toast("Wait for your plan to save before connecting.");
    const connect = $("transfer-login");
    connect.disabled = true;
    try { await plan.connect(); }
    catch { toast("Couldn’t connect. Check your connection and allow Google sign-in."); }
    finally { connect.disabled = false; }
  };
  const review = $("guest-review");
  function preview() {
    if (kind === "invalid") { toast("Correct the highlighted entry first."); return false; }
    const guest = plan.browserPlan();
    if (!guest) return false;
    const revision = store.revision;
    const describe = s => `${Core.plural(s.goals.length,"goal")} · ${Core.plural(Object.values(s.notes || {}).filter(Boolean).length,"journal month")}`;
    $("guest-stats").textContent = "Browser · " + describe(guest) + "\nCloud · " + (store.revision ? describe(store.state) : "New plan");
    $("transfer-destination").textContent = "Destination · " + plan.email;
    for (const id of ["copy-goals","copy-plan"]) $(id).onclick = () => {
      try {
        if (store.unsettled || !connected) return toast("Wait for the cloud plan to finish syncing.");
        if (store.revision !== revision || !Core.same(guest, plan.browserPlan())) {
          return toast("One plan changed. Reopen the preview to compare again.");
        }
        const goalsOnly = id === "copy-goals";
        const next = plan.restorePlan(guest, store.state, goalsOnly);
        if (goalsOnly && !store.revision) {
          next.settings = {name:""};
          next.daily = {habits:[],days:{}};
        }
        $("goals-only").checked = goalsOnly;
        review.close();
        askReplace(next,"This browser");
      } catch (e) { toast(e.message); }
    };
    panel.close();
    review.showModal();
    return true;
  }
  $("preview-guest").onclick = preview;
  plan.offerGuest = () => {
    if (!plan.cloud || !plan.fromGuest || !preview()) return false;
    review.addEventListener("close", () => {
      if ($("confirm-dialog").open) $("confirm-dialog").addEventListener("close", () => {
        if (!store.revision) welcome();
      }, {once:true});
      else if (!store.revision) welcome();
    }, {once:true});
    return true;
  };
}
