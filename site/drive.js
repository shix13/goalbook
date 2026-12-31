// Only the OAuth credential for this Web session is used. No tokens in storage or file URLs.
const api = "https://www.googleapis.com/drive/v3/";
const upload = "https://www.googleapis.com/upload/drive/v3/files";
const fields = "id,appProperties,description,mimeType,size,shared,createdTime,ownedByMe";
const folderType = "application/vnd.google-apps.folder";
const valid = /^(?:0[1-9]|1[0-2]|(?:letter|reaction)20\d\d|photo(?:0[1-9]|1[0-2])-[a-f0-9-]{32,36})$/;
const mime = /^(image\/jpeg|video\/(mp4|quicktime|webm|x-m4v))$/;
const marker = "goalbook-media-v1";

export function drive(token) {
  let folder;
  const files = new Map(), versions = new Map();
  async function request(url, options = {}) {
    if (new URL(url).origin !== "https://www.googleapis.com") throw Error("Unexpected upload destination.");
    const r = await fetch(url, {...options, headers:{...options.headers, Authorization:"Bearer " + token},
      cache:"no-store", referrerPolicy:"no-referrer", signal:AbortSignal.timeout(180000)});
    if (r.ok || r.status === 308) return r;
    const detail = await r.json().catch(() => ({}));
    const reason = detail.error?.errors?.[0]?.reason;
    if (reason === "storageQuotaExceeded") throw Error("Google Drive is full. Free space and retry.");
    if ([401,403].includes(r.status)) throw Error("Reconnect Google Drive and allow access to Goalbook files.");
    throw Error("Drive request failed (" + r.status + "). Retry when connected.");
  }
  async function json(url, body, method = "POST", extra = {}) {
    return request(url,{method, body:JSON.stringify(body), headers:{"Content-Type":"application/json",...extra}});
  }
  async function list() {
    const params = new URLSearchParams({
      q:"trashed = false and 'me' in owners and appProperties has { key='library' and value='"+marker+"' }",
      spaces:"drive", orderBy:"createdTime desc", pageSize:100,
      fields:"nextPageToken,incompleteSearch,files("+fields+")"
    });
    let page;
    const all = [];
    do {
      page = await (await request(api+"files?"+params)).json();
      if (page.incompleteSearch) throw Error("Drive search incomplete. Try again.");
      all.push(...page.files);
      if (page.nextPageToken) params.set("pageToken",page.nextPageToken);
    } while (page.nextPageToken);
    files.clear();
    versions.clear();
    folder = null;
    for (const f of all) {
      if (!f.ownedByMe || !/^[\w-]+$/.test(f.id)) continue;
      if (f.shared && f.mimeType !== folderType) throw Error("Drive contains shared Goalbook files. Make them private and retry.");
      if (f.shared) continue;
      const {slot,version} = f.appProperties || {};
      if (f.mimeType === folderType && slot === "root") folder ??= f.id;
      if (!valid.test(slot) || !version || !mime.test(f.mimeType) ||
          slot.startsWith("photo") !== (f.mimeType === "image/jpeg")) continue;
      if (!files.has(slot)) files.set(slot,f);
      versions.set(slot+"/"+version,f);
    }
    return files;
  }
  async function quota() {
    const {storageQuota:q} = await (await request(api+"about?fields=storageQuota(limit,usage)")).json();
    return q?.limit ? (Math.max(0,q.limit-q.usage)/1e9).toFixed(1)+" GB free in Google storage" : "";
  }
  async function read(f) {
    const blob = await (await request(api+"files/"+encodeURIComponent(f.id)+"?alt=media")).blob();
    if (blob.size !== Number(f.size)) throw Error("Incomplete download.");
    return blob.slice(0,blob.size,f.mimeType);
  }
  async function put(slot, version, blob, caption="", progress=()=>{}) {
    const type = blob.type.split(";")[0];
    if (!valid.test(slot) || !mime.test(type) || !blob.size || blob.size > 4e9 ||
        slot.startsWith("photo") !== (type === "image/jpeg")) throw Error("Unsupported media.");
    const previous = versions.get(slot+"/"+version);
    if (previous && Number(previous.size) === blob.size) return previous;
    if (folder) {
      const info=await (await request(api+"files/"+encodeURIComponent(folder)+"?fields=ownedByMe,shared,trashed")).json();
      if (!info.ownedByMe || info.shared || info.trashed) folder=null;
    }
    if (!folder) {
      const folderFile = await (await json(api+"files?ignoreDefaultVisibility=true&fields=id",{
        name:"Goalbook",mimeType:folderType,appProperties:{library:marker,slot:"root"}
      })).json();
      folder = folderFile.id;
    }
    const extension = {"image/jpeg":"jpg","video/quicktime":"mov","video/webm":"webm"}[type] || "mp4";
    const label = slot.startsWith("letter") ? "Message "+slot.slice(6) :
      slot.startsWith("reaction") ? "Reaction to "+slot.slice(8) :
      slot.startsWith("photo") ? "2027-"+slot.slice(5,7)+" photo "+slot.slice(8,16) : "2027-"+slot+" journal";
    const metadata = {name:label+"."+extension, parents:[folder],mimeType:type,description:caption,
      appProperties:{library:marker,slot,version}};
    const start = await json(upload+"?uploadType=resumable&ignoreDefaultVisibility=true&fields="+encodeURIComponent(fields),metadata,"POST",
      {"X-Upload-Content-Type":type,"X-Upload-Content-Length":String(blob.size)});
    const url = start.headers.get("Location");
    if (!url) throw Error("Drive did not return an upload session.");
    let offset=0, failures=0, probe=false;
    while (offset < blob.size) {
      const end = Math.min(offset+8*1024*1024,blob.size);
      const range = probe ? "*/"+blob.size : offset+"-"+(end-1)+"/"+blob.size;
      let r;
      try {
        r = await request(url,{method:"PUT",headers:{"Content-Range":"bytes "+range,"Content-Type":type},
          body:probe ? null : blob.slice(offset,end)});
      } catch (e) {
        if (++failures > 3 || navigator.onLine === false || /Reconnect|full/.test(e.message)) throw e;
        await new Promise(resolve=>setTimeout(resolve,500*2**failures));
        probe=true;
        continue;
      }
      if (r.status !== 308) {
        const f = await r.json();
        if (!f.id || Number(f.size)!==blob.size || f.appProperties?.version!==version ||
            f.appProperties?.slot!==slot || f.shared) throw Error("Could not confirm private backup.");
        files.set(slot,f);
        versions.set(slot+"/"+version,f);
        return f;
      }
      const last = /^bytes=0-(\d+)$/.exec(r.headers.get("Range") || "");
      const next = last ? Number(last[1])+1 : 0;
      if (next>offset) failures=0;
      else if (++failures > 3) throw Error("Upload stalled. Retry backup.");
      offset=next;
      probe=false;
      progress(Math.floor(offset*100/blob.size));
    }
    throw Error("Upload incomplete. Retry backup.");
  }
  async function update(f, changes) {
    const result = await json(api+"files/"+encodeURIComponent(f.id)+"?fields="+encodeURIComponent(fields),changes,"PATCH");
    Object.assign(f,await result.json());
  }
  return {list, quota, read, put, update, files, versions};
}
