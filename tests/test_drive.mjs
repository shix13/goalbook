// Run with node tests/test_drive.mjs. No credentials, network or personal media.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const code=await readFile(new URL("../site/drive.js",import.meta.url),"utf8");
const {drive}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
const calls=[], pieces=[];
const folder={id:"folder",ownedByMe:true,shared:false,mimeType:"application/vnd.google-apps.folder",appProperties:{slot:"root"}};
let metadata, file, full=false, dropped=false;
globalThis.fetch=async (url,options)=>{
  const u=new URL(url);
  assert.equal(u.origin,"https://www.googleapis.com");
  assert.equal(options.headers.Authorization,"Bearer fake");
  calls.push(u.pathname);
  if (u.pathname.endsWith("/folder")) return Response.json(folder);
  if (u.pathname==="/drive/v3/files") {
    assert.match(u.searchParams.get("q"),/'me' in owners/);
    return Response.json({files:file?[file,folder]:[folder]});
  }
  if (full) return Response.json({error:{errors:[{reason:"storageQuotaExceeded"}]}},{status:403});
  if (u.pathname.startsWith("/upload/")) {
    metadata=JSON.parse(options.body);
    assert.deepEqual(metadata.parents,["folder"]);
    return new Response(null,{headers:{Location:"https://www.googleapis.com/session"}});
  }
  if (u.pathname==="/session") {
    pieces.push(options.headers["Content-Range"]);
    if (!dropped) { dropped=true; throw new TypeError("Interrupted"); }
    if (!options.body) return new Response(null,{status:308,headers:{Range:"bytes=0-8388607"}});
    file={...metadata,id:"video",size:"8388620",ownedByMe:true,shared:false};
    return Response.json(file);
  }
  throw Error("Unexpected request");
};
const api=drive("fake");
await api.list();
const blob=new Blob([new Uint8Array(8388620)],{type:"video/webm"});
await api.put("letter2026","v1",blob);
assert.deepEqual(pieces,["bytes 0-8388607/8388620","bytes */8388620","bytes 8388608-8388619/8388620"]);
assert.equal(file.name,"Message 2026.webm");
const fresh=drive("fake");
await fresh.list();
assert.equal(fresh.files.get("letter2026").id,"video");
const count=calls.length;
await fresh.put("letter2026","v1",blob);
assert.equal(calls.length,count);
full=true;
await assert.rejects(fresh.put("reaction2025","v2",blob),/full/);
await assert.rejects(fresh.put("../file","v2",blob),/Unsupported/);
file.shared=true;
await assert.rejects(fresh.list(),/shared/);
console.log("PASS Drive resume, restore, deduplication, quota and sharing checks");
