import { describe, expect, test } from "bun:test";
import { generateAvatar, regenerateFeature, customizeAvatar, serializeAvatar, deserializeAvatar, renderAvatar } from "../index";

describe("procedural bot avatars", () => {
  test("same seed produces identical JSON and SVG", () => {
    const a = generateAvatar({ seed:"same-bot", expression:"happy", palette:"pastel", shape:"blob", eyes:"visor", complexity:"medium" });
    const b = generateAvatar({ seed:"same-bot", expression:"happy", palette:"pastel", shape:"blob", eyes:"visor", complexity:"medium" });
    expect(serializeAvatar(a)).toBe(serializeAvatar(b));
    expect(renderAvatar(a)).toBe(renderAvatar(b));
  });
  test("feature regeneration changes the requested feature", () => {
    const a = generateAvatar({ seed:"feature-bot", eyes:"circle" });
    const next = regenerateFeature(a,"eyes");
    expect(next.eyes.shape).not.toBe(a.eyes.shape);
  });
  test("customization overrides expression and body color", () => {
    const a = generateAvatar({ seed:"custom-bot", expression:"neutral" });
    const next = customizeAvatar(a,{expression:"curious",colors:{body:"#83BCFF"}});
    expect(next.expression).toBe("curious");
    expect(next.colors.body).toBe("#83BCFF");
    expect(next.shape.fill).toBe("#83BCFF");
  });
  test("serialization round trip is valid", () => {
    const a=generateAvatar({seed:"json-bot"});
    expect(deserializeAvatar(serializeAvatar(a))).toEqual(a);
  });
  test("SVG is scalable and valid", () => {
    const svg=renderAvatar(generateAvatar({seed:"svg-bot"}),{size:128});
    expect(svg).toContain("viewBox=\"0 0 400 400\"");
    expect(svg).toContain("xmlns=\"http://www.w3.org/2000/svg\"");
  });
});
