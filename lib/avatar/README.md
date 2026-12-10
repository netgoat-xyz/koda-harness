# Procedural Bot Avatar Library

Framework-agnostic TypeScript avatar generation with deterministic seed-based SVG output.

```ts
import { generateAvatar, renderAvatar, customizeAvatar, regenerateFeature } from "@/lib/avatar";

const avatar = generateAvatar({
  seed: "koda-agent-001",
  shape: "random",
  expression: "happy",
  palette: "pastel",
  eyes: "random",
  accessories: "random",
  complexity: "medium",
});

const svg = renderAvatar(avatar, { size: 400, transparent: false });
const curious = customizeAvatar(avatar, { expression: "curious", colors: { body: "#83BCFF" } });
const nextEyes = regenerateFeature(avatar, "eyes");
```

## React / Next.js

```tsx
import { generateAvatar, BotAvatar } from "@/lib/avatar";

export default function AgentAvatar() {
  const avatar = generateAvatar({ seed: "koda-agent-001", expression: "happy" });
  return <BotAvatar avatar={avatar} size={128} className="rounded-full" />;
}
```

`BotAvatar` is a Client Component, safe to use in Next.js client and server render trees. The core generator and SVG renderer do not depend on React or browser APIs.

## API

- `generateAvatar(config?)`
- `renderAvatar(avatar, options?)`
- `regenerateFeature(avatar, "shape" | "eyes" | "expression" | "colors" | "accessories")`
- `customizeAvatar(avatar, customization)`
- `serializeAvatar(avatar)` / `deserializeAvatar(json)`
- `generatePalette(rng, palette)`
- `hexToRgb`, `rgbToHex`, `hslToHex`, `hexToHsl`, `withAlpha`

All generation is reproducible from the supplied seed. Omitting a seed generates a one-off identity.
