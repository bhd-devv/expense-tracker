import { Check, Share, SquarePlus } from "lucide-react";
import type { Language } from "@/lib/i18n";
import { webAppCopy } from "./copy";

export default function SafariSteps({ lang }: { lang: Language }) {
  const copy = webAppCopy[lang];
  const steps = [
    { Icon: Share, label: copy.share, hint: copy.shareHint },
    { Icon: SquarePlus, label: copy.addHome, hint: copy.addHomeHint },
    { Icon: Check, label: copy.confirmAdd, hint: copy.confirmHint },
  ];

  return (
    <ol className="web-app-steps">
      {steps.map(({ Icon, label, hint }) => (
        <li key={label}>
          <span className="web-app-step-icon">
            <Icon size={18} aria-hidden="true" />
          </span>
          <div>
            <strong>{label}</strong>
            <p className="hint">{hint}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
