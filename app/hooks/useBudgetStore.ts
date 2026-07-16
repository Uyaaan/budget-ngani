"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";
import { createDemoState, createEmptyState } from "../lib/demo-data";
import {
  completeMagicLink,
  firebaseConfigured,
  hasEmailLink,
  observeAuth,
  observeBudget,
  ownerEmail,
  saveCloudBudget,
  sendMagicLink,
  signInWithPin,
} from "../lib/firebase-client";
import type { BudgetState } from "../lib/types";

const LOCAL_KEY = "budget-ngani-preview-v1";

function readLocalState() {
  if (typeof window === "undefined") return createDemoState();
  const raw = window.localStorage.getItem(LOCAL_KEY);
  if (!raw) return createDemoState();
  try {
    return JSON.parse(raw) as BudgetState;
  } catch {
    return createDemoState();
  }
}

export function useBudgetStore() {
  const [state, setState] = useState<BudgetState>(() => firebaseConfigured ? createDemoState() : readLocalState());
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(firebaseConfigured);
  const [authError, setAuthError] = useState("");
  const [linkSentTo, setLinkSentTo] = useState("");

  useEffect(() => {
    if (!firebaseConfigured) return;
    let stopBudget = () => undefined;
    const stopAuth = observeAuth((nextUser) => {
      stopBudget();
      setUser(nextUser);
      if (!nextUser) {
        setLoading(false);
        return;
      }
      if (ownerEmail && nextUser.email?.toLowerCase() !== ownerEmail) {
        setAuthError("This app is restricted to its owner.");
        setLoading(false);
        return;
      }
      setLoading(true);
      stopBudget = observeBudget(nextUser.uid, (cloudState) => {
        setState(cloudState ?? createEmptyState());
        setLoading(false);
      });
    });
    if (hasEmailLink()) {
      void completeMagicLink().catch((error: unknown) => {
        setAuthError(error instanceof Error ? error.message : "The sign-in link could not be completed.");
        setLoading(false);
      });
    }
    return () => {
      stopBudget();
      stopAuth();
    };
  }, []);

  const commit = useCallback((updater: (current: BudgetState) => BudgetState) => {
    setState((current) => {
      const next = updater(current);
      if (firebaseConfigured && user) void saveCloudBudget(user.uid, next);
      if (!firebaseConfigured) window.localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
      return next;
    });
  }, [user]);

  const requestLink = useCallback(async (email: string) => {
    setAuthError("");
    try {
      await sendMagicLink(email);
      setLinkSentTo(email.trim().toLowerCase());
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Could not send the sign-in link.");
    }
  }, []);

  const finishLink = useCallback(async (email: string) => {
    setAuthError("");
    setLoading(true);
    try {
      await completeMagicLink(email);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Could not complete sign-in.");
      setLoading(false);
    }
  }, []);

  const pinLogin = useCallback(async (pin: string) => {
    setAuthError("");
    setLoading(true);
    try {
      await signInWithPin(pin);
    } catch (error) {
      const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
      setAuthError(code === "auth/invalid-credential"
        ? "That PIN is not correct. Try again or use an email link."
        : code === "auth/too-many-requests"
          ? "Too many attempts. Wait a moment or use an email link."
          : error instanceof Error ? error.message : "Could not sign in with that PIN.");
      setLoading(false);
    }
  }, []);

  const resetPreview = useCallback(() => {
    const next = createDemoState();
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
    setState(next);
  }, []);

  return useMemo(() => ({
    state,
    commit,
    user,
    loading,
    authError,
    linkSentTo,
    requestLink,
    finishLink,
    pinLogin,
    resetPreview,
    isCloud: firebaseConfigured,
  }), [state, commit, user, loading, authError, linkSentTo, requestLink, finishLink, pinLogin, resetPreview]);
}
