import { Keyboard, Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import EditorDialog from "@/components/editor-dialog";
import { dictionaries, type Language } from "@/lib/i18n";
import { plannerApi, type PlannerDraft } from "./api";
import { plannerCopy, plannerError } from "./copy";

type Recording = { media: MediaRecorder; timeout: number };

export default function VoiceDraft({
  lang,
  onDraft,
  onClose,
  manual,
}: {
  lang: Language;
  onDraft: (value: PlannerDraft) => void;
  onClose: () => void;
  manual: () => void;
}) {
  const t = plannerCopy[lang];
  const common = dictionaries[lang];
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<
    "idle" | "permission" | "recording" | "drafting"
  >("idle");
  const [fault, setFault] = useState("");
  const recording = useRef<Recording | null>(null);
  const mounted = useRef(false);
  const inFlight = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const active = recording.current;
      if (!active) return;
      clearTimeout(active.timeout);
      active.media.stream.getTracks().forEach((track) => track.stop());
      if (active.media.state !== "inactive") active.media.stop();
      recording.current = null;
    };
  }, []);

  async function draft(audio?: Blob) {
    if (!mounted.current || inFlight.current) return;
    inFlight.current = true;
    setPhase("drafting");
    setFault("");
    try {
      const result = await (audio
        ? plannerApi.voice(audio)
        : plannerApi.draft(text));
      if (mounted.current) onDraft(result);
    } catch (error) {
      if (mounted.current) setFault(plannerError(error, lang, true));
    } finally {
      inFlight.current = false;
      if (mounted.current) setPhase("idle");
    }
  }

  async function record() {
    if (phase === "recording") {
      const media = recording.current?.media;
      if (media?.state === "recording") media.stop();
      return;
    }
    if (phase !== "idle" || inFlight.current) return;
    inFlight.current = true;
    setPhase("permission");
    setFault("");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const media = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      let failed = false;
      media.ondataavailable = ({ data }) => {
        if (data.size) chunks.push(data);
      };
      media.onerror = () => {
        failed = true;
      };
      media.onstop = () => {
        if (recording.current?.media === media) {
          clearTimeout(recording.current.timeout);
          recording.current = null;
        }
        media.stream.getTracks().forEach((track) => track.stop());
        if (!mounted.current) return;
        const audio = new Blob(chunks, { type: media.mimeType });
        if (failed || !audio.size) {
          setPhase("idle");
          setFault(t.audioError);
          return;
        }
        void draft(audio);
      };
      media.start();
      recording.current = {
        media,
        timeout: window.setTimeout(() => {
          if (media.state === "recording") media.stop();
        }, 110_000),
      };
      setPhase("recording");
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (mounted.current) {
        setPhase("idle");
        setFault(t.audioError);
      }
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <EditorDialog
      title={t.voiceHeading}
      closeLabel={common.close}
      busy={phase === "drafting"}
      onClose={onClose}
      onSubmit={() => {
        if (phase === "idle" && text.trim()) void draft();
      }}
      actions={
        <>
          <button
            type="button"
            className="button secondary"
            onClick={manual}
            disabled={phase !== "idle"}
          >
            <Keyboard size={18} aria-hidden="true" /> {t.add}
          </button>
          <button
            className="button primary"
            disabled={phase !== "idle" || !text.trim()}
          >
            {t.makeDraft}
          </button>
        </>
      }
    >
      <div className="planner-voice">
        <p>{t.voiceInfo}</p>
        <button
          type="button"
          className="button primary"
          disabled={phase === "drafting" || phase === "permission"}
          aria-pressed={phase === "recording"}
          onClick={() => void record()}
        >
          {phase === "recording" ? (
            <Square size={19} aria-hidden="true" />
          ) : (
            <Mic size={19} aria-hidden="true" />
          )}
          {phase === "recording" ? t.stop : t.record}
        </button>
        {phase !== "idle" && (
          <p role="status">
            {phase === "recording"
              ? t.rec
              : phase === "permission"
                ? t.gettingMic
                : t.processing}
          </p>
        )}
      </div>
      <label>
        {t.useText}
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={2000}
          placeholder={t.example}
          rows={3}
          disabled={phase !== "idle"}
        />
      </label>
      {fault && (
        <p className="fault" role="alert">
          {fault}
        </p>
      )}
    </EditorDialog>
  );
}
