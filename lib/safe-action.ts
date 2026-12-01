// Pop-up forms: if the server can't run the action (usually because the app was just updated
// while this screen was open), stop the spinner and say so instead of hanging.
export const STALE_MESSAGE = "Nothing was saved – the app has just been updated. Please refresh the page (or close and reopen the app) and try again.";

export function safeAction<S, P>(fn: (state: S, payload: P) => Promise<S>) {
  return async (state: S, payload: P): Promise<S> => {
    try {
      return await fn(state, payload);
    } catch (e) {
      // redirects thrown by Next must still happen
      if (e && typeof e === "object" && "digest" in e && String((e as { digest?: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
      return { ok: false, error: STALE_MESSAGE } as S;
    }
  };
}
