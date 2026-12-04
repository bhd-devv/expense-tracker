import { useId, useState } from "react";
import {
  Check,
  LogOut,
  Monitor,
  Moon,
  Palette,
  Sparkles,
  Sun,
} from "lucide-react";
import type { Profile } from "@/lib/api";
import type { Copy } from "@/lib/i18n";
import { applyTheme } from "@/lib/theme";

const currencies = ["UAH", "USD", "EUR", "GBP", "PLN", "JPY"];
const themes = [
  { id: "light", Icon: Sun },
  { id: "lavender", Icon: Palette },
  { id: "aurora", Icon: Sparkles },
  { id: "dark", Icon: Moon },
  { id: "auto", Icon: Monitor },
] as const;
const commonTimeZones = [
  "Europe/Kyiv",
  "Europe/London",
  "Europe/Warsaw",
  "America/New_York",
  "UTC",
];

export default function Preferences({
  profile,
  t,
  busy,
  onSave,
  logout,
  showCurrency = true,
  showAi = true,
}: {
  profile: Profile;
  t: Copy;
  busy: boolean;
  onSave: (value: Profile) => Promise<void>;
  logout: () => void;
  showCurrency?: boolean;
  showAi?: boolean;
}) {
  const [value, setValue] = useState(profile);
  const aiNoticeId = useId();
  const [timeZones] = useState(() => [
    ...new Set([
      ...commonTimeZones,
      profile.timeZone,
      ...(Intl.supportedValuesOf?.("timeZone") ?? []).filter(
        (zone) => zone !== "Europe/Kiev",
      ),
    ]),
  ]);
  return (
    <form
      className="panel preferences"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void onSave(value);
      }}
    >
      <fieldset className="settings-group">
        <legend className="sr-only">{t.appearance}</legend>
        <div className="field">
          <span id="language-label">{t.language}</span>
          <div
            className="segmented"
            role="radiogroup"
            aria-labelledby="language-label"
          >
            {[
              ["uk", "Українська"],
              ["en", "English"],
            ].map(([code, label]) => (
              <label key={code}>
                <input
                  type="radio"
                  name="language"
                  value={code}
                  checked={value.language === code}
                  onChange={() => setValue({ ...value, language: code })}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="field theme-field">
          <span id="theme-label">{t.theme}</span>
          <div
            className="segmented theme-options"
            role="radiogroup"
            aria-labelledby="theme-label"
          >
            {themes.map(({ id, Icon }) => (
              <label key={id} title={t[id]}>
                <input
                  type="radio"
                  name="theme"
                  value={id}
                  aria-label={t[id]}
                  checked={value.theme === id}
                  onChange={() => {
                    setValue({ ...value, theme: id });
                    applyTheme(id, true);
                  }}
                />
                <span>
                  <Icon size={19} aria-hidden="true" />
                </span>
              </label>
            ))}
          </div>
        </div>
      </fieldset>
      <fieldset className="settings-group">
        <legend className="sr-only">
          {showCurrency ? t.moneyAndTime : t.timezone}
        </legend>
        <div className={showCurrency ? "form-grid" : undefined}>
          {showCurrency && (
            <label>
              {t.currency}
              <select
                value={value.currency}
                onChange={(event) =>
                  setValue({ ...value, currency: event.target.value })
                }
              >
                {currencies.map((currency) => (
                  <option key={currency}>{currency}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t.timezone}
            <select
              value={value.timeZone}
              onChange={(event) =>
                setValue({ ...value, timeZone: event.target.value })
              }
            >
              {timeZones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </label>
        </div>
        {showCurrency && <p className="hint">{t.currencyHint}</p>}
      </fieldset>
      {showAi && (
        <fieldset className="settings-group">
          <legend className="sr-only">{t.inputMode}</legend>
          <label className="switch-row">
            <span>{t.consent}</span>
            <input
              type="checkbox"
              role="switch"
              aria-describedby={aiNoticeId}
              checked={value.inputMode === "ai" && value.aiConsent}
              onChange={(event) => {
                const enabled = event.target.checked;
                setValue({
                  ...value,
                  inputMode: enabled ? "ai" : "manual",
                  aiConsent: enabled,
                });
              }}
            />
          </label>
          <p id={aiNoticeId} className="hint">
            {t.aiProcessingNotice}
          </p>
        </fieldset>
      )}
      <div className="settings-actions">
        <button
          type="button"
          className="quiet danger"
          disabled={busy}
          onClick={logout}
        >
          <LogOut size={17} aria-hidden="true" />
          {t.logout}
        </button>
        <button className="button primary" disabled={busy}>
          <Check size={17} aria-hidden="true" />
          {t.update}
        </button>
      </div>
    </form>
  );
}
