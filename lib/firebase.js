// Firebase web SDK setup. These config values are public identifiers, not
// secrets. Access is controlled by Google sign-in plus Firestore security rules.
import { initializeApp, getApps } from "firebase/app";
import { GoogleAuthProvider, connectAuthEmulator, getAuth, signInWithCredential } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";

// `npm run dev:test` runs against local emulators with a made-up project, so
// testing can never read or change the farm's real data.
const EMULATOR = process.env.NEXT_PUBLIC_EMULATOR === "1" && process.env.NODE_ENV !== "production";

// Main project: orders, inventory, CSA members (shared with the website).
const mainConfig = {
  apiKey: "AIzaSyD1XjZ4g6pbvTiwB-HxHczIBtEpOEg-RtI",
  authDomain: "csa-registration-1ed70.firebaseapp.com",
  projectId: "csa-registration-1ed70",
  storageBucket: "csa-registration-1ed70.appspot.com",
  messagingSenderId: "953766080846",
  appId: "1:953766080846:web:77b75ab16b5a0369122e1f",
};

// Climate project: Raspberry Pi data. When the Pis move to the main project,
// set this to null and the climate tabs will read from the main project instead.
const climateConfig = {
  apiKey: "AIzaSyDlqmw1nlzHyOuzjAij4JjocXiCou1u-Ls",
  authDomain: "hometown-harvest-hub.firebaseapp.com",
  projectId: "hometown-harvest-hub",
  storageBucket: "hometown-harvest-hub.firebasestorage.app",
  messagingSenderId: "469331070172",
  appId: "1:469331070172:web:7cb996c4c670ee7dc17819",
};

const getOrInit = (config, name) =>
  getApps().find((a) => a.name === name) || initializeApp(config, name);

const alreadyStarted = getApps().length > 0;
const mainApp = getOrInit(EMULATOR ? { apiKey: "demo", projectId: "demo-hub" } : mainConfig, "[DEFAULT]");
const climateApp = climateConfig && !EMULATOR ? getOrInit(climateConfig, "climate") : mainApp;

export const auth = getAuth(mainApp);
export const db = getFirestore(mainApp);

export const climateAuth = getAuth(climateApp);
export const climateDb = getFirestore(climateApp);
export const climateIsSeparate = climateApp !== mainApp;

if (EMULATOR && typeof window !== "undefined" && !alreadyStarted) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  const testUser = { sub: "test-owner", email: "paul@hometownharvestllc.com", email_verified: true };
  // Only when signed out, like the real app.
  auth.authStateReady()
    .then(() => auth.currentUser || signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify(testUser))))
    .catch(console.error);
}
