import { useId, useState } from "react";
import EditorDialog from "@/components/editor-dialog";
import { ApiError, profileSchema, request, type Profile } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { dictionaries, type Language } from "@/lib/i18n";
import { chessCopy } from "./copy";
import { useOnlyMyMoves } from "./preferences";

export default function ChessSettings({
  profile,
  lang,
  onProfileChange,
  onClose,
  onExpired,
}: {
  profile: Profile;
  lang: Language;
  onProfileChange: (profile: Profile) => void;
  onClose: () => void;
  onExpired: () => void;
}) {
  const t = chessCopy[lang];
  const common = dictionaries[lang];
  const inputId = useId();
  const [username, setUsername] = useState(profile.chessUsername ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [unknown, setUnknown] = useState(false);
  const [onlyMine, setOnlyMine] = useOnlyMyMoves();
  const changed = username.trim() !== (profile.chessUsername ?? "");

  async function save() {
    if (busy || !changed || unknown) return;
    setBusy(true);
    setError("");
    const { language, theme, timeZone, currency, aiConsent, version } = profile;
    const input: components["schemas"]["PreferencesRequest"] = {
      language,
      theme,
      timeZone,
      currency,
      aiConsent,
      version,
      chessUsername: username.trim(),
    };
    try {
      onProfileChange(await request("/profile", profileSchema, "PUT", input));
      onClose();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) {
        onExpired();
      } else if (failure instanceof ApiError && failure.status === 409) {
        try {
          onProfileChange(await request("/profile", profileSchema));
          setError(t.usernameChanged);
        } catch {
          setError(common.conflict);
        }
      } else if (
        failure instanceof ApiError &&
        failure.code === "invalid_chess_username"
      ) {
        setError(t.usernameInvalid);
      } else if (failure instanceof ApiError && failure.code === "unknown") {
        setUnknown(true);
        setError(t.usernameUnknown);
      } else {
        setError(common.connection);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <EditorDialog
      title={t.settings}
      closeLabel={common.close}
      busy={busy}
      onClose={onClose}
      onSubmit={() => void save()}
      actions={
        <button
          className="button primary"
          disabled={busy || !changed || unknown}
        >
          {busy ? common.loading : common.save}
        </button>
      }
    >
      <label htmlFor={inputId}>{t.username}</label>
      <input
        id={inputId}
        value={username}
        onChange={(event) => {
          setUsername(event.currentTarget.value);
          if (!unknown) setError("");
        }}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={120}
        disabled={busy}
        aria-describedby={`${inputId}-help${error ? ` ${inputId}-error` : ""}`}
      />
      <p className="chess-privacy" id={`${inputId}-help`}>
        {t.usernameHelp}
      </p>
      {error && (
        <p className="chess-error" id={`${inputId}-error`} role="alert">
          {error}
        </p>
      )}
      <label className="switch-row">
        <span>{t.onlyMyMoves}</span>
        <input
          type="checkbox"
          role="switch"
          checked={onlyMine}
          onChange={(event) => setOnlyMine(event.currentTarget.checked)}
          aria-describedby={`${inputId}-mine`}
        />
      </label>
      <p className="chess-privacy" id={`${inputId}-mine`}>
        {t.onlyMyMovesHelp}
      </p>
    </EditorDialog>
  );
}
