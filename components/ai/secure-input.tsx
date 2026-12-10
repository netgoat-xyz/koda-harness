"use client";

import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Check, Copy, Eye, EyeOff, KeyRound } from "lucide-react";
import { cn } from "@/lib/utils";

export function SecureInput({
  value,
  onChange,
  placeholder = "sk-…",
  label = "API key",
  hint,
  autoComplete = "off",
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  hint?: React.ReactNode;
  autoComplete?: string;
  className?: string;
}) {
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const id = useId();

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      // Clipboard access can be blocked; the key is still visible on demand.
    }
  }

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label className="text-xs font-medium text-foreground" htmlFor={id}>
        {label}
      </label>
      <InputGroup>
        <InputGroupAddon>
          <KeyRound aria-hidden="true" className="text-muted-foreground" />
        </InputGroupAddon>
        <InputGroupInput
          aria-describedby={hint ? `${id}-hint` : undefined}
          autoComplete={autoComplete}
          id={id}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          spellCheck={false}
          type={visible ? "text" : "password"}
          value={value}
        />
        <InputGroupAddon align="inline-end">
          {value ? (
            <Button
              aria-label={copied ? "Copied" : "Copy key"}
              onClick={copy}
              size="icon-xs"
              type="button"
              variant="ghost"
            >
              {copied ? (
                <Check aria-hidden="true" />
              ) : (
                <Copy aria-hidden="true" />
              )}
            </Button>
          ) : null}
          <Button
            aria-label={visible ? "Hide key" : "Show key"}
            aria-pressed={visible}
            onClick={() => setVisible((current) => !current)}
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            {visible ? (
              <EyeOff aria-hidden="true" />
            ) : (
              <Eye aria-hidden="true" />
            )}
          </Button>
        </InputGroupAddon>
      </InputGroup>
      {hint ? (
        <p className="text-[11px] leading-relaxed text-muted-foreground" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
