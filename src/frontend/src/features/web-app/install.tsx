import { useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { z } from "zod";
import { ApiError, request } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { dictionaries, type Language } from "@/lib/i18n";
import { telegram } from "@/lib/telegram";
import { webAppCopy } from "./copy";

const loginCodeSchema: z.ZodType<components["schemas"]["WebAppLoginCodeDto"]> =
  z.object({
    code: z.string().regex(/^[\da-f]{32}$/i),
    expiresAt: z.string(),
  });

export default function InstallWebApp({ lang }: { lang: Language }) {
  const copy = webAppCopy[lang];
  const t = dictionaries[lang];
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function copyValue(value: string, success: string, fallback: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(success);
    } catch {
      setNotice(fallback);
    }
  }

  async function issueCode() {
    const initData = telegram()?.initData;
    if (!initData) return;
    setBusy(true);
    setError("");
    setNotice("");
    setCode("");
    try {
      const response = await request(
        "/auth/web-app/code",
        loginCodeSchema,
        "POST",
        { initData },
      );
      setCode(response.code);
    } catch (failure) {
      setError(
        failure instanceof ApiError && [401, 403].includes(failure.status)
          ? copy.reopen
          : failure instanceof ApiError && failure.status === 429
            ? t.rateLimit
            : t.connection,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        className="button secondary"
        type="button"
        onClick={() => {
          setAddress(new URL("/", location.origin).href);
          dialog.current?.showModal();
        }}
      >
        {copy.install}
      </button>
      <dialog
        ref={dialog}
        className="editor-dialog web-app-install"
        aria-labelledby={titleId}
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        onClose={() => {
          setCode("");
          setError("");
          setNotice("");
        }}
      >
        <div className="web-app-install-content">
          <header className="dialog-top">
            <h2 id={titleId}>{copy.install}</h2>
            <button
              type="button"
              className="icon-button"
              aria-label={t.close}
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </header>
          <div className="editor-fields">
            <p>{copy.safari}</p>
            <label>
              {copy.address}
              <input
                value={address}
                readOnly
                onFocus={(event) => event.currentTarget.select()}
              />
            </label>
            <div className="web-app-actions">
              <a
                className="button secondary"
                href={address}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(event) => {
                  const app = telegram();
                  if (!app?.openLink) return;
                  event.preventDefault();
                  app.openLink(address);
                }}
              >
                {copy.openBrowser}
              </a>
              <button
                className="button secondary"
                type="button"
                onClick={() =>
                  void copyValue(
                    address,
                    copy.addressCopied,
                    copy.selectAddress,
                  )
                }
              >
                {copy.copyAddress}
              </button>
            </div>
            <p>{copy.addHome}</p>
            <section className="web-app-pairing" aria-busy={busy}>
              <h3>{copy.login}</h3>
              <p>{copy.issueHint}</p>
              <button
                type="button"
                className="button primary"
                disabled={busy}
                onClick={() => void issueCode()}
              >
                {busy ? t.loading : code ? copy.newCode : copy.createCode}
              </button>
              {code && (
                <>
                  <label>
                    {copy.code}
                    <input
                      value={code}
                      className="web-app-code"
                      readOnly
                      autoComplete="off"
                      onFocus={(event) => event.currentTarget.select()}
                    />
                  </label>
                  <button
                    className="button secondary"
                    type="button"
                    onClick={() =>
                      void copyValue(code, copy.codeCopied, copy.selectCode)
                    }
                  >
                    {copy.copyCode}
                  </button>
                </>
              )}
            </section>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="hint">
                {notice}
              </p>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
