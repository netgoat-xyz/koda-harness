import { SeededRandom, childSeed } from "./random";
import { PRESETS } from "./presets";
import { generatePalette } from "../colors/palettes";
import type { AccessoryConfig, AvatarConfig, AvatarDefinition, AvatarShape, AvatarPreset, EyeShape, Expression, FeatureName, Palette } from "../types";

const shapes: AvatarShape[]=["circle","rounded-square","square","triangle","rounded-triangle","pebble","blob","capsule","hexagon","pentagon","diamond","irregular","asymmetric"];
const eyes: EyeShape[]=["circle","oval","rounded-rect","dot","pixel","led","visor","vertical-pupil","horizontal-pupil","single","multiple"];
const expressions: Expression[]=["neutral","happy","excited","curious","sleepy","surprised","confused","serious","sad","playful","angry","focused"];
const palettes: Palette[]=["solid","two-tone","three-tone","complementary","analogous","monochromatic","pastel","vibrant","neutral","dark","random"];

function resolved<T>(value: T | "random", rng: SeededRandom, options: readonly T[]): T { return value === "random" ? rng.pick(options) : value; }
export function validateConfig(config: AvatarConfig) {
  if (config.width !== undefined && (config.width < 64 || config.width > 4096)) throw new RangeError("width must be between 64 and 4096");
  if (config.height !== undefined && (config.height < 64 || config.height > 4096)) throw new RangeError("height must be between 64 and 4096");
}
export function generateAvatar(input: AvatarConfig = {}): AvatarDefinition {
  validateConfig(input);
  const seed=input.seed?.trim() || `bot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;
  const root=new SeededRandom(seed);
  const preset=input.preset && input.preset!=="random" ? input.preset : (input.preset=== "random" ? root.pick(Object.keys(PRESETS) as AvatarPreset[]) : undefined);
  const profile=preset ? PRESETS[preset] : undefined;
  const shapeOptions=profile?.shapes ?? shapes;
  const eyeOptions=profile?.eyes ?? eyes;
  const paletteOptions=profile?.palettes ?? palettes;
  const kind=input.shape && input.shape!=="random" ? input.shape : resolved(profile ? root.pick(shapeOptions) : "random", root, shapeOptions);
  const expression=input.expression && input.expression!=="random" ? input.expression : root.pick(expressions);
  const eyeShape=input.eyes && input.eyes!=="random" ? input.eyes : resolved(profile ? root.pick(eyeOptions) : "random", root, eyeOptions);
  const palette=input.palette && input.palette!=="random" ? input.palette : resolved(profile ? root.pick(paletteOptions) : "random", root, paletteOptions);
  const colors={...generatePalette(new SeededRandom(childSeed(seed,"palette")),palette),...input.colors};
  if (input.background) colors.background=input.background;
  const complexity=input.complexity ?? profile?.complexity ?? root.pick(["low","medium","high"] as const);
  const w=root.int(205,232), h=root.int(205,232);
  const eccentric=root.float(0,0.8);
  const count=eyeShape=== "multiple" ? root.pick([3,4] as const) : eyeShape=== "single" ? 1 : 2;
  const accessories=makeAccessories(root,input.accessories === "random" ? undefined : input.accessories,complexity);
  return {
    version:1,seed,preset,complexity,detailSeed:root.int(1,999999),
    shape:{kind,width:w,height:h,cornerRadius:root.int(38,82),rotation:kind=== "diamond" ? 45 : root.float(-7,7),proportions:root.float(0.88,1.12),stroke:colors.outline,fill:colors.body,borderWidth:root.int(5,8),organic:eccentric,asymmetry:kind=== "asymmetric" ? root.float(.08,.28) : root.float(0,.12)},
    eyes:{shape:eyeShape,count,size:eyeShape=== "visor"?54:root.int(26,38),spacing:root.int(62,82),position:{x:0,y:-1},rotation:root.float(-5,5),color:colors.eyes,pupilSize:eyeShape=== "dot"?10:root.int(9,14),pupilColor:colors.pupils,highlight:root.bool(.75),glow:eyeShape=== "led"||eyeShape=== "visor",expression,blinkOffset:root.float(-2,3)},
    mouth:{visible:["happy","excited","surprised","sad","playful","confused","angry","neutral"].includes(expression),kind:expression=== "happy"||expression=== "excited"||expression=== "playful" ? "smile" : expression=== "sad"||expression=== "angry" ? "frown" : expression=== "surprised" ? "open" : expression=== "confused" ? "zigzag" : "line",width:root.int(28,48),offsetY:root.int(50,62)},
    expression,colors,accessories
  };
}
function makeAccessories(rng:SeededRandom, requested:boolean|undefined, complexity:string):AccessoryConfig {
  const enabled=requested ?? rng.bool(complexity=== "high"?.78:complexity=== "medium"?.55:.28);
  return { antenna:enabled&&rng.bool(.42),ears:enabled&&rng.bool(.48),horns:enabled&&rng.bool(.18),fins:enabled&&rng.bool(.38),panels:enabled&&rng.bool(.55),cheekMarks:enabled&&rng.bool(.5),freckles:enabled&&rng.bool(.35),dots:enabled&&rng.bool(.58),stripes:enabled&&rng.bool(.4),patterns:enabled&&rng.bool(.28),floating:enabled&&rng.bool(.32),headphones:enabled&&rng.bool(.24),limbs:enabled&&rng.bool(.16)};
}
export function regenerateFeature(avatar:AvatarDefinition,feature:FeatureName):AvatarDefinition {
  const rng=new SeededRandom(childSeed(avatar.seed,feature));
  const copy=structuredClone(avatar); copy.detailSeed=rng.int(1,999999);
  if(feature=== "shape") copy.shape.kind=rng.pick(["circle","rounded-square","square","triangle","rounded-triangle","pebble","blob","capsule","hexagon","pentagon","diamond","irregular","asymmetric"] as const);
  if(feature=== "eyes") copy.eyes.shape=rng.pick(["circle","oval","rounded-rect","dot","pixel","led","visor","vertical-pupil","horizontal-pupil","single","multiple"] as const);
  if(feature=== "expression") copy.expression=rng.pick(["neutral","happy","excited","curious","sleepy","surprised","confused","serious","sad","playful","angry","focused"] as const);
  if(feature=== "colors") { const p=generatePalette(rng,"random"); copy.colors={...copy.colors,body:p.body,secondary:p.secondary,details:p.details};copy.shape.fill=p.body; }
  if(feature=== "accessories") copy.accessories=makeAccessories(rng,true,avatar.complexity);
  return copy;
}
export function customizeAvatar(avatar:AvatarDefinition,custom:import("../types").Customization):AvatarDefinition { const copy=structuredClone(avatar); if(custom.expression){copy.expression=custom.expression;copy.eyes.expression=custom.expression;} if(custom.colors)copy.colors={...copy.colors,...custom.colors}; if(custom.preset)copy.preset=custom.preset; copy.shape.fill=copy.colors.body; copy.eyes.color=copy.colors.eyes; copy.eyes.pupilColor=copy.colors.pupils; copy.shape.stroke=copy.colors.outline; return copy; }
export function serializeAvatar(avatar:AvatarDefinition){return JSON.stringify(avatar);}
export function deserializeAvatar(json:string|unknown):AvatarDefinition{const value=typeof json=== "string"?JSON.parse(json):json;if(!value||value.version!==1||!value.shape||!value.eyes||!value.colors)throw new Error("Invalid avatar definition");return value as AvatarDefinition;}
