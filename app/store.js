"use strict";
/* Autosave.
 *
 * Every save carries an id, and the server lists the ids it wrote. So when a reply is lost we can
 * tell whether that save landed before merging, and an edit is never applied twice or undone.
 */
(root => {
  const {clone, same, merge} = root.Core;
  const PREFIX = "goalbook-draft:";
  const random = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

  class GoalStore {
    constructor({fetcher, storage, draftPrefix = PREFIX, onChange, onStatus, onLocked = () => {}, onEdit = () => {}, onUpdated = () => {}}) {
      Object.assign(this, {fetcher, storage, onChange, onStatus, onLocked, onEdit, onUpdated});
      this.device = "laptop";
      this.draftPrefix = draftPrefix;
      this.id = draftPrefix + random();
      this.release = null;
      this.channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("goalbook-2027") : null;
      if (this.channel) this.channel.onmessage = () => this.refresh();
      this.state = this.base = null;
      this.pending = []; // saves whose outcome is not known
      this.revision = 0;
      this.year = null; // fixed on load, so a tab never drifts into another year
      this.years = [];
      this.videos = {}; // kept by the server beside the plan, never merged
      this.version = null;
      this.videoDrafts = null; // null: the server can't keep unsaved recordings
      this.applied = []; // adopted drafts kept until copied or saved
      this.busy = this.replacing = this.stopped = this.unsure = this.twins = false;
      this.refused = null;
      this.timer = null;
    }

    get dirty() { return !!this.state && !same(this.state, this.base); }
    get unsettled() { return this.dirty || this.unsure; }

    url(path) {
      return this.year ? `${path}${path.includes("?") ? "&" : "?"}year=${this.year}` : path;
    }

    fail(response, data) {
      if (response.status === 401) { this.keepDraft(); this.onLocked(data.locked === true); }
      return Object.assign(new Error(data.error || "Request failed"), {status: response.status, data});
    }

    async request(path, body, wait = 10000) {
      if (this.stopped) throw new Error("Goalbook is locked");
      const controller = new AbortController(), limit = setTimeout(() => controller.abort(), wait);
      const options = {signal: controller.signal};
      if (body !== undefined) Object.assign(options, {method: "POST", headers: {"Content-Type": "application/json", "X-Goal-Tracker": "1"}, body: JSON.stringify(body)});
      try {
        const response = await this.fetcher(this.url(path), options);
        const data = await response.json();
        if (!response.ok) throw this.fail(response, data);
        return data;
      } finally { clearTimeout(limit); }
    }

    async upload(path, file, type) {
      if (this.stopped) throw new Error("Goalbook is locked");
      const response = await this.fetcher(path, {method: "POST", headers: {"Content-Type": type, "X-Goal-Tracker": "1"}, body: file});
      const data = await response.json();
      if (!response.ok) throw this.fail(response, data);
      return data;
    }

    async load() {
      let data;
      try {
        data = await this.request("/api/state");
      } catch (error) {
        if (error.data?.year) { this.year = error.data.year; this.years = error.data.years; }
        throw error;
      }
      this.year = data.year || root.Core.yearOf(data.state);
      this.years = data.years || [this.year];
      this.device = data.device || "laptop";
      this.videos = data.videos || {};
      this.version = data.version || null;
      this.videoDrafts = data.videoDrafts || null;
      root.Core.setCarried(data.carried || null);
      this.id = `${this.draftPrefix}${this.year}:${random()}`;
      this.revision = data.revision;
      this.base = data.state;
      this.state = clone(data.state);
      if (this.device === "phone") {
        // An older version left drafts on phones: apply them once, then keep nothing.
        await this.restoreDrafts(data.saves || []);
        this.keepDraft(); // on a phone this writes nothing
      } else {
        this.claim();
        await this.restoreDrafts(data.saves || []);
      }
      if (!this.unsettled) this.twins = false;
      if (this.unsettled) this.schedule(); else this.onStatus("saved");
      return data;
    }

    /* Held for as long as the tab lives, so other tabs leave its draft alone. */
    claim() {
      const locks = root.navigator?.locks;
      if (!locks) return;
      locks.request(this.id, () => new Promise(done => { this.release = done; })).catch(error => console.warn("Tab lock", error));
    }

    async whenAbandoned(key, adopt) {
      const locks = root.navigator?.locks;
      if (!locks) { adopt(); return; }
      const controller = new AbortController();
      // A reload needs a moment before the old page lets go of its lock.
      const limit = setTimeout(() => controller.abort(), 1500);
      try {
        await locks.request(key, {signal: controller.signal}, () => adopt());
      } catch (error) {
        if (error.name !== "AbortError") throw error; // AbortError: that tab is still open and will save it
      } finally { clearTimeout(limit); }
    }

    async restoreDrafts(saves) {
      try {
        if (!this.storage) return;
        const keys = Array.from({length: this.storage.length}, (_, i) => this.storage.key(i)).filter(k => {
          if (!k?.startsWith(this.draftPrefix)) return false;
          const rest = k.slice(this.draftPrefix.length); // drafts from before 2.3 carry no year and belong to 2027
          return rest.startsWith(`${this.year}:`) || (this.draftPrefix === PREFIX && this.year === 2027 && !rest.includes(":"));
        });
        await Promise.all(keys.map(key => this.whenAbandoned(key, () => {
          const raw = this.storage.getItem(key);
          if (!raw || raw.startsWith("sealed:")) return; // locked away, and not to be mistaken for damage
          try {
            const draft = JSON.parse(raw), landed = new Set(saves);
            const sent = (draft.pending || []).filter(p => landed.has(p.id)).pop();
            // A draft from before saves had ids can't say whether it already landed.
            if (!draft.pending) this.twins = true;
            this.state = merge(sent ? sent.state : draft.base, draft.state, this.state, {twins: !draft.pending});
            // Its last save may still be on the way.
            const waiting = (draft.pending || []).filter(p => !landed.has(p.id) && p.revision === this.revision);
            if (waiting.length) { this.pending.push(...waiting); this.unsure = true; }
            this.applied.push(key);
            if (this.device !== "phone") this.keepDraft();
          } catch (error) { console.warn("Skipped an unreadable draft", error); }
        })));
      } catch (error) { console.warn("Draft storage is unavailable", error); }
    }

    keepDraft() {
      if (!this.storage || !this.state || this.sealed) return; // sealed: locked, so never written readable
      try {
        if (this.device === "phone") {
          if (this.unsettled) return; // phones only clear old drafts
        } else if (!this.unsettled) {
          this.storage.removeItem(this.id);
        } else {
          try {
            this.storage.setItem(this.id, JSON.stringify({base: this.base, state: this.state, pending: this.pending}));
          } catch {
            // Out of room: the edits matter more than knowing which saves landed.
            this.storage.setItem(this.id, JSON.stringify({base: this.base, state: this.state}));
          }
        }
        for (const key of this.applied) this.storage.removeItem(key);
        this.applied.length = 0;
      } catch (error) { console.warn("Draft storage is unavailable", error); }
    }

    update(change) {
      if (!this.state || this.stopped) return;
      change(this.state);
      this.onEdit();
      this.schedule();
    }

    schedule(delay = 220) {
      clearTimeout(this.timer);
      if (this.stopped) return;
      this.onStatus("saving");
      this.timer = setTimeout(() => this.save(), delay);
    }

    // A transfer must land as a pair. Never merge its two legs independently after a conflict.
    async commitTogether(change) {
      if (this.busy || this.replacing || this.unsettled || this.stopped)
        throw Error("Wait for saving to finish and try again.");
      const original = clone(this.state), next = clone(original);
      change(next);
      this.busy = true;
      this.onStatus("saving");
      try {
        const result = await this.request("/api/state", {revision:this.revision, save:random(), state:next});
        this.revision = result.revision;
        this.base = next;
        this.state = same(this.state,original) ? clone(next) : merge(original,this.state,next);
        this.onEdit();
        this.channel?.postMessage("saved");
        if (!this.dirty) this.onStatus("saved");
      } catch (error) {
        if (error.status !== 400) this.unsure = true;
        this.onStatus(error.status === 400 ? "rejected" : "offline",error.message);
        throw Error(error.status === 409 ? "Plan changed. Review the latest balances first." :
          "Could not confirm the save. Check balances before trying again.");
      } finally {
        this.busy = false;
        if (this.unsure) void this.refresh();
        else if (this.dirty) this.schedule();
      }
    }


    async save() {
      clearTimeout(this.timer);
      if (this.busy || this.replacing || this.stopped || !this.state) return;
      if (!this.unsettled) { this.keepDraft(); this.onStatus("saved"); return; }
      this.busy = true;
      let retry = null;
      try {
        if (this.unsure) await this.pull();
        if (this.dirty && !this.stopped) {
          const sent = {id: random(), revision: this.revision, state: clone(this.state)};
          this.pending = [...this.pending, sent].slice(-4);
          this.unsure = true;
          this.keepDraft();
          try {
            this.revision = (await this.request("/api/state", {revision: sent.revision, state: sent.state, save: sent.id})).revision;
            this.base = sent.state;
            this.pending = [];
            this.unsure = this.twins = false;
            this.refused = null;
            this.channel?.postMessage("saved");
          } catch (error) {
            if (error.status === 400) {
              // The server refused it, so it did not land.
              this.pending = this.pending.filter(p => p !== sent);
              this.unsure = false;
              this.refused = sent.state;
              throw error;
            }
            if (error.status !== 409) throw error;
            await this.pull();
          }
        }
        retry = 0;
      } catch (error) {
        if (!this.stopped) {
          const rejected = error.status === 400;
          this.onStatus(rejected ? "rejected" : "offline", error.message);
          if (!rejected) retry = 2500;
        }
      } finally {
        this.busy = false;
        this.keepDraft();
      }
      if (retry === null || this.stopped) return;
      if (retry) this.timer = setTimeout(() => this.save(), retry);
      else if (this.dirty) this.schedule(0);
      else this.onStatus("saved");
    }

    async refreshVideos() {
      try {
        const {videos, videoDrafts} = await this.request("/api/revision");
        if (videos) this.videos = videos;
        if (videoDrafts) this.videoDrafts = videoDrafts;
        this.channel?.postMessage("saved");
      } catch (error) { console.warn("Video list", error); } // the regular refresh catches up
    }

    async pull() {
      const latest = await this.request("/api/state");
      if (this.stopped) return;
      const landed = new Set(latest.saves || []);
      const sent = this.pending.filter(p => landed.has(p.id)).pop();
      if (sent) this.base = sent.state;
      // A save can only land on the revision it was sent for.
      this.pending = this.pending.filter(p => !landed.has(p.id) && p.revision === latest.revision);
      this.unsure = false;
      const changed = latest.revision !== this.revision || !!sent;
      if (latest.years) this.years = latest.years;
      root.Core.setCarried(latest.carried || null);
      this.state = merge(this.base, this.state, latest.state, {twins: this.twins});
      this.base = clone(latest.state);
      if (!this.dirty) this.twins = false; // nothing from the old draft is left to doubt
      this.revision = latest.revision;
      if (changed) this.onChange();
    }

    async refresh() {
      if (!this.state || this.busy || this.replacing || this.stopped) return;
      this.busy = true;
      let ok = false;
      try {
        const {revision, videos, videoDrafts, version} = await this.request("/api/revision");
        if (version && this.version && version !== this.version) this.onUpdated();
        if (videos && (!same(videos, this.videos) || (videoDrafts && !same(videoDrafts, this.videoDrafts)))) {
          this.videos = videos;
          if (videoDrafts) this.videoDrafts = videoDrafts;
          this.onChange();
        }
        if (revision !== this.revision || this.unsure) await this.pull();
        ok = true;
      } catch (error) {
        if (!this.stopped) this.onStatus("offline", error.message);
      } finally { this.busy = false; }
      if (this.stopped) return;
      if (!ok) {
        if (this.unsettled) { clearTimeout(this.timer); this.timer = setTimeout(() => this.save(), 2500); }
      } else if (!this.dirty) { this.keepDraft(); this.onStatus("saved"); }
      // Something the server refused waits for the next edit, instead of nagging forever.
      else if (!same(this.state, this.refused)) this.schedule();
    }

    /* Import, restore and undo of either: replaces everything after taking a snapshot on disk. */
    async replace(next, expectedRevision) {
      clearTimeout(this.timer);
      this.replacing = true;
      try {
        while (this.busy) await new Promise(done => setTimeout(done, 40));
        if (!this.state) {
          // Nothing readable to keep: the damaged file itself is set aside by the server.
          await this.request("/api/state", {revision: 0, state: next, replace: true});
          return null;
        }
        await this.pull();
        if (expectedRevision !== undefined && (this.revision !== expectedRevision || this.dirty))
          throw new Error("Your plan changed. Check it and try again.");
        const previous = clone(this.state);
        let revision = this.revision;
        // Save pending edits first so the snapshot contains them.
        if (this.dirty) revision = (await this.request("/api/state", {revision, state: previous})).revision;
        await this.request("/api/state", {revision, state: next, replace: true});
        this.onMoneyReset?.();
        await this.reload();
        return previous;
      } finally {
        this.replacing = false;
        if (this.dirty) this.schedule();
      }
    }

    async reload() {
      const saved = await this.request("/api/state");
      Object.assign(this, {base: saved.state, state: clone(saved.state), revision: saved.revision, pending: [], unsure: false});
      if (saved.years) this.years = saved.years;
      if (saved.videos) this.videos = saved.videos;
      root.Core.setCarried(saved.carried || null);
      this.keepDraft();
      this.channel?.postMessage("saved");
      this.onStatus("saved");
      this.onChange();
    }

    /* Phone access ended: nothing private stays in memory or storage. */
    wipe() {
      this.stopped = true;
      clearTimeout(this.timer);
      this.state = this.base = this.refused = null;
      this.videos = {};
      this.videoDrafts = null;
      this.pending = [];
      root.Core.setCarried(null);
      this.channel?.close();
    }
  }
  root.GoalStore = GoalStore;
})(globalThis);
