import { useState } from "react";
import { ApiError, signInWebApp } from "@/lib/api";
import { dictionaries, type Language } from "@/lib/i18n";
import { webAppCopy } from "./copy";

export default function WebAppSignIn({ lang }: { lang: Language }) {
  const copy = webAppCopy[lang];
  const t = dictionaries[lang];
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkSession, setCheckSession] = useState(false);
  const [error, setError] = useState("");
  const validCode = /^[\da-f]{32}$/i.test(code.trim());

  async function signIn() {
    if (busy || checkSession || !validCode) return;
    setBusy(true);
    setError("");
    try {
      await signInWebApp({ code: code.trim() });
      location.reload();
    } catch (failure) {
      if (
        failure instanceof ApiError &&
        failure.code === "invalid_web_app_code"
      ) {
        setError(copy.invalid);
      } else if (failure instanceof ApiError && failure.status === 429) {
        setError(t.rateLimit);
      } else {
        setCheckSession(true);
        setError(copy.uncertain);
      }
      setBusy(false);
    }
  }

  return (
    <form
      className="web-app-sign-in"
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        void signIn();
      }}
    >
      <p>{copy.signInHint}</p>
      <label>
        {copy.code}
        <input
          className="web-app-code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          disabled={busy || checkSession}
          autoComplete="one-time-code"
          autoCapitalize="off"
          spellCheck={false}
          required
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {checkSession ? (
        <button
          type="button"
          className="button primary"
          onClick={() => location.reload()}
        >
          {copy.checkSession}
        </button>
      ) : (
        <button
          type="submit"
          className="button primary"
          disabled={busy || !validCode}
        >
          {busy ? t.loading : copy.signIn}
        </button>
      )}
    </form>
  );
}
