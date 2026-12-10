import { SeededRandom } from "../core/random";
import type { AvatarColors, Palette } from "../types";

export function hexToRgb(hex: string) { const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex); return m ? { r: parseInt(m[1],16), g: parseInt(m[2],16), b: parseInt(m[3],16) } : null; }
export function rgbToHex(r: number,g: number,b: number) { return "#" + [r,g,b].map(v => Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,"0")).join(""); }
export function hslToHex(h:number,s:number,l:number) { s/=100;l/=100;const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs((h/60)%2-1)),m=l-c/2;let r=0,g=0,b=0;if(h<60)[r,g,b]=[c,x,0];else if(h<120)[r,g,b]=[x,c,0];else if(h<180)[r,g,b]=[0,c,x];else if(h<240)[r,g,b]=[0,x,c];else if(h<300)[r,g,b]=[x,0,c];else[r,g,b]=[c,0,x];return rgbToHex((r+m)*255,(g+m)*255,(b+m)*255); }
export function hexToHsl(hex:string){const c=hexToRgb(hex);if(!c)return {h:0,s:0,l:0};const r=c.r/255,g=c.g/255,b=c.b/255,max=Math.max(r,g,b),min=Math.min(r,g,b);let h=0,s=0,l=(max+min)/2;if(max!==min){const d=max-min;s=l>.5?d/(2-max-min):d/(max+min);switch(max){case r:h=(g-b)/d+(g<b?6:0);break;case g:h=(b-r)/d+2;break;case b:h=(r-g)/d+4;}h*=60;}return {h,s:s*100,l:l*100};}
export function withAlpha(hex:string,alpha:number){const c=hexToRgb(hex);return c?`rgba(${c.r}, ${c.g}, ${c.b}, ${Math.max(0,Math.min(1,alpha))})`:hex;}

const bases = ["#77A9FF","#FF8AAE","#FFD166","#80D6A3","#A78BFA","#F49D63","#59C3C3","#C9A7EB"];
export function generatePalette(rng: SeededRandom, palette: Palette): AvatarColors {
  const hue = rng.int(0,359);
  let body:string, secondary:string;
  if (palette === "monochromatic") { body=hslToHex(hue,35,rng.int(58,72)); secondary=hslToHex(hue,35,rng.int(82,92)); }
  else if (palette === "pastel") { body=hslToHex(hue,rng.int(45,65),rng.int(68,78)); secondary=hslToHex((hue+35)%360,55,88); }
  else if (palette === "vibrant") { body=hslToHex(hue,82,rng.int(58,65)); secondary=hslToHex((hue+145)%360,76,68); }
  else if (palette === "neutral") { body=hslToHex(hue,rng.int(5,12),rng.int(62,72)); secondary=hslToHex(hue,8,88); }
  else if (palette === "dark") { body=hslToHex(hue,rng.int(35,55),rng.int(22,32)); secondary=hslToHex((hue+20)%360,45,42); }
  else if (palette === "complementary") { body=hslToHex(hue,68,62); secondary=hslToHex((hue+180)%360,68,62); }
  else if (palette === "analogous") { body=hslToHex(hue,65,64); secondary=hslToHex((hue+35)%360,65,72); }
  else { body=rng.pick(bases); secondary=rng.pick(bases.filter(x=>x!==body)); }
  if (palette === "solid") secondary=body;
  return { body, secondary, eyes: rng.pick(["#FFFFFF","#F8FAFC","#161923"]), pupils: "#171821", highlights:"#FFFFFF", outline:"#171821", details: rng.pick(["#FFFFFF",secondary,"#171821"]), background:"transparent" };
}
