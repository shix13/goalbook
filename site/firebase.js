const sdk = "https://www.gstatic.com/firebasejs/13.5.1/";


export function next(current, edit) {
  if ((current?.revision ?? 0) !== edit.revision) return;
  const {saves} = current ? JSON.parse(current.payload) : {saves: []};
  const payload = JSON.stringify({state: edit.state, saves: edit.save ? [...saves.slice(-15), edit.save] : saves});
  if (payload.length > 1000000) throw new RangeError("The plan is full. Shorten some entries and try again.");
  return {revision: edit.revision + 1, payload};
}

// The web planner and the desktop connection use the same project, plan and revision checks.
export async function prepare(config, remember = false) {
  const [app, login, db] = await Promise.all(["app","auth","database"].map(name => import(sdk + "firebase-" + name + ".js")));
  const firebase = app.initializeApp(config);
  const persistence = remember
    ? [login.indexedDBLocalPersistence, login.browserLocalPersistence, login.inMemoryPersistence]
    : login.inMemoryPersistence;
  const auth = login.initializeAuth(firebase, {persistence, popupRedirectResolver:login.browserPopupRedirectResolver});
  await auth.authStateReady();
  const database = db.getDatabase(firebase);
  const provider = withDrive => {
    const google = new login.GoogleAuthProvider();
    if (withDrive) google.addScope("https://www.googleapis.com/auth/drive.file");
    return google;
  };
  const token = result => login.GoogleAuthProvider.credentialFromResult(result)?.accessToken;
  return async (onChange, onError, withDrive = false, resume = false) => {
    if (resume && !auth.currentUser) return null;
    const result = resume ? null : await login.signInWithPopup(auth, provider(withDrive));
    const user = result ? result.user : auth.currentUser;
    const ref = db.ref(database, "plans/" + user.uid);
    let current, unsubscribe, timer;
    try {
      await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(Error("Cloud connection timed out")), 15000);
        unsubscribe = db.onValue(ref, snapshot => {
          current = snapshot.val();
          resolve();
          onChange(current);
        }, error => { reject(error); onError(); });
      });
    } catch (error) {
      unsubscribe?.();
      throw error;
    } finally { clearTimeout(timer); }
    if (remember) login.onAuthStateChanged(auth, active => {
      if (active?.uid !== user.uid) {
        unsubscribe();
        document.documentElement.classList.add("pin-locked");
        const gate = document.getElementById("gate");
        gate.textContent = "Your session ended. Reload Goalbook to continue.";
        gate.hidden = false;
        location.reload();
      }
    });
    return {
      driveToken: result && withDrive ? token(result) : null,
      async authorizeDrive() {
        const google = provider(true);
        google.setCustomParameters({login_hint:user.email});
        const again = await login.reauthenticateWithPopup(user,google);
        if (again.user.uid !== user.uid || !token(again)) throw Error("Choose the same Google account.");
        return token(again);
      },
      cloud: true, uid: user.uid, label: user.email || "your Google account",
      email: user.email || "Google account", displayName:user.displayName,
      photo: /^https:\/\/lh[0-9]+\.googleusercontent\.com\//.test(user.photoURL) ? user.photoURL : null,
      read: () => current,
      connection: notify => db.onValue(db.ref(database, ".info/connected"), s => notify(s.val() === true)),
      async write(edit) {
        const result = await db.runTransaction(ref, value => next(value, edit), {applyLocally:false});
        const record = result.snapshot.val();
        if ((record?.revision ?? 0) >= (current?.revision ?? 0)) current = record;
        return result.committed ? record : null;
      },
      async leave() {
        await login.signOut(auth);
        unsubscribe();
        if (!remember) location.reload();
      }
    };
  };
}
