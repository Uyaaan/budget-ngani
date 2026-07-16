import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  browserLocalPersistence,
  EmailAuthProvider,
  getAuth,
  isSignInWithEmailLink,
  linkWithCredential,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithEmailLink,
  signOut,
  updatePassword,
  type Auth,
  type User,
} from "firebase/auth";
import {
  doc,
  getFirestore,
  onSnapshot,
  setDoc,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import type { BudgetState } from "./types";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const ownerEmail = process.env.NEXT_PUBLIC_OWNER_EMAIL?.trim().toLowerCase() ?? "";
const firebaseEnabled = process.env.NEXT_PUBLIC_FIREBASE_ENABLED !== "false";
export const firebaseConfigured = firebaseEnabled && Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);

let services: { app: FirebaseApp; auth: Auth; db: Firestore } | null = null;
let persistenceReady: Promise<void> = Promise.resolve();

export function getFirebaseServices() {
  if (!firebaseConfigured || typeof window === "undefined") return null;
  if (services) return services;
  const app = getApps().length ? getApp() : initializeApp(config);
  services = { app, auth: getAuth(app), db: getFirestore(app) };
  persistenceReady = setPersistence(services.auth, browserLocalPersistence);
  return services;
}

export function observeAuth(callback: (user: User | null) => void) {
  const current = getFirebaseServices();
  if (!current) return () => undefined;
  return onAuthStateChanged(current.auth, callback);
}

export async function sendMagicLink(email: string) {
  const current = getFirebaseServices();
  if (!current) throw new Error("Firebase is not configured.");
  const normalized = email.trim().toLowerCase();
  if (ownerEmail && normalized !== ownerEmail) throw new Error("This app is restricted to its owner.");
  await sendSignInLinkToEmail(current.auth, normalized, {
    url: `${window.location.origin}/`,
    handleCodeInApp: true,
  });
  window.localStorage.setItem("budget-ngani-email", normalized);
}

export function hasEmailLink() {
  const current = getFirebaseServices();
  return Boolean(current && isSignInWithEmailLink(current.auth, window.location.href));
}

export async function completeMagicLink(email?: string) {
  const current = getFirebaseServices();
  if (!current) throw new Error("Firebase is not configured.");
  await persistenceReady;
  const normalized = (email || window.localStorage.getItem("budget-ngani-email") || "").trim().toLowerCase();
  if (!normalized) throw new Error("Enter the email address that received the sign-in link.");
  if (ownerEmail && normalized !== ownerEmail) throw new Error("This app is restricted to its owner.");
  await signInWithEmailLink(current.auth, normalized, window.location.href);
  window.localStorage.removeItem("budget-ngani-email");
  window.history.replaceState({}, "", window.location.pathname);
}

function validatePin(pin: string) {
  if (!/^\d{6}$/.test(pin)) throw new Error("Enter your 6-digit PIN.");
}

export async function signInWithPin(pin: string) {
  const current = getFirebaseServices();
  if (!current) throw new Error("Firebase is not configured.");
  await persistenceReady;
  if (!ownerEmail) throw new Error("The owner email is not configured.");
  validatePin(pin);
  const credential = await signInWithEmailAndPassword(current.auth, ownerEmail, pin);
  if (credential.user.email?.trim().toLowerCase() !== ownerEmail || !credential.user.emailVerified) {
    await signOut(current.auth);
    throw new Error("This PIN is not linked to the verified owner account.");
  }
}

export async function saveBackupPin(pin: string) {
  const current = getFirebaseServices();
  if (!current) throw new Error("Firebase is not configured.");
  const user = current.auth.currentUser;
  if (!user || user.email?.trim().toLowerCase() !== ownerEmail || !user.emailVerified) {
    throw new Error("Sign in with the verified owner email before setting a PIN.");
  }
  validatePin(pin);
  const credential = EmailAuthProvider.credential(ownerEmail, pin);
  if (user.providerData.some((provider) => provider.providerId === EmailAuthProvider.PROVIDER_ID)) {
    await updatePassword(user, pin);
  } else {
    await linkWithCredential(user, credential);
  }
}

export async function logOut() {
  const current = getFirebaseServices();
  if (current) await signOut(current.auth);
}

const budgetRef = (db: Firestore, uid: string) => doc(db, "users", uid, "budget", "main");

export function observeBudget(uid: string, callback: (state: BudgetState | null) => void): Unsubscribe {
  const current = getFirebaseServices();
  if (!current) return () => undefined;
  return onSnapshot(budgetRef(current.db, uid), (snapshot) => {
    callback(snapshot.exists() ? snapshot.data() as BudgetState : null);
  });
}

export async function saveCloudBudget(uid: string, state: BudgetState) {
  const current = getFirebaseServices();
  if (!current) return;
  await setDoc(budgetRef(current.db, uid), state);
}
