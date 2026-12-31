const sdk = "https://www.gstatic.com/firebasejs/13.5.1/";


export function next(current, edit) {
  if ((current?.revision ?? 0) !== edit.revision) return;
  const {saves} = current ? JSON.parse(current.payload) : {saves: []};
  const payload = JSON.stringify({state: edit.state, saves: edit.save ? [...saves.slice(-15), edit.save] : saves});
  if (payload.length > 1000000) throw new RangeError("The plan is full. Shorten some entries and try again.");
  return {revision: edit.revision + 1, payload};
}

// The web planner and the desktop connection use the same project, plan and revision checks.
export async function prepare(config) {
  const [app, login, db] = await Promise.all(["app","auth","database"].map(name => import(sdk + "firebase-" + name + ".js")));
  const firebase = app.initializeApp(config);
  const auth = login.initializeAuth(firebase, {persistence:login.inMemoryPersistence, popupRedirectResolver:login.browserPopupRedirectResolver});
  const database = db.getDatabase(firebase);
  const provider = withDrive => {
    const google = new login.GoogleAuthProvider();
    if (withDrive) google.addScope("https://www.googleapis.com/auth/drive.file");
    return google;
  };
  const token = result => login.GoogleAuthProvider.credentialFromResult(result)?.accessToken;
  return async (onChange, onError, withDrive = false) => {
    const result = await login.signInWithPopup(auth, provider(withDrive));
    const {user} = result;
    const ref = db.ref(database, "plans/" + user.uid);
    let current, unsubscribe;
    try {
      await new Promise((resolve, reject) => {
        unsubscribe = db.onValue(ref, snapshot => {
          current = snapshot.val();
          resolve();
          onChange(current);
        }, error => { reject(error); onError(); });
      });
    } catch (error) {
      await login.signOut(auth);
      throw error;
    }
    return {
      driveToken: withDrive ? token(result) : null,
      async authorizeDrive() {
        const google = provider(true);
        google.setCustomParameters({login_hint:user.email});
        const again = await login.reauthenticateWithPopup(user,google);
        if (again.user.uid !== user.uid || !token(again)) throw Error("Choose the same Google account.");
        return token(again);
      },
      cloud: true, uid: user.uid, label: "Firebase for " + user.email,
      read: () => current,
      connection: notify => db.onValue(db.ref(database, ".info/connected"), s => notify(s.val() === true)),
      async write(edit) {
        const result = await db.runTransaction(ref, value => next(value, edit), {applyLocally:false});
        const record = result.snapshot.val();
        if ((record?.revision ?? 0) >= (current?.revision ?? 0)) current = record;
        return result.committed ? record : null;
      },
      async leave() {
        unsubscribe();
        await login.signOut(auth);
        location.reload();
      }
    };
  };
}
