import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { api } from "../lib/api.js";

/**
 * Who is signed in, according to the server.
 *
 * The answer arrives asynchronously, so `status` starts as "loading" and nobody
 * should show an account menu before it resolves. Cookies are HttpOnly, so this
 * request is the only way to know.
 */
export function useAuth() {
  const [state, setState] = useState({ status: "loading", user: null, configured: true });
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();

    api
      .me({ signal: controller.signal })
      .then((data) => {
        if (!mounted.current) return;
        setState({
          status: "ready",
          user: data?.user || null,
          configured: data?.configured !== false,
        });
      })
      .catch(() => {
        if (!mounted.current) return;
        // A failed check means "signed out" as far as the UI goes; the site must
        // keep working even if the API is down.
        setState({ status: "ready", user: null, configured: true });
      });

    return () => {
      mounted.current = false;
      controller.abort();
    };
  }, []);

  const signIn = useCallback(async (email, password) => {
    const data = await api.login(email, password);
    setState({ status: "ready", user: data.user, configured: true });
    return data.user;
  }, []);

  const signUp = useCallback(async (email, password, name) => {
    const data = await api.register(email, password, name);
    setState({ status: "ready", user: data.user, configured: true });
    return data.user;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setState({ status: "ready", user: null, configured: true });
    }
  }, []);

  /** Re-read the session, e.g. after returning from the Google redirect. */
  const refresh = useCallback(async () => {
    try {
      const data = await api.me();
      setState((current) => ({
        status: "ready",
        user: data?.user || null,
        configured: data?.configured !== false && current.configured,
      }));
      return data?.user || null;
    } catch {
      return null;
    }
  }, []);

  return useMemo(
    () => ({ ...state, signedIn: Boolean(state.user), signIn, signUp, signOut, refresh }),
    [state, signIn, signUp, signOut, refresh],
  );
}
