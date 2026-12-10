"use client";

import { useMemo, useState } from "react";
import { CheckIcon, CopyIcon, RefreshCwIcon, ShuffleIcon } from "lucide-react";
import {
  BotAvatar,
  customizeAvatar,
  generateAvatar,
  serializeAvatar,
  type AvatarPreset,
  type AvatarShape,
  type Expression,
  type EyeShape,
  type Palette,
} from "@/lib/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const shapes: AvatarShape[] = ["circle","rounded-square","square","triangle","rounded-triangle","pebble","blob","capsule","hexagon","pentagon","diamond","irregular","asymmetric"];
const eyeOptions: EyeShape[] = ["circle","oval","rounded-rect","dot","pixel","led","visor","vertical-pupil","horizontal-pupil","single","multiple"];
const expressions: Expression[] = ["neutral","happy","excited","curious","sleepy","surprised","confused","serious","sad","playful","angry","focused"];
const palettes: Palette[] = ["random","pastel","vibrant","complementary","analogous","monochromatic","neutral","dark","two-tone","three-tone","solid"];
const presets: AvatarPreset[] = ["minimal","cute","geometric","organic","futuristic","retro","abstract","playful","monochrome"];

function OptionSelect<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly T[]; onChange: (value: T) => void }) {
  return (
    <div className="space-y-2">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <Select value={value} onValueChange={(next) => onChange(next as T)}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectPopup>
          {options.map((option) => <SelectItem key={option} value={option}><span className="capitalize">{option.replaceAll("-", " ")}</span></SelectItem>)}
        </SelectPopup>
      </Select>
    </div>
  );
}

function ColorControl({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-2">
      <input aria-label={label} type="color" value={value.startsWith("#") ? value : "#171821"} onChange={(event) => onChange(event.target.value)} className="size-7 cursor-pointer rounded-md border-0 bg-transparent p-0" />
      <span className="flex-1 text-sm capitalize">{label}</span>
      <span className="font-mono text-[11px] text-muted-foreground">{value}</span>
    </label>
  );
}

export default function AvatarDemoPage() {
  const [seed, setSeed] = useState("koda-agent-001");
  const [shape, setShape] = useState<AvatarShape>("blob");
  const [eyes, setEyes] = useState<EyeShape>("oval");
  const [expression, setExpression] = useState<Expression>("happy");
  const [palette, setPalette] = useState<Palette>("pastel");
  const [preset, setPreset] = useState<AvatarPreset>("cute");
  const [size, setSize] = useState(400);
  const [copied, setCopied] = useState(false);
  const [bodyColor, setBodyColor] = useState<string | null>(null);
  const [secondaryColor, setSecondaryColor] = useState<string | null>(null);

  const avatar = useMemo(() => {
    const generated = generateAvatar({ seed, shape, eyes, expression, palette, preset, complexity: "medium", accessories: true });
    return customizeAvatar(generated, {
      expression,
      colors: {
        ...(bodyColor ? { body: bodyColor } : {}),
        ...(secondaryColor ? { secondary: secondaryColor } : {}),
      },
    });
  }, [seed, shape, eyes, expression, palette, preset, bodyColor, secondaryColor]);

  async function copyConfig() {
    await navigator.clipboard.writeText(serializeAvatar(avatar));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  }

  function randomize() {
    setSeed(`bot-${crypto.randomUUID().slice(0, 8)}`);
  }

  return (
    <main className="min-h-full bg-background px-5 py-6 sm:px-8">
      <div className="mx-auto max-w-295">
        <header className="mb-6 flex items-end justify-between gap-4">
          <div>
            <div className="mb-1 text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">Procedural lab</div>
            <h1 className="text-2xl font-semibold tracking-tight">Bot avatar studio</h1>
          </div>
          <Button variant="outline" onClick={randomize}><ShuffleIcon /> Random bot</Button>
        </header>

        <div className="grid gap-5 lg:grid-cols-[minmax(320px,1fr)_360px]">
          <section className="relative flex min-h-[560px] items-center justify-center overflow-hidden rounded-2xl border border-border bg-card p-8">
            <div className="absolute inset-0 opacity-40 [background-image:radial-gradient(circle_at_1px_1px,var(--muted-foreground)_1px,transparent_0)] [background-size:24px_24px]" />
            <div className="relative transition-transform duration-300" style={{ width: size, maxWidth: "82%" }}>
              <BotAvatar avatar={avatar} size={size} title={`${seed} bot avatar`} />
            </div>
          </section>

          <aside className="rounded-2xl border border-border bg-card p-4">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-medium">Customize</h2>
              <div className="flex gap-1">
                <Button size="icon" variant="ghost" aria-label="Regenerate avatar" onClick={randomize}><RefreshCwIcon /></Button>
                <Button size="icon" variant="ghost" aria-label="Copy avatar JSON" onClick={copyConfig}>{copied ? <CheckIcon /> : <CopyIcon />}</Button>
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <div className="text-xs font-medium text-muted-foreground">Seed</div>
                <Input value={seed} onChange={(event) => setSeed(event.target.value)} spellCheck={false} />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <OptionSelect label="Preset" value={preset} options={presets} onChange={setPreset} />
                <OptionSelect label="Palette" value={palette} options={palettes} onChange={setPalette} />
                <OptionSelect label="Shape" value={shape} options={shapes} onChange={setShape} />
                <OptionSelect label="Eyes" value={eyes} options={eyeOptions} onChange={setEyes} />
              </div>

              <OptionSelect label="Expression" value={expression} options={expressions} onChange={setExpression} />

              <div className="grid grid-cols-2 gap-2">
                <ColorControl label="Body" value={avatar.colors.body} onChange={(body) => setBodyColor(body.startsWith("#") ? body : `#${body}`)} />
                <ColorControl label="Secondary" value={avatar.colors.secondary} onChange={(secondary) => setSecondaryColor(secondary.startsWith("#") ? secondary : `#${secondary}`)} />
              </div>

              <div className="mb-2 flex justify-between text-xs">
                <span className="font-medium text-muted-foreground">Display size</span>
                <span className="tabular-nums">{size}px</span>
              </div>
              <Slider value={size} min={260} max={520} onValueChange={(value) => setSize(Array.isArray(value) ? Number(value[0] ?? size) : Number(value))} />

              <div className="grid grid-cols-3 gap-2 pt-1">
                <Button variant="outline" onClick={() => setExpression("happy")}>Happy</Button>
                <Button variant="outline" onClick={() => setExpression("curious")}>Curious</Button>
                <Button variant="outline" onClick={() => setExpression("focused")}>Focused</Button>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
