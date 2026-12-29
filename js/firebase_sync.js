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
import { sanitizeSettings, GEMINI_CONSENT_VERSION } from "./storage.js";
import { normalizePairingCode, isValidPairingCodeFormat } from "./call_client.js";

const FIREBASE_VERSION = "11.4.0";
const AUTH_HINT_KEY = "sahay_auth_hint_v1";
const AUTH_PROFILE_KEY = "sahay_auth_profile_v1";
const REDIRECT_PENDING_KEY = "sahay_redirect_pending_v1";
export const PROD_APP_DOMAIN = "sahay-bangla.vercel.app";
/**
 * Flip to `true` ONLY AFTER adding `https://sahay-bangla.vercel.app/__/auth/handler`
 * under Google Cloud Console -> APIs & Services -> Credentials -> Web OAuth Client ->
 * Authorized redirect URIs (otherwise Google returns redirect_uri_mismatch on popup too).
 * `vercel.json` already proxies /__/auth/* and /__/firebase/* transparently.
 */
export const USE_SAME_ORIGIN_AUTH_DOMAIN = true;

export function getEffectiveAuthDomain(
  hostname = typeof window !== "undefined" ? window.location?.hostname || "" : "",
  useSameOrigin = USE_SAME_ORIGIN_AUTH_DOMAIN
) {
  if (useSameOrigin && hostname === PROD_APP_DOMAIN) {
    return PROD_APP_DOMAIN;
  }
  return "sahay-239b4.firebaseapp.com";
}

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAavaiNWzmbsVzkAFCPb1dLR42n39_GylQ",
  authDomain: getEffectiveAuthDomain(),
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
let authUnsub = null;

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

/**
 * Non-sensitive display cache so refreshing while signed in never flashes
 * "Google দিয়ে লগইন" or triggers a redundant login redirect before SDK restores.
 */
export function loadCachedAuthProfile() {
  try {
    const raw = localStorage.getItem(AUTH_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.uid !== "string" || !parsed.uid) return null;
    return {
      uid: parsed.uid,
      displayName: typeof parsed.displayName === "string" ? parsed.displayName.slice(0, 80) : "",
      email: typeof parsed.email === "string" ? parsed.email.slice(0, 120) : "",
    };
  } catch {
    return null;
  }
}

export function saveCachedAuthProfile(user) {
  try {
    if (!user?.uid) {
      localStorage.removeItem(AUTH_PROFILE_KEY);
      return;
    }
    localStorage.setItem(
      AUTH_PROFILE_KEY,
      JSON.stringify({
        uid: String(user.uid),
        displayName: String(user.displayName || "").slice(0, 80),
        email: String(user.email || "").slice(0, 120),
      })
    );
  } catch {
    // Ignore storage block
  }
}

export function clearCachedAuthProfile() {
  try {
    localStorage.removeItem(AUTH_PROFILE_KEY);
  } catch {
    // Ignore storage block
  }
}

export function isRedirectPending() {
  try {
    return sessionStorage.getItem(REDIRECT_PENDING_KEY) === "1";
  } catch {
    return false;
  }
}

function setRedirectPending(flag) {
  try {
    if (flag) sessionStorage.setItem(REDIRECT_PENDING_KEY, "1");
    else sessionStorage.removeItem(REDIRECT_PENDING_KEY);
  } catch {
    // Ignore storage block
  }
}

export function formatFirebaseErrorBn(err) {
  const code = String(err?.code || err?.message || "");
  if (code.includes("unauthorized-domain")) {
    return "এই ঠিকানায় Google লগইন অনুমোদিত নয় — sahay-bangla.vercel.app-এ ব্যবহার করুন।";
  }
  if (code.includes("popup-closed-by-user") || code.includes("cancelled-popup-request")) {
    return "লগইন বাতিল করা হয়েছে — অতিথি মোডে সবকিছু আগের মতোই চলছে।";
  }
  if (code.includes("popup-blocked")) {
    return "ব্রাউজার পপআপ আটকে দিয়েছে — redirect মাধ্যমে লগইন শুরু করা হচ্ছে।";
  }
  if (code.includes("permission-denied")) {
    return "Firestore rules এখনো বন্ধ আছে — Console-এ publish করলে sync চালু হবে।";
  }
  if (code.includes("network-request-failed") || code.includes("unavailable") || code.includes("offline")) {
    return "ইন্টারনেট সংযোগ পাওয়া যায়নি — অতিথি/লোকাল মোডে নিরাপদে চলছে।";
  }
  return "লগইন বা ক্লাউড সংযোগে সাময়িক সমস্যা — লোকাল মোডে নিরাপদে চলছে।";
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
    const runtimeConfig = {
      ...FIREBASE_CONFIG,
      authDomain: getEffectiveAuthDomain(),
    };
    appInstance = appMod.getApps().length
      ? appMod.getApps()[0]
      : appMod.initializeApp(runtimeConfig);
    authInstance = authMod.getAuth(appInstance);
    try {
      await authMod.setPersistence(authInstance, authMod.browserLocalPersistence);
    } catch {
      // Fall back to SDK default persistence if blocked
    }
    dbInstance = fsMod.getFirestore(appInstance);
    return { app: appInstance, auth: authInstance, db: dbInstance, mods };
  })().catch((err) => {
    sdkPromise = null;
    throw err;
  });
  return sdkPromise;
}

export function preloadFirebase() {
  if (sdkPromise) return sdkPromise;
  return ensureFirebase().catch((err) => {
    console.warn("Firebase preload skipped:", err);
    return null;
  });
}

/**
 * Consume pending redirect login result safely.
 * Fixes race conditions: keeps REDIRECT_PENDING_KEY until getRedirectResult() completes,
 * awaits authStateReady(), and distinguishes "not pending" vs "pending returned null (storage blocked)".
 */
export async function checkRedirectLoginResult() {
  const wasPending = isRedirectPending();
  if (!wasPending) return { pending: false, user: null, emptyAfterRedirect: false };
  try {
    const { auth, mods: m } = await ensureFirebase();
    const res = await m.authMod.getRedirectResult(auth);
    if (typeof auth.authStateReady === "function") {
      await auth.authStateReady().catch(() => {});
    }
    const user = res?.user || auth.currentUser || null;
    setAuthSessionHint(Boolean(user));
    saveCachedAuthProfile(user);
    return {
      pending: true,
      user,
      emptyAfterRedirect: !user,
    };
  } catch (err) {
    console.warn("Redirect login result warning:", err);
    setAuthSessionHint(false);
    clearCachedAuthProfile();
    throw err;
  } finally {
    setRedirectPending(false);
  }
}

export async function resolveCurrentAuthUser() {
  const { auth } = await ensureFirebase();
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady().catch(() => {});
  }
  const user = auth.currentUser || null;
  setAuthSessionHint(Boolean(user));
  saveCachedAuthProfile(user);
  return user;
}

export async function subscribeAuthIfHinted(onUserChange, { force = false } = {}) {
  if (!force && !hasAuthSessionHint() && !isRedirectPending() && !loadCachedAuthProfile()) return () => {};
  try {
    const { auth, mods: m } = await ensureFirebase();
    if (typeof authUnsub === "function") authUnsub();
    authUnsub = m.authMod.onAuthStateChanged(auth, (user) => {
      setAuthSessionHint(Boolean(user));
      saveCachedAuthProfile(user);
      onUserChange(user || null);
    });
    return authUnsub;
  } catch (err) {
    console.warn("Firebase restore skipped (offline/blocked):", err);
    return () => {};
  }
}

/**
 * Initiates Google sign-in synchronously when SDK is already preloaded.
 * NEVER opens Google OAuth if Firebase already has an active `auth.currentUser`!
 */
export async function signInWithGoogle(onUserChange) {
  const ready = authInstance && mods;
  let auth = authInstance;
  let m = mods;
  if (!ready) {
    const loaded = await ensureFirebase();
    auth = loaded.auth;
    m = loaded.mods;
  }
  // Guard: if already signed in (e.g. restored before click handler saw state), return user cleanly
  if (auth.currentUser) {
    setAuthSessionHint(true);
    saveCachedAuthProfile(auth.currentUser);
    if (typeof onUserChange === "function") onUserChange(auth.currentUser);
    return { user: auth.currentUser, redirected: false, alreadySignedIn: true };
  }
  const provider = new m.authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    const cred = await m.authMod.signInWithPopup(auth, provider);
    setAuthSessionHint(true);
    saveCachedAuthProfile(cred.user);
    setRedirectPending(false);
    if (typeof onUserChange === "function") {
      onUserChange(cred.user);
    }
    return { user: cred.user, redirected: false };
  } catch (err) {
    const code = String(err?.code || "");
    if (code.includes("popup-blocked")) {
      // Set both hints BEFORE leaving the page so auth listener always re-attaches on return
      setRedirectPending(true);
      setAuthSessionHint(true);
      await m.authMod.signInWithRedirect(auth, provider);
      return { user: null, redirected: true };
    }
    throw err;
  }
}

export async function signOutAccount() {
  setAuthSessionHint(false);
  clearCachedAuthProfile();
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
 * Pull settings, custom phrases, personal n-grams, and Telegram pairing code for the signed-in user.
 */
export async function pullUserCloudData(uid) {
  const { db, mods: m } = await ensureFirebase();
  const fs = m.fsMod;
  const [setSnap, phrSnap, ngSnap, tgSnap] = await Promise.all([
    fs.getDoc(userDocRef(db, fs, uid, "settings")),
    fs.getDoc(userDocRef(db, fs, uid, "phrases")),
    fs.getDoc(userDocRef(db, fs, uid, "ngrams")),
    fs.getDoc(userDocRef(db, fs, uid, "telegram")),
  ]);
  const rawRemoteSettings = setSnap.exists() ? (setSnap.data()?.settings || {}) : null;
  const settingsMigrated = Boolean(
    rawRemoteSettings && Number(rawRemoteSettings.geminiConsentV) !== GEMINI_CONSENT_VERSION
  );
  const rawTg = tgSnap.exists() ? normalizePairingCode(tgSnap.data()?.code || "") : "";
  return {
    settings: rawRemoteSettings ? sanitizeSettings(rawRemoteSettings) : null,
    settingsMigrated,
    phrases: phrSnap.exists() ? sanitizeCategories(phrSnap.data()?.categories || []) : null,
    ngrams: ngSnap.exists() ? sanitizeNgramModel(ngSnap.data() || {}) : null,
    telegramCode: isValidPairingCodeFormat(rawTg) ? rawTg : "",
  };
}

export async function pushUserTelegramCode(uid, rawCode) {
  const clean = normalizePairingCode(rawCode);
  if (!uid || !isValidPairingCodeFormat(clean)) return { saved: false };
  const { db, mods: m } = await ensureFirebase();
  const fs = m.fsMod;
  await fs.setDoc(userDocRef(db, fs, uid, "telegram"), {
    code: clean,
    updatedAt: Date.now(),
  });
  return { saved: true, code: clean };
}

export async function clearUserTelegramCode(uid) {
  if (!uid) return { deleted: false };
  const { db, mods: m } = await ensureFirebase();
  const fs = m.fsMod;
  await fs.deleteDoc(userDocRef(db, fs, uid, "telegram"));
  return { deleted: true };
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

/**
 * Deletes ONLY the signed-in user's own cloud documents under users/{uid}/data/*.
 * Never touches any other user's data.
 */
export async function clearUserCloudData(uid) {
  if (!uid) return { deleted: false };
  const { db, mods: m } = await ensureFirebase();
  const fs = m.fsMod;
  await Promise.all([
    fs.deleteDoc(userDocRef(db, fs, uid, "settings")),
    fs.deleteDoc(userDocRef(db, fs, uid, "phrases")),
    fs.deleteDoc(userDocRef(db, fs, uid, "ngrams")),
  ]);
  return { deleted: true };
}
