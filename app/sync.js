"use strict";
// Firebase runs on the authorized Pages origin. Only plan messages cross the private channel.
window.DesktopSync = (() => {
  const url = new URL("https://shix13.github.io/goalbook/app/connect.html");
  const $ = id => document.getElementById(id);
  const localPlan = ({photos, ...plan}) => plan;

  function reconcile(previous, uid, local, record) {
    const {state: remote, saves = []} = record ? JSON.parse(record.payload) : {};
    if (!remote) {
      if (previous.base) throw new Error("Cloud plan unavailable. Check the online planner before reconnecting.");
      return local;
    }
    if (remote.version !== 1 || Core.yearOf(remote) !== 2027 || !Array.isArray(remote.goals))
      throw new Error("Invalid cloud plan. Check the online planner.");
    // A previous write may have succeeded just before a disconnect.
    const base = previous.save && saves.includes(previous.save) ? previous.pending : previous.base;
    if (previous.uid !== uid || !base || Core.same(local, base) || Core.same(local, remote)) return remote;
    if (Core.same(remote, base)) return local;
    return Core.merge(base, local, remote, {twins:true});
  }

  function start(store, toast, setMenu) {
    const button = $("sync-button"), dialog = $("sync-dialog"), connect = $("sync-start");
    const checkpoint = body => store.request("/api/sync", {year: 2027, ...body});
    let session;
    button.hidden = false;

    function status(short, detail) {
      button.querySelector("span").textContent = short;
      $("sync-status").textContent = detail;
    }
    function stop() {
      session?.port.close();
      clearTimeout(session?.timer);
      session = null;
      $("sync-login").replaceChildren();
      connect.hidden = true;
      status("Firebase sync", "Sign in with the same Google account you use online.");
    }
    function fail(error) {
      stop();
      status("Sync paused", error.message);
      toast("Sync paused. " + error.message);
    }
    function changed() {
      const s = session;
      if (!s?.active || !s.online || s.busy || s.writing || store.unsettled) return;
      if (s.local === store.revision && s.cloud === s.record?.revision) return;
      status("Syncing…", s.label);
      clearTimeout(s.timer);
      s.timer = setTimeout(() => sync(s), 100);
    }
    async function sync(s) {
      if (s !== session || !s.online || s.busy || s.writing || store.unsettled) return;
      s.busy = true;
      try {
        const {state, revision} = await store.request("/api/state");
        if (s !== session || store.unsettled || !s.online) return;
        const record = s.record, previous = s.previous, local = localPlan(state);
        const remote = record ? JSON.parse(record.payload).state : null;
        const desired = reconcile(previous, s.uid, local, record);
        const save = Core.same(remote, desired) ? null : crypto.randomUUID();
        if (save && JSON.stringify(desired).length > 999000) throw new Error("Plan too large for cloud sync.");
        const result = await checkpoint({uid:s.uid, generation:previous.generation, revision, base:remote, state:desired, save});
        if (s !== session) return;
        s.previous = {uid:s.uid, generation:result.generation, base:remote, pending:desired, save};
        s.local = result.revision;
        s.cloud = record?.revision;
        if (result.revision !== revision) {
          store.channel?.postMessage("saved");
          await store.refresh();
        }
        if (s !== session) return;
        if (save) {
          s.writing = save;
          status("Syncing…", s.label);
          s.port.postMessage({revision:record?.revision ?? 0, state:desired, save});
        } else if (s.online) {
          status("Firebase synced", s.label + " · 2027 plan synced");
        }
      } catch (error) {
        if (s === session && !error.data?.retry) fail(error);
      } finally {
        s.busy = false;
        if (s === session) changed();
      }
    }

    function receive(s, data) {
      if (s !== session) return;
      if (data.error) return fail(new Error(data.error));
      if ("record" in data) s.record = data.record;
      if (data.uid) {
        s.uid = data.uid;
        s.label = data.label;
        $("sync-login").hidden = true;
      }
      if ("connected" in data) s.online = data.connected;
      if (data.reply === s.writing) s.writing = null;
      if (!s.uid) return;
      if (!s.active) {
        const resume = s.previous.uid === s.uid && !!s.record;
        const cloud = s.record && JSON.parse(s.record.payload).state;
        const count = cloud?.goals?.length;
        if (s.previous.base && !cloud) return fail(new Error("Cloud plan unavailable. Check the online planner."));
        if (s.previous.uid && s.previous.uid !== s.uid && !cloud) return fail(new Error("Reconnect the previously linked account."));
        const action = resume ? "Merge offline edits and resume sync"
          : cloud ? "Use the cloud plan and keep a snapshot of this computer’s plan"
          : "Upload this computer’s plan to the empty account";
        status("Firebase sync", s.label + " · " + store.state.goals.length + " desktop goals · " +
          (count ?? 0) + " cloud goals. " + action + ".");
        connect.textContent = resume ? "Resume sync" : cloud ? "Use cloud plan" : "Upload desktop plan";
        connect.hidden = false;
        connect.disabled = !s.online;
      } else if (!s.online) status("Sync offline", s.label + " · Edits stay on this computer until Firebase reconnects.");
      else {
        if (s.local === store.revision && s.cloud === s.record?.revision && !s.writing)
          status("Firebase synced", s.label + " · 2027 plan synced");
        changed();
      }
    }

    window.addEventListener("message", e => {
      const s = session;
      if (!s || s.paired || e.origin !== url.origin || e.source !== s.frame.contentWindow || e.data !== "goalbook-connect") return;
      s.paired = true;
      s.port.onmessage = ({data}) => {
        try { receive(s, data); } catch { fail(new Error("Could not read the cloud plan.")); }
      };
      e.source.postMessage("connect", url.origin, [s.other]);
    });
    button.onclick = async () => {
      setMenu(false);
      dialog.showModal();
      if (session) return;
      stop();
      const channel = new MessageChannel();
      const s = session = {port:channel.port1, other:channel.port2, frame:document.createElement("iframe")};
      try {
        s.previous = await checkpoint({read:true});
        if (session !== s) return;
        s.frame.title = "Goalbook Google sign-in";
        s.frame.src = url.href;
        $("sync-login").hidden = false;
        $("sync-login").append(s.frame);
      } catch (error) { if (s === session) fail(error); }
    };
    connect.onclick = () => {
      if (!session?.uid || !session.online) return;
      if (store.unsettled || store.replacing) return toast("Wait for local edits to finish saving.");
      session.active = true;
      connect.hidden = true;
      status("Syncing…", session.label);
      dialog.close();
      changed();
    };
    $("sync-stop").onclick = () => { stop(); dialog.close(); };
    dialog.addEventListener("close", () => { if (!session?.active) stop(); });
    window.addEventListener("pagehide", stop);
    return {changed, stop};
  }
  return {start, reconcile};
})();
