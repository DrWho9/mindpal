/**
 * The one sky behind Today. The morning lifts the sun along a line, a step at a time; the evening brings the moon.
 * It is a picture only: it reads nothing from the phone and keeps nothing on it.
 */

/** Where the four steps sit across the line, and where the sun waits before the first. */
export const STEP_X = [0.13, 0.375, 0.625, 0.87];
const START_X = 0.08;
const START_UNDER = -80;

/** The line's height above the horizon, for a place across it. Both are parts of the space the line has. */
const lineHeight = (x) => 0.885 * (1 - ((0.95 - x) / 0.95) ** 2);

/** The sun for `at` steps along the line: 0 is under the horizon, 1 to 4 are the steps. In pixels, y up from the horizon. */
export function sunAt(at, width, height) {
  const step = Math.max(0, Math.min(4, at));
  const low = Math.floor(step);
  const from = low === 0 ? START_X : STEP_X[low - 1];
  const x = from + ((low === 4 ? from : STEP_X[low]) - from) * (step - low);
  const y = low === 0 ? START_UNDER + (lineHeight(STEP_X[0]) * height - START_UNDER) * step : lineHeight(x) * height;
  return { x: x * width, y };
}

/* Each row: top of the sky, middle, horizon, far water, near water, glow, disc. */
const MORNING = [
  ["#050f22", "#1a2950", "#b3583f", "#33304f", "#07162a", "#ee6c37", "#ffd29c"],
  ["#12294f", "#4d5687", "#ffa463", "#7b5b72", "#112d4b", "#ff9b4b", "#fff0d2"],
  ["#17396a", "#456a9b", "#ffcf8f", "#64809f", "#143f63", "#ffb65c", "#fff4da"],
  ["#155a8c", "#3f86b0", "#ffdca6", "#4f8ca6", "#114a62", "#ffd488", "#fffaf0"],
  // Full daylight: from here the words are dark.
  ["#58b3ea", "#9dd6f5", "#e6f6f2", "#3fa7c6", "#a9e2de", "#ffe491", "#fffef6"],
];
const DARK = [
  ...MORNING.slice(0, 3),
  ["#173f66", "#2f5a7e", "#f0c081", "#56849a", "#113a52", "#ffbe66", "#fff7e3"],
  ["#154a75", "#326c95", "#8cb9c4", "#22647d", "#0c3a4f", "#ffdf98", "#fffdf4"],
];
const EVENING = ["#0d1335", "#443a72", "#e39a89", "#66527a", "#121a3e", "#f0bfae", "#fff6e4"];
const FLOORS = ["#0e2339", "#142f4d", "#17415f", "#164c65", "#0e3d52"];
const DAY_FLOOR = "#b9e6e1";
const EVENING_FLOOR = "#171f45";
/** On the way from the third step to the fourth the words turn dark here, and the sky stops being held back. Nothing in between can carry either. */
const TURN = 3.65;

const toLight = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
const toCss = (light) => `rgb(${light.map((v) => Math.round(255 * Math.min(1, Math.max(0, v)) ** (1 / 2.2))).join()})`;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
/** Light words sit on the sky. Under them it is never brighter than this, whatever its colour, so they can always be read. */
const BRIGHTEST = 0.125;
const readable = (light) => {
  const level = 0.2126 * light[0] + 0.7152 * light[1] + 0.0722 * light[2];
  return level > BRIGHTEST ? light.map((v) => (v * BRIGHTEST) / level) : light;
};

/** The colours for a time of day and a number of finished steps (parts of a step while the sun moves). */
export function skyFor({ evening = false, steps = 0, dark = false } = {}) {
  if (evening) return { colours: EVENING.map(toLight), floor: EVENING_FLOOR, day: false };
  const rows = dark ? DARK : MORNING;
  const at = Math.max(0, Math.min(4, steps));
  const low = Math.min(3, Math.floor(at));
  const colours = rows[low].map((hex, i) => mix(toLight(hex), toLight(rows[low + 1][i]), at - low));
  const day = !dark && at >= TURN;
  return { colours, floor: day ? DAY_FLOOR : FLOORS[Math.round(at)], day };
}

/** The same picture in plain colours: what is there before the first drawing, and all there is without WebGL. */
export function cssSky({ colours, horizon, sun, clear, day = false }) {
  const [top, middle, edge, far, near, , disc] = colours;
  const held = day ? (light) => light : readable;
  const px = (n) => `${Math.round(n * 10) / 10}px`;
  const layers = [];
  if (sun.y + sun.r > 0) {
    // Under the horizon the water hides it, so only what is above is drawn.
    layers.push(`linear-gradient(transparent ${px(horizon)},${toCss(held(far))} ${px(horizon)},${toCss(near)} ${px(horizon + 120)})`);
    layers.push(`radial-gradient(circle at ${px(sun.x)} ${px(horizon - sun.y)},${toCss(disc)} ${px(sun.r - 1)},transparent ${px(sun.r)})`);
  }
  layers.push(`linear-gradient(${toCss(held(top))} 0,${toCss(held(middle))} ${px(horizon * 0.55)},${toCss(held(edge))} ${px(horizon - clear)},${toCss(edge)} ${px(horizon)},${toCss(held(far))} ${px(horizon)},${toCss(near)} ${px(horizon + 120)})`);
  return layers.join(",");
}

const PAINT = `precision highp float;
uniform vec2 R;uniform float P,H,T,NT,ST,CL,LC,SH,HELD;uniform vec4 S;uniform vec3 Z,M,O,A,W,G,D;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+vec2(17.1,9.2);a*=.5;}return s;}
float gw(vec2 p,out float w){vec2 q=p-S.xy;float d=length(q*vec2(1.,1.12));w=exp(-d/(S.z*2.6+30.));float b=exp(-abs(p.y-H)/52.)*exp(-abs(q.x)/210.);return S.w*(exp(-d/(S.z*.9+10.))*.5+w*.44+b*.36);}
vec3 base(vec2 p){float t=clamp((H-p.y)/SH,0.,1.);vec3 c=mix(O,M,smoothstep(0.,.44,t));c=mix(c,Z,smoothstep(.26,.95,t));float w,g=gw(p,w);return c+G*g*(1.-c*.75);}
vec3 ce(vec3 c,float k){float l=dot(max(c,0.),vec3(.2126,.7152,.0722))/${BRIGHTEST};return c*mix(1.,pow(1.+pow(l,5.),-.2),k);}
void main(){vec2 p=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/P;vec2 q=p-S.xy;float rr=S.z,l=length(q),aa=1.1/P;vec3 c;
if(p.y<H){float t=clamp((H-p.y)/SH,0.,1.);c=base(p);
if(ST>.01){vec2 g=p/15.;vec2 id=floor(g);float r=h1(id+3.7);if(r>.86){vec2 o=fract(g)-.5-(vec2(h1(id+1.3),h1(id+8.1))-.5)*.7;float b=pow((r-.86)/.14,3.);float tw=.72+.28*sin(T*(.5+r)+r*90.);c+=vec3(.95,.96,1.)*smoothstep(.055+.07*b,0.,length(o))*(.3+.9*b)*tw*ST*smoothstep(.08,.5,t);}}
float da=0.;float a=1.-smoothstep(rr-aa,rr+aa,l);if(a>0.){float k=l/rr;vec3 s=mix(D,D*mix(vec3(1.),G,.85),pow(k,4.)*.45*(1.-NT));
if(NT>.01){vec2 m=q/rr;float mr=fb(m*1.5+4.2)*.74+fb(m*4.5+9.)*.26;float z=sqrt(max(0.,1.-k*k));float li=clamp(dot(vec3(m,z),normalize(vec3(-.52,-.3,.8))),0.,1.);s=mix(s,D*(1.-.30*smoothstep(.40,.68,mr))*(.56+.62*pow(li,.7)),NT);}da=a;c=mix(c,s,a);}
if(CL>.005){float y=H-p.y;vec2 u=vec2(p.x*.0038+T*.004,y*.0148/(1.+y*.0011));float n=fb(u+.6*fb(u*1.7+3.));float m=smoothstep(.46,.86,n)*CL;float w,g=gw(p,w);vec3 hi=mix(M,D,.10+.5*max(w,smoothstep(.12,.5,M.g)))+G*(g*.8+w*.4),lo=mix(M,Z,.55);c=mix(c,mix(hi,lo,smoothstep(.46,.72,n)*.35),clamp(m*(.35+.65*smoothstep(0.,.12,t))*(1.-.62*smoothstep(.72,.96,t)),0.,.92)*(1.-da));}
c=ce(c,HELD*(1.-da)*smoothstep(LC*.1,LC,H-p.y));
float r1=5.+13.*fb(vec2(p.x*.0104+1.7,5.3));c=mix(c,mix(A,O,.3)*.58,(1.-smoothstep(r1-1.,r1+1.,H-p.y))*.86);
}else{float y=p.y-H,z=1./(y+7.);vec2 u=vec2((p.x-R.x/P*.5)*z*3.4+4.,log(y+7.)*13.);float n=ns(u+vec2(T*.07,T*.30))*.58+ns(u*vec2(2.3,2.2)+vec2(-T*.10,T*.42))*.42;float n2=fb(vec2(p.x*.008,y*.03)+vec2(T*.03,T*.05));
vec2 m=vec2(p.x+(n-.5)*y*.55,H-y*.62-(n-.5)*(14.+y*.35));vec3 rf=base(m);vec3 wb=mix(A,W,1.-exp(-y/150.));c=mix(wb,rf,exp(-y/170.)*.72+.06);c*=1.+(n2-.5)*.16;
float hw=rr*.62+y*.2;float dx=(p.x-S.x+(n-.5)*(8.+y*.32))/hw;float co=exp(-dx*dx);float up=clamp((H+rr*1.6-S.y)/(rr*1.8),0.,1.);float gl=smoothstep(.50-.10*co,.80,n);c+=mix(G,D,.35)*co*(.10+gl*1.25)*(.3+.7*up)*exp(-y/(150.+rr*2.2))*(1.-c*.6);
c+=mix(O,D,.5)*smoothstep(.80,.93,ns(u*vec2(2.6,2.4)+vec2(T*.12,T*.5)))*.22*exp(-y/210.)*(1.-c);
c=mix(c,O+G*.3*exp(-abs(q.x)/170.)*S.w,exp(-y/2.2)*.35);c=ce(c,HELD*smoothstep(8.,26.,y));}
c=pow(max(c,0.),vec3(.4545));c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)*.03;gl_FragColor=vec4(c,1.);}`;

const NAMES = ["R", "P", "H", "T", "NT", "ST", "CL", "LC", "SH", "HELD", "S", "Z", "M", "O", "A", "W", "G", "D"];

function brush(canvas) {
  const gl = canvas.getContext?.("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"], [gl.FRAGMENT_SHADER, PAINT]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const at = Object.fromEntries(NAMES.map((name) => [name, gl.getUniformLocation(program, name)]));
  return ({ width, height, scale, time, colours, horizon, sun, clear, night, stars, clouds, glow, day }) => {
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    gl.viewport(0, 0, w, h);
    gl.uniform2f(at.R, w, h);
    gl.uniform4f(at.S, sun.x, horizon - sun.y, sun.r, glow);
    for (const [name, value] of [["P", scale], ["H", horizon], ["T", time], ["NT", night], ["ST", stars], ["CL", clouds], ["LC", clear], ["SH", Math.max(420, horizon)], ["HELD", Number(!day)]]) gl.uniform1f(at[name], value);
    ["Z", "M", "O", "A", "W", "G", "D"].forEach((name, i) => gl.uniform3fv(at[name], colours[i]));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

const TRAVEL_MS = 1600;
const ease = (t) => 1 - (1 - t) ** 3;

/**
 * Draws into `box`: plain colours at once, the living picture over them when the phone can.
 * It stops when nobody can see it: page hidden, Today closed, or the horizon scrolled away.
 */
export function createSky(box, onDay = () => {}, win = window) {
  const canvas = box.querySelector("canvas");
  const calm = win.matchMedia?.("(prefers-reduced-motion:reduce)");
  let paint = null;
  let goal = null;
  let shown = null;
  let travel = null;
  let frame = 0;
  let last = 0;
  let time = 3;
  let sharp = 1;
  let count = 0;
  let slow = 0;
  let seen = true;
  let ended = false;

  function start() {
    try {
      paint = brush(canvas);
    } catch {
      paint = null;
    }
  }
  function picture() {
    const { width, height, horizon, left, across, up, lift = 0, evening, dark, radius } = goal;
    const sky = skyFor({ evening, steps: shown, dark });
    const spot = evening ? { x: 0.66 * across, y: 0.46 * up } : sunAt(shown, across, up);
    // Where the four words stand as a list, the sun rises over the list and never behind it.
    if (!evening) spot.y += lift * Math.min(1, shown);
    return {
      ...sky, width, height, horizon, clear: goal.clear, sun: { x: left + spot.x, y: spot.y, r: radius },
      night: Number(evening), stars: evening ? 0.55 : Math.max(0, 0.5 - shown), clouds: evening ? 0.35 : 0.4, glow: !evening && shown < 1 ? 0.72 + 0.28 * shown : 0.9,
    };
  }
  function draw() {
    const now = picture();
    onDay(now.day);
    box.style.backgroundImage = cssSky(now);
    canvas.hidden = !paint;
    if (paint) paint({ ...now, time, scale: Math.min(win.devicePixelRatio || 1, 1.6) * sharp });
  }
  function step(at) {
    frame = 0;
    if (ended || !goal) return;
    const gap = Math.min(100, at - last);
    // Between moves the water only drifts, so half the frames are enough.
    if (!travel && gap < 30) {
      frame = win.requestAnimationFrame(step);
      return;
    }
    last = at;
    time += gap / 1000;
    if (travel) {
      travel.from ??= at;
      const part = Math.min(1, (at - travel.from) / TRAVEL_MS);
      shown = travel.start + (travel.end - travel.start) * ease(part);
      if (part === 1) travel = null;
    }
    draw();
    if (paint) {
      count += 1;
      if (gap > 60) slow += 1;
      if (count === 40) {
        if (slow > 16) sharp *= 0.7;
        if (sharp < 0.4) paint = null;
        count = slow = 0;
      }
    }
    wake();
  }
  function wake() {
    const moving = travel || (paint && !calm?.matches);
    if (!frame && !ended && goal && seen && !win.document.hidden && moving) frame = win.requestAnimationFrame(step);
  }
  function place(next) {
    if (ended) return;
    const jump = !goal || calm?.matches || next.evening || goal.evening;
    const moved = goal && next.steps !== goal.steps;
    goal = next;
    if (jump) {
      shown = next.steps;
      travel = null;
    } else if (moved) travel = { start: shown, end: next.steps };
    draw();
    wake();
  }
  const awake = () => {
    last = win.performance.now();
    if (goal && !win.document.hidden) draw();
    wake();
  };
  const lost = (event) => {
    event.preventDefault();
    paint = null;
    if (goal) draw();
  };
  const back = () => {
    start();
    awake();
  };
  const watch = win.IntersectionObserver ? new win.IntersectionObserver((all) => {
    seen = all[all.length - 1].isIntersecting;
    if (seen) awake();
    else if (frame) {
      win.cancelAnimationFrame(frame);
      frame = 0;
    }
  }) : null;
  watch?.observe(box);
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", back);
  win.document.addEventListener("visibilitychange", awake);
  calm?.addEventListener?.("change", awake);
  start();
  return {
    place,
    end() {
      ended = true;
      if (frame) win.cancelAnimationFrame(frame);
      watch?.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", back);
      win.document.removeEventListener("visibilitychange", awake);
      calm?.removeEventListener?.("change", awake);
    },
  };
}
