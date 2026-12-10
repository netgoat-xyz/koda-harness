"use client";

import { CircleAlert, Eraser, Mic, Square, WandSparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AudioWaves } from "@/components/ai/audio-waves";
import { Orb, type OrbVariant } from "@/components/ai/orb";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";

type SpeechRecognitionResultLike = {
  isFinal: boolean;
  0: { transcript: string };
};

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike> & {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
};

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
};

type RecognitionConstructor = new () => SpeechRecognitionLike;

function getRecognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export function VoiceDialog({
  open,
  onOpenChange,
  onTranscript,
  orb = "aurora",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTranscript: (text: string) => void;
  orb?: OrbVariant;
}) {
  const [listening, setListening] = useState(false);
  const [finalText, setFinalText] = useState("");
  const [interimText, setInterimText] = useState("");
  const [error, setError] = useState("");
  const [supported, setSupported] = useState(true);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalRef = useRef("");
  const interimRef = useRef("");
  const streamRef = useRef<MediaStream | null>(null);
  // Bumped on every stop/close so late async callbacks become no-ops.
  const sessionRef = useRef(0);

  const transcript = `${finalText}${interimText}`.trim();
  const clock = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;

  const releaseStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
  }, []);

  const stop = useCallback(() => {
    sessionRef.current += 1;
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    releaseStream();
    setListening(false);
  }, [releaseStream]);

  const start = useCallback(async () => {
    const Constructor = getRecognitionConstructor();
    if (!Constructor) {
      setSupported(false);
      setError(
        "This browser does not expose speech recognition. Chrome, Edge, and Arc support it.",
      );
      return;
    }
    const session = ++sessionRef.current;
    setError("");
    setFinalText("");
    setInterimText("");
    finalRef.current = "";
    interimRef.current = "";
    setElapsed(0);

    let media: MediaStream | null = null;
    try {
      media = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      // Speech recognition can still work without a local analyser stream.
      media = null;
    }
    // The dialog may have closed while permission was pending.
    if (session !== sessionRef.current) {
      media?.getTracks().forEach((track) => track.stop());
      return;
    }
    streamRef.current = media;
    setStream(media);

    const recognition = new Constructor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = navigator.language || "en-US";
    recognition.onstart = () => {
      if (session === sessionRef.current) setListening(true);
    };
    recognition.onresult = (event) => {
      if (session !== sessionRef.current) return;
      let interim = "";
      for (let index = event.resultIndex; index < event.results.length; index++) {
        const result = event.results[index];
        const text = result[0]?.transcript ?? "";
        if (result.isFinal) finalRef.current += `${text} `;
        else interim += text;
      }
      interimRef.current = interim;
      setFinalText(finalRef.current);
      setInterimText(interim);
    };
    recognition.onerror = (event) => {
      if (event.error === "no-speech" || event.error === "aborted") return;
      setError(
        event.error === "not-allowed"
          ? "Microphone access was blocked. Allow it in your browser settings and try again."
          : `Speech recognition stopped: ${event.error ?? "unknown error"}.`,
      );
      stop();
    };
    recognition.onend = () => {
      if (session !== sessionRef.current) return;
      setListening(false);
      releaseStream();
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not start the microphone.",
      );
      stop();
    }
  }, [releaseStream, stop]);

  useEffect(() => {
    if (!listening) return;
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [listening]);

  useEffect(() => {
    return () => {
      sessionRef.current += 1;
      recognitionRef.current?.abort();
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function clearTranscript() {
    finalRef.current = "";
    interimRef.current = "";
    setFinalText("");
    setInterimText("");
  }

  function applyTranscript() {
    const text = transcript;
    if (!text) return;
    onTranscript(text);
    handleOpenChange(false);
  }

  function handleOpenChange(next: boolean) {
    if (!next) {
      stop();
      clearTranscript();
      setError("");
      setElapsed(0);
    }
    onOpenChange(next);
  }

  return (
    <Dialog onOpenChange={handleOpenChange} open={open}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent">
              <Mic aria-hidden="true" className="size-3.5 text-accent-foreground" />
            </span>
            Voice input
          </DialogTitle>
          <DialogDescription>
            Speak naturally. Koda drops the transcript into your composer so you
            can edit it before sending.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col items-center gap-4 pb-2">
          <div className="relative grid w-full place-items-center py-3">
            <Orb active={listening} size={72} variant={orb} />
          </div>

          <p
            className="flex items-center gap-1.5 text-[11px] text-muted-foreground"
            role="status"
          >
            {listening ? (
              <>
                <span
                  aria-hidden="true"
                  className="size-1.5 animate-pulse rounded-full bg-destructive"
                />
                Listening · {clock}
              </>
            ) : transcript ? (
              "Paused. Review the text, or keep listening."
            ) : (
              "Press start and speak, or type instead."
            )}
          </p>

          <AudioWaves active={listening} className="h-12" stream={stream} />

          <div className="relative w-full">
            <div className="max-h-40 min-h-20 w-full overflow-y-auto rounded-xl border border-border bg-muted/30 px-3 py-2.5 pr-9">
              <p className="text-[13px] leading-relaxed whitespace-pre-wrap text-foreground">
                {transcript ? (
                  <>
                    {finalText}
                    <span className="text-muted-foreground">{interimText}</span>
                  </>
                ) : (
                  <span className="text-muted-foreground">
                    {listening
                      ? "Listening… start speaking."
                      : "Your transcript will appear here."}
                  </span>
                )}
              </p>
            </div>
            {transcript ? (
              <Button
                aria-label="Clear transcript"
                className="absolute right-1.5 top-1.5 size-6 text-muted-foreground"
                onClick={clearTranscript}
                size="icon-xs"
                type="button"
                variant="ghost"
              >
                <Eraser aria-hidden="true" />
              </Button>
            ) : null}
          </div>

          {error ? (
            <p className="flex w-full items-start gap-1.5 rounded-lg border border-destructive/24 bg-destructive/8 px-3 py-2 text-[11.5px] leading-relaxed text-destructive-foreground">
              <CircleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              {error}
            </p>
          ) : null}
          {!supported ? (
            <p className="text-center text-[11px] text-muted-foreground">
              Tip: Chrome and Edge support the Web Speech API. Safari support is
              limited.
            </p>
          ) : null}
        </DialogPanel>
        <DialogFooter>
          <Button onClick={() => handleOpenChange(false)} type="button" variant="ghost">
            Cancel
          </Button>
          {listening ? (
            <Button onClick={stop} type="button" variant="destructive-outline">
              <Square aria-hidden="true" />
              Stop
            </Button>
          ) : (
            <Button
              onClick={() => void start()}
              type="button"
              variant={transcript ? "secondary" : "default"}
            >
              <Mic aria-hidden="true" />
              {transcript ? "Keep listening" : "Start listening"}
            </Button>
          )}
          <Button
            disabled={!transcript}
            onClick={applyTranscript}
            type="button"
            variant={transcript && !listening ? "default" : "secondary"}
          >
            <WandSparkles aria-hidden="true" />
            Use text
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}