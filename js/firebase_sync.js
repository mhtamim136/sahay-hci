/**
 * Lazy-loaded Firebase Auth + Firestore sync module for Sahay.
 *
 * Design guarantees:
 * 1. Zero blocking on Guest Mode / initial page paint (SDK loads dynamically only on demand).
 * 2. Zero secret keys — only the public Firebase web config is embedded here.
 * 3. Strictly scoped to `users/{uid}/data/{docId}` matching Firestore Security Rules.
 * 4. Offline / CDN-failure / permission-denied never breaks scanning or localStorage.
 */

import { sanitizeNgramModel, mergeNgramModels, hasAnyTrainingData } from "./personal_model.js";
import { sanitizeCategories } from "./phrases.js";
import { sanitizeSettings } from "./storage.js";

const FIREBASE_VERSION = "11.4.0";
const AUTH_HINT_KEY = "sahay_auth_hint_v1";

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAavaiNWzmbsVzkAFCPb1dLR42n39_GylQ",
  authDomain: "sahay-239b4.firebaseapp.com",
  projectId: "sahay-239b4",
  storageBucket: "sahay-239b4.firebasestorage.app",
  messagingSenderId: "1007616255678",
  appId: "1:1007616255678:web:6073e2ce45ef993b62a0ef",
};

let sdkPromise = null;
let appInstance = null;
let authInstance = null;
let dbInstance = null;
let mods = null;

export function hasAuthSessionHint() {
  try {
    return localStorage.getItem(AUTH_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

function setAuthSessionHint(flag) {
  try {
    if (flag) localStorage.setItem(AUTH_HINT_KEY, "1");
    else localStorage.removeItem(AUTH_HINT_KEY);
  } catch {
    // Ignore storage block
  }
}

export function formatFirebaseErrorBn(err) {
  const code = String(err?.code || err?.message || "");
  if (code.includes("unauthorized-domain")) {
    return "এই ডোমেইনে Google লগইন অনুমোদিত নয় (sahay-bangla.vercel.app-এ চেষ্টা করুন)।";
  }
  if (code.includes("popup-closed-by-user") || code.includes("cancelled-popup-request")) {
    return "লগইন উইন্ডো বন্ধ করা হয়েছে — অতিথি মোডে চলতে থাকবে।";
  }
  if (code.includes("popup-blocked")) {
    return "ব্রাউজার লগইন পপআপ আটকে দিয়েছে — পপআপ অনুমোদন করে আবার চেষ্টা করুন।";
  }
  if (code.includes("permission-denied")) {
    return "Firestore পারমিশন বন্ধ আছে — Console-এ security rules বসানো হলে sync চালু হবে।";
  }
  if (code.includes("network-request-failed") || code.includes("unavailable") || code.includes("offline")) {
    return "ইন্টারনেট নেই বা সংযোগ ব্যর্থ — লোকাল মোডে নিরাপদে চলছে।";
  }
  return "ক্লাউড সংযোগে সাময়িক সমস্যা — লোকাল মোডে নিরাপদে চলছে।";
}

async function ensureFirebase() {
  if (sdkPromise) return sdkPromise;
  sdkPromise = (async () => {
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
    const [appMod, authMod, fsMod] = await Promise.all([
      import(`${base}/firebase-app.js`),
      import(`${base}/firebase-auth.js`),
      import(`${base}/firebase-firestore.js`),
    ]);
    mods = { appMod, authMod, fsMod };
    appInstance = appMod.getApps().length
      ? appMod.getApps()[0]
      : appMod.initializeApp(FIREBASE_CONFIG);
    authInstance = authMod.getAuth(appInstance);
    dbInstance = fsMod.getFirestore(appInstance);
    return { app: appInstance, auth: authInstance, db: dbInstance, mods };
  })().catch((err) => {
    sdkPromise = null;
    throw err;
  });
  return sdkPromise;
}

export async function subscribeAuthIfHinted(onUserChange) {
  if (!hasAuthSessionHint()) return () => {};
  try {
    const { auth, mods: m } = await ensureFirebase();
    return m.authMod.onAuthStateChanged(auth, (user) => {
      setAuthSessionHint(Boolean(user));
      onUserChange(user || null);
    });
  } catch (err) {
    console.warn("Firebase restore skipped (offline/blocked):", err);
    return () => {};
  }
}

export async function signInWithGoogle(onUserChange) {
  const { auth, mods: m } = await ensureFirebase();
  const provider = new m.authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const cred = await m.authMod.signInWithPopup(auth, provider);
  setAuthSessionHint(true);
  if (typeof onUserChange === "function") {
    onUserChange(cred.user);
  }
  return cred.user;
}

export async function signOutAccount() {
  setAuthSessionHint(false);
  if (!sdkPromise) return;
  try {
    const { auth, mods: m } = await ensureFirebase();
    await m.authMod.signOut(auth);
  } catch (err) {
    console.warn("Sign out warning:", err);
  }
}

function userDocRef(db, fsMod, uid, docId) {
  return fsMod.doc(db, "users", uid, "data", docId);
}

/**
 * Pull settings, custom phrases, and personal n-grams for the signed-in user.
 */
export async function pullUserCloudData(uid) {
  const { db, mods: m } = await ensureFirebase();
  const fs = m.fsMod;
  const [setSnap, phrSnap, ngSnap] = await Promise.all([
    fs.getDoc(userDocRef(db, fs, uid, "settings")),
    fs.getDoc(userDocRef(db, fs, uid, "phrases")),
    fs.getDoc(userDocRef(db, fs, uid, "ngrams")),
  ]);
  return {
    settings: setSnap.exists() ? sanitizeSettings(setSnap.data()?.settings || {}) : null,
    phrases: phrSnap.exists() ? sanitizeCategories(phrSnap.data()?.categories || []) : null,
    ngrams: ngSnap.exists() ? sanitizeNgramModel(ngSnap.data() || {}) : null,
  };
}

export async function pushUserSettings(uid, settings) {
  const { db, mods: m } = await ensureFirebase();
  const fs = m.fsMod;
  await fs.setDoc(userDocRef(db, fs, uid, "settings"), {
    settings: sanitizeSettings(settings),
    updatedAt: Date.now(),
  });
}

export async function pushUserPhrases(uid, categories) {
  const { db, mods: m } = await ensureFirebase();
  const fs = m.fsMod;
  await fs.setDoc(userDocRef(db, fs, uid, "phrases"), {
    categories: sanitizeCategories(categories),
    updatedAt: Date.now(),
  });
}

/**
 * Flush unsynced word/bigram deltas safely onto the user's cloud n-gram document.
 * Uses `add` onto latest remote state inside a Firestore transaction to prevent
 * overwriting another device's learning or double-counting.
 */
export async function flushNgramDeltas(uid, delta, fallbackLocalModel = null) {
  const { db, mods: m } = await ensureFirebase();
  const fs = m.fsMod;
  const ref = userDocRef(db, fs, uid, "ngrams");
  const cleanDelta = sanitizeNgramModel(delta);

  return fs.runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const remote = snap.exists() ? sanitizeNgramModel(snap.data() || {}) : null;
    let next;
    if (!remote && fallbackLocalModel && hasAnyTrainingData(fallbackLocalModel)) {
      next = mergeNgramModels(fallbackLocalModel, cleanDelta, "max");
    } else if (hasAnyTrainingData(cleanDelta)) {
      next = mergeNgramModels(remote || {}, cleanDelta, "add");
    } else if (!remote && fallbackLocalModel) {
      next = sanitizeNgramModel(fallbackLocalModel);
    } else {
      next = remote || sanitizeNgramModel({});
    }
    tx.set(ref, {
      words: next.words,
      bigrams: next.bigrams,
      updatedAt: Date.now(),
    });
    return next;
  });
}

export async function pushMergedNgrams(uid, mergedModel) {
  const { db, mods: m } = await ensureFirebase();
  const fs = m.fsMod;
  const clean = sanitizeNgramModel(mergedModel);
  await fs.setDoc(userDocRef(db, fs, uid, "ngrams"), {
    words: clean.words,
    bigrams: clean.bigrams,
    updatedAt: Date.now(),
  });
  return clean;
}
