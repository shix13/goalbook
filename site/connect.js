import {drive} from "./drive.js";
import config from "./config.js";
import {prepare} from "./firebase.js";

// Never send an auth credential, and never accept a caller-supplied database path.
const desktop = "http://127.0.0.1:18727";
const button = document.querySelector("button"), status = document.querySelector("p");
if (window.parent !== window && parent === top && config) {
  parent.postMessage("goalbook-connect", desktop);
  addEventListener("message", async event => {
    if (event.origin !== desktop || event.source !== parent || !event.ports[0]) return;
    const port = event.ports[0];
    const send = message => port.postMessage(message);
    let selected = false;
    port.onmessage = ({data}) => { selected = data.driveChoice === true; };
    try {
      const signIn = await prepare(config);
      status.textContent = "";
      button.disabled = false;
      button.onclick = async () => {
        button.disabled = true;
        status.textContent = "Waiting for Google…";
        try {
          const withMedia = selected;
          const plan = await signIn(record => send({record}), () => send({error:"Cloud access ended. Connect again."}), withMedia);
          const library = plan.driveToken && drive(plan.driveToken);
          send({uid: plan.uid, label: plan.label, record: plan.read(), media:!!library});
          plan.connection(connected => send({connected}));
          port.onmessage = async ({data}) => {
            if ("driveChoice" in data) return;
            if (library && data.media) {
              try {
                if (data.media === "list") {
                  await library.list();
                  send({backups:[...library.versions.keys()]});
                } else if (data.media === "upload") {
                  await library.put(data.slot,data.version,data.blob,data.caption,
                    progress=>send({progress}));
                  send({backedUp:data.slot+"/"+data.version});
                }
              } catch {
                send({mediaError:"Drive backup paused. Check free space and reconnect."});
              }
              return;
            }
            try {
              const saved = await plan.write(data);
              send({reply: data.save, saved, record: plan.read()});
            } catch (error) {
              send({error: error instanceof RangeError ? error.message : "Cloud write failed. Connect again."});
            }
          };
        } catch {
          status.textContent = "Allow pop-ups and try signing in again.";
          button.disabled = false;
        }
      };
    } catch { status.textContent = "Firebase unavailable. Check your connection."; }
  }, {once:true});
} else status.textContent = "Open Firebase sync in Goalbook desktop.";
