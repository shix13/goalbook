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
    try {
      const signIn = await prepare(config);
      status.textContent = "";
      button.disabled = false;
      button.onclick = async () => {
        button.disabled = true;
        status.textContent = "Waiting for Google…";
        try {
          const plan = await signIn(record => send({record}), () => send({error:"Cloud access ended. Connect again."}));
          send({uid: plan.uid, label: plan.label, record: plan.read()});
          plan.connection(connected => send({connected}));
          port.onmessage = async ({data}) => {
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
