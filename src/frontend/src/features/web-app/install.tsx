import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Clipboard,
  Copy,
  Plus,
  Smartphone,
} from "lucide-react";
import { z } from "zod";
import EditorDialog from "@/components/editor-dialog";
import { ApiError, request } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { dictionaries, type Language } from "@/lib/i18n";
import { telegram } from "@/lib/telegram";
import { webAppCopy, type WebAppPath } from "./copy";
import SafariSteps from "./safari-steps";

type LoginCode = components["schemas"]["WebAppLoginCodeDto"];

const appPaths: WebAppPath[] = ["/", "/tasks", "/planner"];

const loginCodeSchema: z.ZodType<LoginCode> = z.object({
  code: z.string().regex(/^[\da-f]{32}$/i),
  expiresAt: z.iso.datetime({ offset: true }),
});

export default function InstallWebApp({
  lang,
  initialApp,
  open,
  onOpenChange,
}: {
  lang: Language;
  initialApp: WebAppPath;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = webAppCopy[lang];

  return (
    <>
      <button
        className="icon-button web-app-install-trigger"
        type="button"
        aria-label={copy.install}
        title={copy.install}
        aria-haspopup="dialog"
        onClick={() => onOpenChange(true)}
      >
        <Smartphone size={21} aria-hidden="true" />
        <Plus className="web-app-install-plus" size={13} aria-hidden="true" />
      </button>
      {open && (
        <InstallGuide
          lang={lang}
          initialApp={initialApp}
          onClose={() => onOpenChange(false)}
        />
      )}
    </>
  );
}

function InstallGuide({
  lang,
  initialApp,
  onClose,
}: {
  lang: Language;
  initialApp: WebAppPath;
  onClose: () => void;
}) {
  const copy = webAppCopy[lang];
  const t = dictionaries[lang];
  const appSelectId = useId();
  const [step, setStep] = useState<"install" | "signIn">("install");
  const [appPath, setAppPath] = useState(initialApp);
  const [issued, setIssued] = useState<LoginCode>();
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const addressField = useRef<HTMLInputElement>(null);
  const codeField = useRef<HTMLTextAreaElement>(null);
  const stepContent = useRef<HTMLDivElement>(null);
  const address = new URL(appPath, window.location.origin).href;

  useEffect(() => {
    if (!issued) return;
    const timer = window.setTimeout(
      () => {
        setIssued(undefined);
        setExpired(true);
        setNotice("");
      },
      Math.max(0, Date.parse(issued.expiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [issued]);

  function goTo(next: typeof step) {
    setStep(next);
    setNotice("");
    requestAnimationFrame(() => stepContent.current?.focus());
  }

  async function copyValue(
    value: string,
    message: string,
    fallback: string,
    field: HTMLInputElement | HTMLTextAreaElement | null,
  ) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(message);
    } catch {
      field?.focus();
      field?.select();
      setNotice(fallback);
    }
  }

  async function issueCode() {
    if (busy) return;
    const initData = telegram()?.initData;
    const reopen = copy.reopen(copy.apps[initialApp]);
    if (!initData) {
      setError(reopen);
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    setIssued(undefined);
    setExpired(false);
    try {
      setIssued(
        await request("/auth/web-app/code", loginCodeSchema, "POST", {
          initData,
        }),
      );
    } catch (failure) {
      setError(
        failure instanceof ApiError && [401, 403].includes(failure.status)
          ? reopen
          : failure instanceof ApiError && failure.status === 429
            ? t.rateLimit
            : t.connection,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <EditorDialog
      title={copy.install}
      closeLabel={t.close}
      busy={busy}
      onClose={onClose}
      actions={
        step === "install" ? (
          <button
            className="button primary"
            type="button"
            onClick={() => goTo("signIn")}
          >
            {copy.added}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        ) : (
          <>
            <button
              className="button secondary web-app-install-back"
              type="button"
              disabled={busy}
              onClick={() => goTo("install")}
            >
              <ArrowLeft size={18} aria-hidden="true" />
              {t.previous}
            </button>
            {issued ? (
              <button
                className="button primary"
                type="button"
                onClick={() =>
                  void copyValue(
                    issued.code,
                    copy.codeCopied,
                    copy.selectCode,
                    codeField.current,
                  )
                }
              >
                <Clipboard size={18} aria-hidden="true" />
                {copy.copyCode}
              </button>
            ) : (
              <button
                className="button primary"
                type="button"
                disabled={busy}
                onClick={() => void issueCode()}
              >
                {busy ? t.loading : expired ? copy.newCode : copy.createCode}
              </button>
            )}
          </>
        )
      }
    >
      <ol className="web-app-progress">
        <li aria-current={step === "install" ? "step" : undefined}>
          {copy.addIcon}
        </li>
        <li aria-current={step === "signIn" ? "step" : undefined}>
          {copy.signInStep}
        </li>
      </ol>
      <div
        ref={stepContent}
        className="web-app-guide"
        tabIndex={-1}
        aria-busy={busy}
      >
        {step === "install" ? (
          <>
            <div className="field">
              <label htmlFor={appSelectId}>{copy.chooseApp}</label>
              <select
                id={appSelectId}
                value={appPath}
                onChange={(event) => {
                  const path = appPaths.find(
                    (path) => path === event.currentTarget.value,
                  );
                  if (!path) return;
                  setAppPath(path);
                  setIssued(undefined);
                  setExpired(false);
                  setError("");
                  setNotice("");
                }}
              >
                {appPaths.map((path) => (
                  <option value={path} key={path}>
                    {copy.apps[path]}
                  </option>
                ))}
              </select>
            </div>
            <p>{copy.openSafari}</p>
            <div className="web-app-value-row">
              <input
                ref={addressField}
                aria-label={copy.address}
                value={address}
                readOnly
                onFocus={(event) => event.currentTarget.select()}
              />
              <button
                className="icon-button"
                type="button"
                aria-label={copy.copyAddress}
                title={copy.copyAddress}
                onClick={() =>
                  void copyValue(
                    address,
                    copy.addressCopied,
                    copy.selectAddress,
                    addressField.current,
                  )
                }
              >
                <Copy size={19} aria-hidden="true" />
              </button>
            </div>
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
              <ArrowUpRight size={18} aria-hidden="true" />
            </a>
            <SafariSteps lang={lang} />
          </>
        ) : (
          <>
            <ol className="web-app-login-steps">
              <li>{copy.issueHint}</li>
              <li>{copy.pasteHint}</li>
            </ol>
            {issued && (
              <label>
                {copy.code}
                <textarea
                  ref={codeField}
                  rows={2}
                  className="web-app-code"
                  value={issued.code.replace(/(.{8})(?=.)/g, "$1 ")}
                  readOnly
                  autoComplete="off"
                  onFocus={(event) => event.currentTarget.select()}
                />
              </label>
            )}
            {expired ? (
              <p className="hint" role="status">
                {copy.codeExpired}
              </p>
            ) : (
              <p className="hint">{copy.codeLifetime}</p>
            )}
            {issued && (
              <button
                className="quiet web-app-renew"
                type="button"
                onClick={() => void issueCode()}
              >
                {copy.newCode}
              </button>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
          </>
        )}
        {notice && (
          <p role="status" className="hint">
            {notice}
          </p>
        )}
      </div>
    </EditorDialog>
  );
}
