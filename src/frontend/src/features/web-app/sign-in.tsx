import { useId, useState } from "react";
import { ApiError, profileSchema, request, signInWebApp } from "@/lib/api";
import { dictionaries, type Language } from "@/lib/i18n";
import { webAppCopy, type WebAppPath } from "./copy";
import SafariSteps from "./safari-steps";

export default function WebAppSignIn({
  lang,
  appPath,
}: {
  lang: Language;
  appPath: WebAppPath;
}) {
  const copy = webAppCopy[lang];
  const t = dictionaries[lang];
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkSession, setCheckSession] = useState(false);
  const [error, setError] = useState("");
  const hintId = useId();
  const validCode = /^[\da-f]{32}$/i.test(code);
  const showFormat = !!code && !validCode && !error;
  const [showInstallHelp] = useState(
    () =>
      typeof window !== "undefined" &&
      /iPhone|iPod/.test(navigator.userAgent) &&
      !matchMedia("(display-mode: standalone)").matches &&
      !("standalone" in navigator && navigator.standalone === true),
  );

  async function verifySession() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await request("/auth/me", profileSchema);
      location.reload();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) {
        setCheckSession(false);
        setCode("");
        setError(copy.sessionMissing);
      } else setError(t.connection);
      setBusy(false);
    }
  }

  async function signIn() {
    if (busy || checkSession || !validCode) return;
    setBusy(true);
    setError("");
    try {
      await signInWebApp({ code });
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
    <>
      {showInstallHelp && (
        <details className="web-app-browser-help" open>
          <summary>{copy.install}</summary>
          <SafariSteps lang={lang} />
          <p className="hint">{copy.openFromHome}</p>
        </details>
      )}
      <form
        className="web-app-sign-in"
        aria-busy={busy}
        onSubmit={(event) => {
          event.preventDefault();
          void signIn();
        }}
      >
        <p>{copy.signInHint(copy.apps[appPath])}</p>
        <label>
          {copy.code}
          <input
            className="web-app-code"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\s/g, ""))}
            disabled={busy || checkSession}
            autoComplete="one-time-code"
            autoCapitalize="off"
            spellCheck={false}
            aria-describedby={showFormat ? hintId : undefined}
            required
          />
        </label>
        {showFormat && (
          <p id={hintId} className="hint">
            {copy.codeFormat}
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {checkSession ? (
          <button
            type="button"
            className="button primary"
            disabled={busy}
            onClick={() => void verifySession()}
          >
            {busy ? t.loading : copy.checkSession}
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
    </>
  );
}
