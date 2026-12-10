export type AvatarShape = "circle" | "rounded-square" | "square" | "triangle" | "rounded-triangle" | "pebble" | "blob" | "capsule" | "hexagon" | "pentagon" | "diamond" | "irregular" | "asymmetric" | "custom";
export type EyeShape = "circle" | "oval" | "rounded-rect" | "dot" | "pixel" | "led" | "visor" | "vertical-pupil" | "horizontal-pupil" | "single" | "multiple";
export type Expression = "neutral" | "happy" | "excited" | "curious" | "sleepy" | "surprised" | "confused" | "serious" | "sad" | "playful" | "angry" | "focused";
export type Palette = "solid" | "two-tone" | "three-tone" | "complementary" | "analogous" | "monochromatic" | "pastel" | "vibrant" | "neutral" | "dark" | "random";
export type AvatarPreset = "minimal" | "cute" | "geometric" | "organic" | "futuristic" | "retro" | "abstract" | "playful" | "monochrome";
export type Complexity = "minimal" | "low" | "medium" | "high";
export type FeatureName = "shape" | "eyes" | "expression" | "colors" | "accessories";
export type RandomOption<T> = T | "random";

export interface Point { x: number; y: number }
export interface AvatarColors {
  body: string; secondary: string; eyes: string; pupils: string;
  highlights: string; outline: string; details: string; background: string;
}
export interface ShapeConfig {
  kind: AvatarShape; width: number; height: number; cornerRadius: number;
  rotation: number; proportions: number; stroke: string; fill: string;
  borderWidth: number; organic: number; asymmetry: number; customPath?: string;
}
export interface EyeConfig {
  shape: EyeShape; count: 1 | 2 | 3 | 4; size: number; spacing: number;
  position: Point; rotation: number; color: string; pupilSize: number;
  pupilColor: string; highlight: boolean; glow: boolean; expression: Expression;
  blinkOffset: number;
}
export interface MouthConfig { visible: boolean; kind: "line" | "smile" | "open" | "frown" | "zigzag"; width: number; offsetY: number }
export interface AccessoryConfig {
  antenna: boolean; ears: boolean; horns: boolean; fins: boolean;
  panels: boolean; cheekMarks: boolean; freckles: boolean; dots: boolean;
  stripes: boolean; patterns: boolean; floating: boolean; headphones: boolean;
  limbs: boolean;
}
export interface AvatarDefinition {
  version: 1; seed: string; preset?: AvatarPreset; shape: ShapeConfig;
  eyes: EyeConfig; mouth: MouthConfig; expression: Expression;
  colors: AvatarColors; accessories: AccessoryConfig; complexity: Complexity;
  detailSeed: number;
}
export interface AvatarConfig {
  seed?: string; shape?: RandomOption<AvatarShape>; expression?: RandomOption<Expression>;
  eyes?: RandomOption<EyeShape>; palette?: RandomOption<Palette>; accessories?: RandomOption<boolean>;
  complexity?: Complexity; preset?: RandomOption<AvatarPreset>; colors?: Partial<AvatarColors>;
  width?: number; height?: number; background?: string | "transparent";
}
export interface Customization { expression?: Expression; colors?: Partial<AvatarColors>; preset?: AvatarPreset }
