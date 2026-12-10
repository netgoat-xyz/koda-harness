import type { AvatarPreset, AvatarShape, EyeShape, Palette, Complexity } from "../types";
export interface PresetProfile { shapes: readonly AvatarShape[]; eyes: readonly EyeShape[]; palettes: readonly Palette[]; complexity: Complexity }
export const PRESETS: Record<AvatarPreset,PresetProfile> = {
 minimal:{shapes:["circle","rounded-square","capsule"],eyes:["dot","oval","circle"],palettes:["monochromatic","neutral","solid"],complexity:"minimal"},
 cute:{shapes:["circle","pebble","blob","rounded-square"],eyes:["circle","oval","dot"],palettes:["pastel","two-tone","analogous"],complexity:"medium"},
 geometric:{shapes:["square","triangle","hexagon","pentagon","diamond","rounded-square"],eyes:["pixel","rounded-rect","visor"],palettes:["vibrant","complementary","three-tone"],complexity:"medium"},
 organic:{shapes:["blob","pebble","asymmetric","capsule"],eyes:["oval","circle","single"],palettes:["pastel","analogous","two-tone"],complexity:"medium"},
 futuristic:{shapes:["hexagon","diamond","capsule","asymmetric","irregular"],eyes:["visor","led","horizontal-pupil"],palettes:["dark","complementary","vibrant"],complexity:"high"},
 retro:{shapes:["rounded-square","square","capsule","pebble"],eyes:["pixel","led","vertical-pupil"],palettes:["neutral","monochromatic","three-tone"],complexity:"medium"},
 abstract:{shapes:["blob","irregular","asymmetric","rounded-triangle","triangle"],eyes:["single","multiple","oval"],palettes:["analogous","complementary","random"],complexity:"high"},
 playful:{shapes:["circle","blob","pebble","rounded-triangle","diamond"],eyes:["dot","single","vertical-pupil","horizontal-pupil"],palettes:["pastel","vibrant","two-tone"],complexity:"high"},
 monochrome:{shapes:["circle","square","rounded-square","hexagon","capsule"],eyes:["dot","visor","circle"],palettes:["monochromatic","neutral","solid"],complexity:"low"}
};
