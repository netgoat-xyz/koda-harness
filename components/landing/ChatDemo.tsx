"use client";

import { useState, type FormEvent } from "react";
import { ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";

type Msg = { id: number; from: "user" | "agent"; text: string };

const replies = [
  "On it. I will draft the plan and leave it as an artifact.",
  "Good call. I will loop in the reviewer before this ships.",
  "Noted. I will remember that for next time.",
];

export function ChatDemo() {
  const [messages, setMessages] = useState<Msg[]>([
    { id: 1, from: "user", text: "Can someone review the new onboarding flow?" },
    { id: 2, from: "agent", text: "Quinn here. I will read the diff and flag anything risky." },
  ]);
  const [value, setValue] = useState("");
  const [next, setNext] = useState(3);

  function submit(e: FormEvent) {
    e.preventDefault();
    const text = value.trim();
    if (!text) return;
    const reply = replies[next % replies.length];
    setMessages((m) => [...m, { id: next, from: "user", text }, { id: next + 1, from: "agent", text: reply }]);
    setNext((n) => n + 2);
    setValue("");
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2" aria-live="polite">
        {messages.slice(-4).map((m) => (
          <p key={m.id} className={m.from === "user" ? "bubble bubble-user" : "bubble bubble-agent"}>
            {m.text}
          </p>
        ))}
      </div>
      <form onSubmit={submit}>
        <InputGroup>
          <InputGroupInput
            aria-label="Message the crew"
            placeholder="Message the crew…"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <InputGroupAddon align="inline-end">
            <Button aria-label="Send" size="icon-sm" type="submit" variant="ghost">
              <ArrowUp aria-hidden="true" />
            </Button>
          </InputGroupAddon>
        </InputGroup>
      </form>
    </div>
  );
}
