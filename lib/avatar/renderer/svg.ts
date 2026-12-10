import type { AvatarDefinition, EyeConfig, Point } from "../types";

const n=(v:number)=>Number(v.toFixed(2));
function esc(v:string){return v.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&apos;"}[c]!));}
function shapePath(a:AvatarDefinition){
  const s=a.shape,cx=200,cy=200,w=s.width,h=s.height,r=s.cornerRadius*.55;
  const l=cx-w/2,t=cy-h/2,R=cx+w/2,b=cy+h/2;
  if(s.kind=== "circle") return `<ellipse cx="200" cy="200" rx="${n(w/2)}" ry="${n(h/2)}"/>`;
  if(s.kind=== "square") return `<rect x="${n(l)}" y="${n(t)}" width="${n(w)}" height="${n(h)}"/>`;
  if(s.kind=== "rounded-square") return `<rect x="${n(l)}" y="${n(t)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}"/>`;
  if(s.kind=== "capsule") return `<rect x="${n(l)}" y="${n(t)}" width="${n(w)}" height="${n(h)}" rx="${n(h/2)}"/>`;
  if(s.kind=== "triangle") return `<path d="M 200 ${n(t)} L ${n(R)} ${n(b)} L ${n(l)} ${n(b)} Z"/>`;
  if(s.kind=== "rounded-triangle") return `<path d="M200 ${n(t)} C${n(R*.94)} ${n(t+5)} ${n(R)} ${n(b-20)} ${n(R-18)} ${n(b)} L${n(l+18)} ${n(b)} C${n(l)} ${n(b-20)} ${n(l+6)} ${n(t+5)} 200 ${n(t)} Z"/>`;
  if(s.kind=== "diamond") return `<path d="M200 ${n(t)} L${n(R)} 200 L200 ${n(b)} L${n(l)} 200 Z"/>`;
  if(s.kind=== "hexagon") return polygon([[200,t],[R-18,cy-h*.22],[R-18,cy+h*.22],[200,b],[l+18,cy+h*.22],[l+18,cy-h*.22]]);
  if(s.kind=== "pentagon") return polygon([[200,t],[R,cy-h*.1],[R-28,b],[l+28,b],[l,cy-h*.1]]);
  if(s.kind=== "pebble") return `<path d="M${n(l+25)} ${n(t+12)} C${n(R-25)} ${n(t-10)} ${n(R+8)} ${n(cy-10)} ${n(R-8)} ${n(b-18)} C${n(R-35)} ${n(b+8)} ${n(l+8)} ${n(b-8)} ${n(l)} ${n(cy+18)} C${n(l-2)} ${n(cy-5)} ${n(l+8)} ${n(t+22)} ${n(l+25)} ${n(t+12)} Z"/>`;
  if(s.kind=== "blob") {const a=s.organic,r1=w/2,r2=h/2;return `<path d="M ${n(cx-r1*.72)} ${n(cy-r2*.98)} C ${n(cx+r1*.08)} ${n(cy-r2*(1.12+a*.12))}, ${n(cx+r1*(1.08+a*.08))} ${n(cy-r2*.55)}, ${n(cx+r1*(1.02-a*.05))} ${n(cy+r2*.35)} C ${n(cx+r1*.88)} ${n(cy+r2*(1.08+a*.1))}, ${n(cx-r1*.28)} ${n(cy+r2)}, ${n(cx-r1*(1.02+a*.08))} ${n(cy+r2*.25)} C ${n(cx-r1*1.12)} ${n(cy-r2*.35)}, ${n(cx-r1*.84)} ${n(cy-r2*.82)}, ${n(cx-r1*.72)} ${n(cy-r2*.98)} Z"/>`;}
  if(s.kind=== "irregular") return polygon([[l+25,t+8],[R-12,t],[R,cy+18],[R-25,b-8],[l+18,b],[l-5,cy+20],[l+8,t+28]]);
  if(s.kind=== "asymmetric") return polygon([[l+35,t],[R-8,t+18],[R,b-28],[R-18,b],[l+10,b-12],[l,t+38],[l+18,t+12]]);
  if(s.kind=== "custom" && s.customPath) return `<path d="${esc(s.customPath)}"/>`;
  return `<ellipse cx="200" cy="200" rx="${n(w/2)}" ry="${n(h/2)}"/>`;
}
function polygon(points:number[][]){return `<polygon points="${points.map(p=>p.map(n).join(",")).join(" ")} "/>`;}

function eyeMarkup(a:AvatarDefinition){
  const e=a.eyes, count=e.count, cx=200, cy=188+a.eyes.position.y;
  if(e.shape=== "visor") return `<g transform="rotate(${n(e.rotation)} 200 ${n(cy)})"><rect x="${n(cx-e.size)}" y="${n(cy-e.size*.38)}" width="${n(e.size*2)}" height="${n(e.size*.76)}" rx="${n(e.size*.38)}" fill="${esc(e.color)}" stroke="${esc(a.colors.outline)}" stroke-width="5"/>${eyePupils(a,cx,cy,count,e.size*.28)}</g>`;
  const width=e.shape=== "oval"||e.shape=== "vertical-pupil"?e.size*.62:e.size;
  const height=e.shape=== "horizontal-pupil"?e.size*.55:e.shape=== "dot"?e.size*.58:e.size;
  const xs=count===1?[0]:count===3?[-e.spacing*.65,0,e.spacing*.65]:[-e.spacing/2,e.spacing/2];
  const extra=count===4?[{x:-e.spacing/2,y:-5},{x:e.spacing/2,y:-5},{x:-e.spacing/2,y:22},{x:e.spacing/2,y:22}]:xs.map(x=>({x,y:0}));
  return extra.map((p,i)=>{const x=cx+p.x,y=cy+p.y;let shape="";
    if(e.shape=== "dot") shape=`<circle cx="${n(x)}" cy="${n(y)}" r="${n(height*.42)}" fill="${esc(e.pupilColor)}"/>`;
    else if(e.shape=== "pixel") shape=`<rect x="${n(x-width/2)}" y="${n(y-height/2)}" width="${n(width)}" height="${n(height)}" rx="2" fill="${esc(e.color)}" stroke="${esc(a.colors.outline)}" stroke-width="4"/><rect x="${n(x-e.pupilSize*.35)}" y="${n(y-e.pupilSize*.35)}" width="${n(e.pupilSize*.7)}" height="${n(e.pupilSize*.7)}" fill="${esc(e.pupilColor)}"/>`;
    else if(e.shape=== "led") shape=`<circle cx="${n(x)}" cy="${n(y)}" r="${n(height*.55)}" fill="${esc(e.color)}" stroke="${esc(a.colors.outline)}" stroke-width="4"/><circle cx="${n(x)}" cy="${n(y)}" r="${n(e.pupilSize*.42)}" fill="${esc(e.pupilColor)}"/>`;
    else shape=`<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(width*.55)}" ry="${n(height*.55)}" fill="${esc(e.color)}" stroke="${esc(a.colors.outline)}" stroke-width="4"/>${e.pupilSize?`<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(e.pupilSize*(e.shape=== "vertical-pupil"?.45:.7))}" ry="${n(e.pupilSize*(e.shape=== "horizontal-pupil"?.42:1))}" fill="${esc(e.pupilColor)}"/>`:""}${e.highlight?`<circle cx="${n(x-width*.16)}" cy="${n(y-height*.16)}" r="${n(Math.max(2,width*.09))}" fill="${esc(a.colors.highlights)}"/>`:""}`;
    return `<g transform="rotate(${n(e.rotation)} ${n(x)} ${n(y)})">${shape}</g>`;}).join("");
}
function eyePupils(a:AvatarDefinition,cx:number,cy:number,count:number,spacing:number){const xs=count===1?[0]:[-spacing,spacing];return xs.map(x=>`<circle cx="${n(cx+x)}" cy="${n(cy)}" r="${n(a.eyes.pupilSize)}" fill="${esc(a.colors.pupils)}"/><circle cx="${n(cx+x-3)}" cy="${n(cy-4)}" r="3" fill="${esc(a.colors.highlights)}"/>`).join("");}
function mouth(a:AvatarDefinition){if(!a.mouth.visible)return "";const y=200+a.mouth.offsetY/3,x=a.mouth.width/2,c=esc(a.colors.outline);if(a.mouth.kind=== "open")return `<ellipse cx="200" cy="${n(y)}" rx="${n(x*.55)}" ry="${n(a.mouth.width*.38)}" fill="${esc(a.colors.pupils)}" stroke="${c}" stroke-width="4"/>`;
if(a.mouth.kind=== "frown")return `<path d="M${n(200-x)} ${n(y+8)} Q200 ${n(y-12)} ${n(200+x)} ${n(y+8)}" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/>`;
if(a.mouth.kind=== "zigzag")return `<path d="M${n(200-x)} ${n(y)} l10 7 l10 -7 l10 7 l10 -7" fill="none" stroke="${c}" stroke-width="5" stroke-linejoin="round"/>`;
if(a.mouth.kind=== "smile")return `<path d="M${n(200-x)} ${n(y-4)} Q200 ${n(y+20)} ${n(200+x)} ${n(y-4)}" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/>`;
return `<path d="M${n(200-x)} ${n(y)} Q200 ${n(y+2)} ${n(200+x)} ${n(y)}" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/>`;}
function accessories(a:AvatarDefinition){const d=a.detailSeed%17,c=a.colors.details,o=a.colors.outline;let s="";const ac=a.accessories;if(ac.antenna)s+=`<g stroke="${esc(o)}" stroke-width="5" stroke-linecap="round"><path d="M178 92 Q170 58 154 48" fill="none"/><circle cx="152" cy="46" r="8" fill="${esc(d%2?c:a.colors.secondary)}"/><path d="M222 92 Q230 58 246 48" fill="none"/><circle cx="248" cy="46" r="8" fill="${esc(d%2?a.colors.secondary:c)}"/></g>`;
if(ac.ears)s+=`<g fill="${esc(a.colors.secondary)}" stroke="${esc(o)}" stroke-width="5"><circle cx="108" cy="200" r="23"/><circle cx="292" cy="200" r="23"/></g>`;
if(ac.horns)s+=`<g fill="${esc(c)}" stroke="${esc(o)}" stroke-width="5"><path d="M150 104 Q112 70 126 48 Q154 66 170 102 Z"/><path d="M250 104 Q288 70 274 48 Q246 66 230 102 Z"/></g>`;
if(ac.fins)s+=`<g fill="${esc(a.colors.secondary)}" stroke="${esc(o)}" stroke-width="5"><path d="M105 205 L62 188 L82 230 Z"/><path d="M295 205 L338 188 L318 230 Z"/></g>`;
if(ac.cheekMarks)s+=`<g fill="${esc(c)}"><circle cx="138" cy="238" r="5"/><circle cx="262" cy="238" r="5"/></g>`;
if(ac.freckles)s+=`<g fill="${esc(c)}"><circle cx="165" cy="224" r="2.5"/><circle cx="174" cy="232" r="2.5"/><circle cx="235" cy="224" r="2.5"/><circle cx="226" cy="232" r="2.5"/></g>`;
if(ac.dots)s+=`<g fill="${esc(c)}" opacity=".9"><circle cx="135" cy="145" r="4"/><circle cx="265" cy="145" r="4"/><circle cx="125" cy="260" r="3"/><circle cx="275" cy="260" r="3"/></g>`;
if(ac.stripes)s+=`<g stroke="${esc(c)}" stroke-width="7" opacity=".75"><path d="M150 270 L170 300"/><path d="M200 280 L200 316"/><path d="M250 270 L230 300"/></g>`;
if(ac.panels)s+=`<g fill="${esc(a.colors.secondary)}" stroke="${esc(o)}" stroke-width="4"><rect x="185" y="260" width="30" height="18" rx="5"/><circle cx="194" cy="269" r="3" fill="${esc(c)}"/><circle cx="206" cy="269" r="3" fill="${esc(c)}"/></g>`;
if(ac.headphones)s+=`<path d="M112 205 C112 102 288 102 288 205" fill="none" stroke="${esc(o)}" stroke-width="10"/><rect x="96" y="188" width="28" height="54" rx="12" fill="${esc(c)}" stroke="${esc(o)}" stroke-width="5"/><rect x="276" y="188" width="28" height="54" rx="12" fill="${esc(c)}" stroke="${esc(o)}" stroke-width="5"/>`;
if(ac.floating)s+=`<g fill="${esc(c)}"><circle cx="326" cy="126" r="7"/><circle cx="74" cy="126" r="5"/><circle cx="338" cy="154" r="3"/></g>`;
if(ac.limbs)s+=`<g stroke="${esc(o)}" stroke-width="8" stroke-linecap="round"><path d="M112 275 Q72 300 58 278" fill="none"/><circle cx="58" cy="278" r="12" fill="${esc(c)}"/><path d="M288 275 Q328 300 342 278" fill="none"/><circle cx="342" cy="278" r="12" fill="${esc(c)}"/></g>`;
if(ac.patterns)s+=`<path d="M125 112 l12 -12 l12 12 l-12 12 Z M263 112 l12 -12 l12 12 l-12 12 Z" fill="${esc(c)}" opacity=".8"/>`;
return s;}

export interface RenderAvatarOptions { size?:number; transparent?:boolean; className?:string; title?:string }
export function renderAvatar(a:AvatarDefinition, options:RenderAvatarOptions={}):string{
  const size=options.size??400,bg=a.colors.background;
  const body=`<g transform="rotate(${n(a.shape.rotation)} 200 200)">${shapePath(a).replace("/>" ,` fill="${esc(a.colors.body)}" stroke="${esc(a.colors.outline)}" stroke-width="${a.shape.borderWidth}" stroke-linejoin="round"/>`)}</g>`;
  const bgMarkup=options.transparent||bg=== "transparent"?"":`<rect width="400" height="400" rx="88" fill="${esc(bg)}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 400 400" role="img"${options.className?` class="${esc(options.className)}"`:""}>${options.title?`<title>${esc(options.title)}</title>`:""}${bgMarkup}${accessories(a)}${body}${eyeMarkup(a)}${mouth(a)}</svg>`;
}
