import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy as CopyIcon, UserPlus } from "lucide-react";
import EditorDialog from "@/components/editor-dialog";
import { z } from "zod";
import { ApiError, nothing, request } from "@/lib/api";
import type { Copy, Language } from "@/lib/i18n";
import { invitationSchema, sharingStatusSchema } from "./api";
import { sharingCopy } from "./copy";

const path = "/expense-sharing";

export default function SharingSettings({
  open,
  lang,
  onClose,
  t,
  onConnectionChanged,
}: {
  open: boolean;
  lang: Language;
  onClose: () => void;
  t: Copy;
  onConnectionChanged: () => void;
}) {
  const copy = sharingCopy[lang];
  const [status, setStatus] = useState<z.infer<typeof sharingStatusSchema>>();
  const [invitation, setInvitation] =
    useState<z.infer<typeof invitationSchema>>();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshNeeded, setRefreshNeeded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const currentRead = useRef(0);
  const mutating = useRef(false);

  const refresh = useCallback(async () => {
    const version = ++currentRead.current;
    try {
      const next = await request(path, sharingStatusSchema);
      if (version !== currentRead.current) return;
      setStatus(next);
      setInvitation((value) =>
        value?.id === next.inviteId ? value : undefined,
      );
      setRefreshNeeded(false);
      setError("");
    } catch (failure) {
      if (version !== currentRead.current) return;
      setRefreshNeeded(true);
      setError(
        failure instanceof ApiError && failure.status === 429
          ? t.rateLimit
          : t.connection,
      );
    }
  }, [t.connection, t.rateLimit]);

  useEffect(() => {
    if (!open) return;
    const update = () => {
      if (!mutating.current && document.visibilityState === "visible")
        void refresh();
    };
    const initial = window.setTimeout(update, 0);
    window.addEventListener("focus", update);
    const timer = window.setInterval(update, 30_000);
    return () => {
      window.removeEventListener("focus", update);
      window.clearTimeout(initial);
      window.clearInterval(timer);
      currentRead.current += 1;
    };
  }, [open, refresh]);

  async function mutate(action: () => Promise<void>) {
    if (mutating.current) return;
    mutating.current = true;
    currentRead.current += 1;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (failure) {
      if (
        failure instanceof ApiError &&
        failure.code === "sharing_invalid_invite"
      ) {
        setError(copy.invalid);
      } else if (failure instanceof ApiError && failure.status === 409) {
        setRefreshNeeded(true);
        setError(copy.conflict);
      } else if (failure instanceof ApiError && failure.status === 429) {
        setError(t.rateLimit);
      } else if (
        failure instanceof ApiError &&
        failure.status > 0 &&
        failure.status < 500
      ) {
        setError(t.invalid);
      } else {
        onConnectionChanged();
        setRefreshNeeded(true);
        setError(copy.unknown);
      }
    } finally {
      mutating.current = false;
      setBusy(false);
    }
  }

  const activeInvite = status?.inviteId;
  const connection = status?.connectionId;
  const shownInvite = invitation?.id === activeInvite ? invitation : undefined;
  const disabled = busy || refreshNeeded;
  const canAccept = !disabled && /^[\da-f]{32}$/i.test(code.trim());

  if (!open) return null;
  return (
    <EditorDialog
      title={copy.title}
      closeLabel={t.close}
      busy={busy}
      onClose={() => {
        setStatus(undefined);
        setRefreshNeeded(false);
        setError("");
        setNotice("");
        setCode("");
        onClose();
      }}
    >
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
      {refreshNeeded ? (
        <button className="button secondary" onClick={() => void refresh()}>
          {t.retry}
        </button>
      ) : !status ? (
        <p role="status" className="hint">
          {t.loading}
        </p>
      ) : connection ? (
        <div className="sharing-section" aria-busy={busy}>
          <div className="sharing-status" role="status">
            <span className="settings-link-icon">
              <Check size={20} aria-hidden="true" />
            </span>
            <strong>{copy.connected}</strong>
          </div>
          <button
            className="button secondary"
            disabled={disabled}
            onClick={() =>
              void mutate(async () => {
                await request(`${path}/sync-categories`, nothing, "POST");
                onConnectionChanged();
                setNotice(copy.synced);
              })
            }
          >
            {copy.syncCategories}
          </button>
          <button
            className="quiet danger sharing-danger"
            disabled={disabled}
            onClick={() => {
              if (!window.confirm(copy.confirmDisconnect)) return;
              void mutate(async () => {
                await request(
                  `${path}/connection/${connection}`,
                  nothing,
                  "DELETE",
                );
                onConnectionChanged();
                await refresh();
              });
            }}
          >
            {copy.disconnect}
          </button>
        </div>
      ) : (
        <div className="sharing-sections" aria-busy={busy}>
          <div className="sharing-section">
            {activeInvite ? (
              <>
                {shownInvite ? (
                  <>
                    <label htmlFor="sharing-invite-code">
                      {copy.inviteCode}
                    </label>
                    <div className="sharing-code-row">
                      <textarea
                        id="sharing-invite-code"
                        className="sharing-code"
                        rows={2}
                        value={shownInvite.code}
                        readOnly
                        onFocus={(event) => event.currentTarget.select()}
                      />
                      <button
                        className="icon-button"
                        aria-label={copy.copy}
                        title={copy.copy}
                        disabled={disabled}
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(
                              shownInvite.code,
                            );
                            setNotice(copy.copied);
                          } catch {
                            setNotice(copy.copyFailed);
                          }
                        }}
                      >
                        <CopyIcon size={18} aria-hidden="true" />
                      </button>
                    </div>
                    <p className="hint">{copy.sendCode}</p>
                  </>
                ) : (
                  <p className="hint">{copy.pending}</p>
                )}
                <button
                  className="quiet danger sharing-danger"
                  disabled={disabled}
                  onClick={() =>
                    void mutate(async () => {
                      await request(
                        `${path}/invite/${activeInvite}`,
                        nothing,
                        "DELETE",
                      );
                      await refresh();
                    })
                  }
                >
                  {copy.cancel}
                </button>
              </>
            ) : (
              <button
                className="button primary"
                disabled={disabled}
                onClick={() =>
                  void mutate(async () => {
                    const created = await request(
                      `${path}/invite`,
                      invitationSchema,
                      "POST",
                    );
                    setInvitation(created);
                    setStatus({
                      connectionId: null,
                      inviteId: created.id,
                      expiresAt: created.expiresAt,
                    });
                  })
                }
              >
                <UserPlus size={18} aria-hidden="true" />
                {copy.create}
              </button>
            )}
          </div>
          <form
            className="sharing-section"
            onSubmit={(event) => {
              event.preventDefault();
              if (!canAccept) return;
              void mutate(async () => {
                const next = await request(
                  `${path}/accept`,
                  sharingStatusSchema,
                  "POST",
                  { code: code.trim() },
                );
                setStatus(next);
                setCode("");
                setInvitation(undefined);
                onConnectionChanged();
              });
            }}
          >
            <label>
              {copy.receivedCode}
              <input
                className="sharing-code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                disabled={disabled}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                required
              />
            </label>
            <button
              className="button secondary"
              disabled={!canAccept}
              type="submit"
            >
              {copy.accept}
            </button>
          </form>
        </div>
      )}
    </EditorDialog>
  );
}
