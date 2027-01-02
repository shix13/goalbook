import {drive} from "./drive.js";

// Keep the original account-specific database so pre-Drive recordings remain available.
async function database(account) {
  const db = await new Promise((resolve,reject) => {
    const open = indexedDB.open("goalbook-capsule-"+account,1);
    open.onupgradeneeded = () => open.result.createObjectStore("videos");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  function run(mode,action) {
    return new Promise((resolve,reject) => {
      const tx = db.transaction("videos",mode);
      const request = action(tx.objectStore("videos"));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }
  return {
    keys:()=>run("readonly",s=>s.getAllKeys()),
    get:key=>run("readonly",s=>s.get(key)),
    put:(key,value)=>run("readwrite",s=>s.put(value,key)),
    close:()=>db.close()
  };
}

export async function openLibrary(plan, render, toast) {
  const db = await database(plan.uid || "guest");
  const entries = new Map(), urls = new Map(), loading = new Map();
  let client, indexed=false, running=false, queued=false, quota="", message="", failed=false, timer, space="";
  const retry = "Waiting for backup. Check your connection and retry.";
  const safe = e => /^(Drive |Google |Reconnect |Upload |Could not confirm|Choose the same)/.test(e.message) ? e.message : retry;
  async function load() {
    for (const key of await db.keys()) {
      let record = await db.get(key);
      if (record instanceof Blob) {
        record = {blob:record,version:crypto.randomUUID(),pending:true};
        await db.put(key,record);
      }
      entries.set(key,record);
    }
  }
  await load();
  const pending = () => [...entries.values()].filter(item=>item.pending).length;
  function status(text, error=false) {
    message=text;
    failed=error;
    const label=document.getElementById("drive-status");
    if (label) label.textContent=summary();
  }
  function summary() {
    const waiting = pending();
    if (!client) return message || "Saved in this browser only. Clearing site data removes local files.";
    return [message,waiting ? waiting+" waiting" : "",quota].filter(Boolean).join(" · ");
  }
  function controls() {
    if (!plan.cloud) return '<small>Browser only. Download important files before clearing site data. Sign in with Google to enable Drive backup. '+space+'</small>';
    const esc=window.Core.esc;
    return `<div class="drive-panel"><strong>Google Drive</strong>
      <span id="drive-status" role="status">${esc(summary())}</span>
      <div class="capsule-actions">
      ${client ? '<button class="link" data-drive="sync">Check backups</button>' : ""}
      ${!client || failed ? '<button class="button" data-drive="connect">'+(client?"Reconnect":"Enable Drive backup")+'</button>' : ""}
      ${client ? '<button class="link" data-drive="import">Import browser-only media</button><button class="link" data-drive="pause">Pause backup</button>' : ""}
      </div><small>${esc(plan.label.replace(/^Firebase for /,""))} · ${client ?
      "Keep this tab open until backup finishes. Removed and replaced files stay in Drive. JSON exports exclude media." :
      "Connect to back up existing and new media for this account. Only Goalbook files are requested."}</small></div>`;
  }
  function forgetUrl(key) {
    if (urls.has(key)) URL.revokeObjectURL(urls.get(key));
    urls.delete(key);
  }
  function rebuild() {
    shelf.videos={};
    shelf.photos={};
    for (const [key,item] of entries) {
      if (item.hidden) continue;
      if (key.startsWith("photo")) {
        (shelf.photos[key.slice(5,7)]??=[]).push({id:key,caption:item.caption || ""});
      } else shelf.videos[key]=true;
    }
  }
  async function save(key,item) {
    try { await db.put(key,item); }
    catch { throw Error("Browser storage full or unavailable. Download a copy and free some space."); }
    entries.set(key,item);
    if (entries.get(key)?.hidden) forgetUrl(key);
    rebuild();
    if (client) { status("Preparing backup…"); schedule(); }
  }
  function schedule(delay=250) {
    clearTimeout(timer);
    timer=setTimeout(()=>sync(),delay);
  }
  async function sync(scan=false) {
    if (!client) return;
    if (running) { queued=true; return; }
    running=true;
    const session=client;
    status("Checking Google Drive…");
    try {
      if (scan || !indexed) {
        const files=await session.list();
        if (session!==client) return;
        indexed=true;
        for (const [key,file] of files) {
          const local=entries.get(key);
          if (local?.pending) continue;
          loading.delete(key);
          if (local?.version!==file.appProperties.version) forgetUrl(key);
          entries.set(key,{version:file.appProperties.version,remote:file,
            blob:local?.version===file.appProperties.version ? local.blob : undefined,
            hidden:file.appProperties.hidden==="yes",caption:file.description || ""});
        }
        // A missing Drive file must never produce a false success indicator.
        for (const [key,item] of entries) {
          if (item.pending || files.has(key) || item.hidden) continue;
          if (item.blob) item.pending=true;
          else { entries.delete(key); forgetUrl(key); }
        }
        rebuild();
        render();
      }
      for (const [key,item] of [...entries]) {
        if (client!==session) return;
        if (!item.pending || entries.get(key)!==item) continue;
        status("Backing up "+(key.startsWith("photo")?"photo":"video")+"…");
        let remote=session.versions.get(key+"/"+item.version);
        if (!remote && item.blob && !item.hidden)
          remote=await session.put(key,item.version,item.blob,item.caption,
            n=>status("Uploading video · "+n+"%"));
        if (session!==client) return;
        if (remote && (item.hidden || (item.caption || "")!==(remote.description || "")))
          await session.update(remote,item.hidden ? {appProperties:{hidden:"yes"}} : {description:item.caption || ""});
        if (entries.get(key)!==item) { queued=true; continue; }
        if (!remote && !item.hidden) throw Error(retry);
        const saved={...item,remote,pending:false};
        await db.put(key,saved);
        if (entries.get(key)===item) entries.set(key,saved);
      }
      quota=await session.quota().catch(()=>"");
      if (session===client) status(pending() ? "Preparing backup…" :
        [...entries.values()].some(e=>!e.hidden) ? "Backed up to Google Drive" : "Connected · No media yet");
    } catch(e) {
      if (session===client) { indexed=false; status(safe(e),true); }
    } finally {
      running=false;
      render();
      if (queued) { queued=false; sync(true); }
    }
  }
  async function readClip(key) {
    const item=entries.get(key);
    if (item?.blob) return item.blob;
    if (client && item?.remote) {
      try { return await client.read(item.remote); }
      catch(e) { status(safe(e),true); render(); }
    }
    throw Error("Connect Google Drive to open this file.");
  }
  // Download photos only as the user approaches their month.
  const observer = new IntersectionObserver(items=>{
    for (const {target,isIntersecting} of items) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      const url=photoURL(target.dataset.media);
      if (url) target.src=url;
    }
  },{rootMargin:"450px"});
  function watchPhotos() {
    observer.disconnect();
    document.querySelectorAll("#main img[data-media]:not([src])").forEach(img=>observer.observe(img));
  }
  function photoURL(key) {
    if (urls.has(key)) return urls.get(key);
    if (!loading.has(key)) {
      const item=entries.get(key);
      loading.set(key,true);
      readClip(key).then(blob=>{
        if (entries.get(key)===item) urls.set(key,URL.createObjectURL(blob));
        document.querySelectorAll('img[data-media="'+key+'"]').forEach(img=>{
          if (urls.has(key)) img.src=urls.get(key);
        });
        loading.delete(key);
      }).catch(()=>toast("Photo unavailable. Check Drive and reconnect."));
    }
    return "";
  }
  async function importGuest() {
    if (!confirm("Copy browser-only media from this browser profile to "+plan.label.replace(/^Firebase for /,"")+"? Only import your own media. Existing slots are skipped.")) return;
    const guest=await database("guest");
    let count=0;
    try {
      for (const key of await guest.keys()) {
        if (entries.has(key)) continue;
        const item=await guest.get(key), blob=item instanceof Blob ? item : item.blob;
        if (!blob || item.hidden) continue;
        await save(key,{blob,caption:item.caption || "",pending:true,version:crypto.randomUUID()});
        count++;
      }
      toast(count+" files copied. Originals kept in this browser.");
      render();
    } finally { guest.close(); }
  }
  async function connect(token) {
    if (!token) throw Error("Reconnect Google Drive.");
    client=drive(token);
    indexed=false;
    loading.clear();
    try { localStorage.setItem("gb-drive-choice","yes"); } catch {}
    await sync(true);
  }
  document.addEventListener("click",async event=>{
    const action=event.target.closest("[data-drive]")?.dataset.drive;
    if (!action) return;
    try {
      if (action==="connect") await connect(await plan.authorizeDrive());
      if (action==="sync") { loading.clear(); await sync(true); }
      if (action==="import" && client) {
        if (!indexed || running) return toast("Finish checking your Drive backups first.");
        await importGuest();
      }
      if (action==="pause") {
        client=null;
        status("Paused. New media stays in this browser. An upload in progress may finish.");
        render();
        try { localStorage.setItem("gb-drive-choice","no"); } catch {}
      }
    } catch(e) { toast(action==="connect"?"Allow Drive access with the same Google account.":e.message); }
  });
  window.addEventListener("online",()=>sync(true));
  window.addEventListener("beforeunload",e=>{
    if (running || (client && pending())) { e.preventDefault(); e.returnValue=""; }
  });
  const shelf={
    year:2027,summary,controls,photoURL,readClip,watchPhotos,thumbnail:key=>urls.get(key),
    async refreshVideos() { rebuild(); },
    async localClip(key,blob) {
      if (blob && !/^video\/(mp4|quicktime|webm|x-m4v)(;|$)/i.test(blob.type)) throw Error("Choose an MP4, MOV or WebM video.");
      await save(key,blob ? {blob,version:crypto.randomUUID(),pending:true} :
        {...entries.get(key),blob:null,hidden:true,pending:true});
      return {};
    },
    async addPhoto(month,blob) {
      const id="photo"+month+"-"+crypto.randomUUID();
      await save(id,{blob,version:crypto.randomUUID(),pending:true});
    },
    async caption(key,caption) {
      await save(key,{...entries.get(key),caption,pending:true});
    }
  };
  rebuild();
  if (navigator.storage?.estimate) navigator.storage.estimate().then(q=>{
    if (q.quota) space="Estimated unused site quota "+(Math.max(0,q.quota-q.usage)/1e9).toFixed(1)+" GB.";
  }).catch(()=>{});
  if (plan.driveToken) {
    const token=plan.driveToken;
    delete plan.driveToken;
    connect(token);
  }
  return shelf;
}
