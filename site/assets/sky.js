// sky.js: the living sky. Draws the forecast itself: real cloud layers, haze and light, at any sun elevation.
// One WebGL fragment shader. No libraries. createSky(canvas) returns null when WebGL is missing (CSS gradient fallback).

const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uTime, uEl, uHor, uGlow, uHaze, uLand, uScale, uWave, uLife, uText;
uniform vec2 uSun; uniform vec3 uCl; uniform vec3 uC0, uC1, uC2, uC3, uLitH, uLitM, uLitL, uShade, uSunC;
uniform sampler2D uN;

float tx(vec2 p){ return texture2D(uN, p).r; }
float fbm(vec2 p){
  float v=.5*tx(p); p=p*2.03+.17; v+=.25*tx(p); p=p*2.01+.31; v+=.13*tx(p); p=p*2.05+.11; v+=.08*tx(p); v+=.04*tx(p*2.1);
  return clamp((v-.5)*2.1+.5,0.,1.);
}
float cover(float n,float c,float s){ return c<.02?0.:smoothstep(1.-c-s,1.-c+s,n*(1.-s*.5)+s*.25); }

vec3 base(float h){
  vec3 c=mix(uC0,uC1,smoothstep(0.,.16,h));
  c=mix(c,uC2,smoothstep(.1,.5,h));
  return mix(c,uC3,smoothstep(.4,1.05,h));
}

vec3 sky(vec2 q){                       // q.x: centred, in screen widths. q.y: height above the horizon 0..1
  float h=max(q.y,0.);
  vec3 c=base(h);
  vec2 d=vec2(q.x-uSun.x,(q.y-uSun.y)*1.15);
  float r=length(d*vec2(.75,1.));
  float day=smoothstep(-9.,1.,uEl);
  c+=uSunC*exp(-r*(5.5-2.*uHaze))*.42*day;
  c+=uC0*exp(-h*7.)*exp(-d.x*d.x*2.2)*.35*day;
  // sun disc
  float R=.058; vec2 sd=(q-uSun)*vec2(1.,(1.-uHor)*uRes.y*min(uRes.x/uRes.y/.5,1.9)/uRes.x); float disc=smoothstep(R,R-.004,length(sd));
  float veil=1.-.82*uCl.x; 
  vec3 withSun=mix(c,mix(uSunC*1.1+.12,vec3(1.,.96,.82),smoothstep(-1.,7.,uEl)),disc*veil);
  c=withSun+uSunC*exp(-max(length(sd)-R,0.)*26.)*.33*veil*smoothstep(-2.5,0.,uEl);
  // rays between the clouds, strongest when the sun is just above or below the horizon
  float ang=atan(d.x,max(q.y-uSun.y,-.2)+.02);
  float ray=tx(vec2(ang*.42+uTime*.0012,.37))*.65+tx(vec2(ang*1.15-uTime*.002,.71))*.35;
  float cl=max(uCl.y,uCl.x*.8);
  c+=uSunC*smoothstep(.5,.78,ray)*exp(-r*1.9)*smoothstep(.02,.16,h)*(.10+.34*cl*(1.-cl*.55))*uGlow*smoothstep(-5.,-.5,uEl)*smoothstep(11.,3.,uEl);
  // stars, late
  float st=smoothstep(-6.5,-11.,uEl)*smoothstep(.25,.8,h);
  if(st>0.){ vec2 g=floor(gl_FragCoord.xy/(3.*uScale)); float s=fract(sin(dot(g,vec2(12.9,78.2)))*43758.5); c+=step(.9985,s)*st*(.45+.35*sin(uTime*(1.5+s*3.)+s*900.));
    // now and then a shooting star
    float n=floor(uTime/11.), k=fract(uTime/11.)*9.; if(k<1.){ vec2 a=vec2(fract(n*.37)*.8-.55,.92-fract(n*.71)*.25), e=a+vec2(.42,-.16)*k; vec2 w=q-e, u=normalize(vec2(.42,-.16)); float m=clamp(dot(w,-u),0.,.13); c+=smoothstep(.004,0.,length(w+u*m))*(1.-m/.13)*(1.-k)*st*uLife; } }

  float pz=1./(h*1.25+.16);             // perspective: clouds flatten towards the horizon
  float sunward=exp(-dot(d,d)*1.5);
  float wave=uWave>0.&&uWave<1.?exp(-pow((length(d*vec2(.8,1.))-uWave*1.6)*5.,2.))*(1.-uWave)*.9:0.;    // the moment the clouds catch fire
  // high: long combed streaks
  vec2 ph=vec2(q.x*pz*.05+uTime*.00045,pz*.17);
  ph=vec2(ph.x+ph.y*.3,ph.y-ph.x*.35); float warp=tx(ph*2.3)*.035;
  float nh=fbm(ph*vec2(1.5,3.4)+warp)*.62+fbm(ph*vec2(2.2,15.)+warp*3.)*.38;
  float dh=cover(nh,uCl.z*.86,.34)*smoothstep(0.02,.14,h);
  float fine=.55+.75*tx(ph*vec2(4.,38.)+warp*5.);
  vec3 lh=mix(uShade*1.25,uLitH,clamp(uGlow*(.62+.5*sunward+wave),0.,1.))*(1.+wave*.35);
  c=mix(c,lh*(.82+.3*nh),clamp(dh*fine,0.,1.)*.8);
  // mid: ripples and puffs, lit from below
  vec2 pm=vec2(q.x*pz*.11+uTime*.0008,pz*.3)+.37;
  float nm=fbm(pm), nm2=tx(pm*vec2(5.,6.)+.2);
  float dm=cover(nm*.8+nm2*.2,uCl.y*.88,.16)*smoothstep(.03,.17,h);
  float under=clamp((nm-fbm(pm+vec2(0.,.022)))*4.2+.55,0.,1.);
  vec3 lm=mix(uShade,uLitM,clamp(uGlow*under*(.75+.55*sunward+wave),0.,1.))*(1.+wave*.35);
  c=mix(c,lm,dm*.9);
  // low: heavy banks close to the horizon, they block more than they glow
  vec2 pl=vec2(q.x*pz*.075+uTime*.0013,pz*.34)+.71;
  float nl=fbm(pl);
  float dl=cover(nl,uCl.x*.95,.1);
  float edge=smoothstep(.0,.5,dl)*(1.-smoothstep(.45,1.,dl));
  vec3 ll=mix(uShade*.72,uLitL,clamp(uGlow*(edge*1.1+.1)*(.35+sunward),0.,1.));
  c=mix(c,ll,dl*.95);
  // haze and dust sit on the horizon
  vec3 hz=mix(uC0,vec3(dot(uC0,vec3(.33))),.38);
  c=mix(c,hz,uHaze*exp(-h*4.5)*.72);
  return c;
}

// a few birds on their way home, and one small sail. Dark shapes only, never over the text
float bird(vec2 p,float s,float f){ p/=s; float w=.55+.35*sin(f); p.x=abs(p.x); return smoothstep(.16,.05,abs(p.y-p.x*w*(1.-p.x*.55)))*step(p.x,1.); }
float flock(vec2 q){
  float k=fract(uTime/34.+.12); if(k>.62) return 0.;
  float x=mix(-.85,.85,k/.62), m=0.;
  for(int i=0;i<6;i++){ float f=float(i); vec2 o=vec2(-abs(f-2.)*.045-mod(f,2.)*.012,(f-2.)*.021+.006*sin(uTime*.7+f)); m=max(m,bird(q-vec2(x,.47+.05*sin(k*5.))-o,.0125+.002*mod(f,3.),uTime*(6.5+f*.4)+f*1.7)); }
  return m;
}
float sail(vec2 p){ p.y-=.002*sin(uTime*1.1); float hull=step(abs(p.x),.026-.5*max(0.,.005-p.y))*step(0.,p.y)*step(p.y,.0085); float a=step(.011,p.y)*step(p.y,.075)*step(.0015,p.x)*step(p.x,.026*(1.-(p.y-.011)/.064)); float b=step(.014,p.y)*step(p.y,.06)*step(p.x,-.0015)*step(-.017*(1.-(p.y-.014)/.046),p.x); return max(hull,max(a,b)); }

// a town on the horizon: x in screen widths, y in screen heights above its ground. Returns (building, lit window)
float rnd(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
vec2 town(float x,float y,float s,float tall,float seed){
  float i=floor(x*s), f=fract(x*s), a=rnd(vec2(i,seed)), b=rnd(vec2(i,seed+7.));
  float hill=.35+.65*exp(-pow((x-.17)*2.6,2.))+.3*exp(-pow((x+.33)*5.,2.));
  float h=tall*hill*(.28+.72*a*a), in1=step(.04+.1*b,f)*step(f,.97-.1*a);
  float mast=step(.86,b)*step(abs(f-.5),.03)*step(y,h+tall*.16);
  float body=max(in1*step(y,h),mast);
  vec2 g=vec2(floor(f*5.),floor(y/tall*22.)), c=vec2(fract(f*5.),fract(y/tall*22.));
  float w=step(.25,c.x)*step(c.x,.75)*step(.3,c.y)*step(c.y,.75)*step(.6,rnd(g+vec2(i*3.7,seed)))*in1*step(y,h*.93)*step(0.,y);
  return vec2(body,w);
}
float ridge(float x,float s,float o){ return tx(vec2(x*s+o,o*.37))*.7+tx(vec2(x*s*3.1+o,o))*.22+tx(vec2(x*s*9.+o,o*.7))*.08; }

void main(){
  vec2 uv=gl_FragCoord.xy/uRes; float asp=uRes.x/uRes.y;
  float w=min(asp/.5,1.9);              // wide screens show more sky instead of stretching it
  vec2 q=vec2((uv.x-.5)*w,(uv.y-uHor)/(1.-uHor));
  vec3 c;
  if(uLand<.5){
    if(uv.y>=uHor){ c=sky(q); if(uLife>0.){ float bx=mix(-.62,.62,fract(uTime/260.+.16)); vec2 sp=vec2(q.x-bx,q.y*(1.-uHor)*uRes.y/uRes.x*w); c=mix(c,uC3*.3,sail(sp)*.88*uLife); } }
    else{
      float z=(uHor-uv.y)/uHor;         // 0 at the horizon, 1 at the feet
      float k=1./(z*9.+.22);
      float t=uTime*.018;
      float wv=tx(vec2(q.x*k*.16+t*.35,k*1.1-t))-.5, wv2=tx(vec2(q.x*k*.5-t*.4,k*2.9-t*1.7))-.5;
      vec2 rq=vec2(q.x+(wv*.13+wv2*.05)*(.25+z),z*.62+abs(wv)*.24+abs(wv2)*.07);
      vec3 mirror=sky(rq), deep=uC3*.2+vec3(.010,.016,.036);
      c=mirror*mix(.86,.5,smoothstep(0.,.3,z));
      c=mix(c,deep+mirror*.10*(1.-z),smoothstep(.02,.36,z)*.96);
      float crest=smoothstep(.6,.86,.5+wv*.55+wv2*.6);                 // the light still catches a few crests down there
      c+=mix(uC0,uC1,.5)*crest*(.05+.13*exp(-z*3.5));
      float gx=(q.x-uSun.x)/(.045+z*.2+uHaze*.03);
      float g=exp(-gx*gx)*smoothstep(.5,.72,.5+wv*.75+wv2*.85+.08);
      c+=uSunC*g*exp(-z*2.6)*smoothstep(-5.5,1.5,uEl)*(1.-.8*uCl.x)*.95;
      // glitter: tiny flashes inside the path of light
      vec2 gc=floor(vec2(q.x*70./(1.+z*3.),z*90.)); float gs=fract(sin(dot(gc,vec2(41.3,289.1)))*43758.5);
      c+=uSunC*step(.9,gs)*pow(.5+.5*sin(uTime*(2.+gs*5.)+gs*400.),12.)*exp(-gx*gx*.35)*smoothstep(-5.,0.,uEl)*uGlow*.55*uLife*smoothstep(.3,.02,z);
      c+=uC0*exp(-z*42.)*.16;
    }
  }else{
    c=sky(vec2(q.x,max(q.y,0.)));
    for(int i=0;i<4;i++){
      float f=float(i); float hgt=uHor+.052-.05*f+(ridge(q.x,.09+.035*f,.21+.29*f)-.5)*(.085+.02*f);
      vec3 near=uC3*.17+vec3(.012,.014,.034), far=mix(uC0*.42+uC1*.22+uC3*.08,near,min(1.,.12+.36*f));
      if(uLand>1.5&&(i==1||i==2)){                                         // a city: two rows of buildings standing on the hills
        float s=i==1?34.:15., bx=(floor((q.x+f*.23)*s)+.5)/s-f*.23, stand=uHor+.052-.05*f+(ridge(bx,.09+.035*f,.21+.29*f)-.5)*(.085+.02*f)-.014;
        vec2 t=town(q.x+f*.23,uv.y-stand,s,i==1?.08:.105,f*3.);
        float on=smoothstep(1.5,-3.5,uEl)*(.7+.3*sin(uTime*.5+rnd(floor(q.xx*40.)+f)*40.));
        c=mix(c,mix(far*.9,vec3(1.,.76,.44)*(i==1?.6:.9),t.y*on),t.x*step(stand,uv.y));
      }
      float m=smoothstep(0.,.0022,hgt-uv.y);
      c=mix(c,far+uC0*.1*exp(-(hgt-uv.y)*26.)*(1.-f*.3),m);
    }
  }
  if(uLife>0.&&uv.y>uHor){ float fl=flock(vec2(q.x,q.y)); c=mix(c,uC3*.32,fl*.85*uLife*smoothstep(-8.,-4.,uEl)); }
  c=c/(1.+max(max(c.r,max(c.g,c.b))-.92,0.)*.75);
  // words sit on the water, the hills and the top of the sky: those are never brighter than this (tests/contrast.py)
  if(uText>0.){ float lum=max(dot(c,vec3(.3,.55,.15)),.001);
    c*=mix(1.,min(1.,.27/lum),smoothstep(uText+.055,uText-.005,uv.y))*mix(1.,min(1.,.36/lum),smoothstep(.74,.94,uv.y)); }
  float gr=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+uTime*.01)*43758.5453)-.5;
  gl_FragColor=vec4(c+gr*.016,1.);
}`;

// palette keyframes by sun elevation: horizon, low, mid, top, lit cloud, shaded cloud, sun
const K = [
  [14, 'e9dcc0', 'c3d2dc', '7fabd3', '3d73b4', 'fff6e6', '9aa7ba', 'fff2cf'],
  [6, 'ffd58c', 'f3cda2', '8fabca', '436ca6', 'ffeac6', '8f97ab', 'ffe39a'],
  [2, 'ffb35c', 'f7ab7c', '9a97b6', '42598f', 'ffca86', '7d7f98', 'ffc65e'],
  [0, 'ff8f3f', 'f08563', '91769f', '38477f', 'ffa04f', '686681', 'ff9d3a'],
  [-2, 'ff7030', 'e2645f', '7c5c93', '2b376d', 'ff7240', '504e6d', 'ff7a2c'],
  [-4, 'f2532f', 'bd4a63', '5b477f', '1f2958', 'f7455a', '3c3b59', 'f5502c'],
  [-6, 'c9432f', '823b5d', '3d3566', '151c42', 'b5355f', '2b2b47', 'c23c30'],
  [-9, '6d2f3c', '3f2a4a', '1f2042', '0b1029', '4a274c', '191b33', '5a2530'],
  [-14, '1d1a30', '141631', '0c1027', '060918', '16172c', '0f1125', '120d18'],
].map(([e, ...c]) => [e, c.map(h => [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16) / 255))]);

export function palette(el) {
  let i = 0;
  while (i < K.length - 2 && el < K[i + 1][0]) i++;
  const [a, b] = [K[i], K[i + 1]], t = Math.min(1, Math.max(0, (a[0] - el) / (a[0] - b[0])));
  return a[1].map((c, n) => c.map((v, j) => v + (b[1][n][j] - v) * t));
}
export const css = c => `rgb(${c.map(v => Math.round(v * 255)).join(' ')})`;

// lower layers lose the light first: the shadow of the earth climbs up through them
const ramp = (el, from, to) => Math.min(1, Math.max(0, (el - to) / (from - to)));
const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function noiseTexture(gl) {
  // tileable smooth value noise, seeded so that every phone draws the same evening
  const S = 256, G = 32, d = new Uint8Array(S * S);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const g = Array.from({ length: G * G }, rnd), f = t => t * t * (3 - 2 * t);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S * G, v = y / S * G, i = u | 0, j = v | 0, a = f(u - i), b = f(v - j);
    const at = (m, n) => g[(n % G) * G + (m % G)];
    d[y * S + x] = 255 * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
  }
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, S, S, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, d);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
}

export function createSky(canvas, { preserve = false } = {}) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, preserveDrawingBuffer: preserve, powerPreference: 'low-power' });
  if (!gl) return null;
  let U;
  function init() {
    const pr = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const sh = gl.createShader(t); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(pr, sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) { console.warn(gl.getShaderInfoLog(sh)); return false; }
    }
    gl.linkProgram(pr); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    noiseTexture(gl);
    U = new Proxy({}, { get: (o, k) => k in o ? o[k] : (o[k] = gl.getUniformLocation(pr, k)) });
    return true;
  }
  if (!init()) return null;
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', init);

  return {
    /** s: { el, sunX, low, mid, high (0..1), glow (0..1), haze (0..1), land (0 sea, 1 hills, 2 city), horizon (0..1 from bottom), text (0..1: words start below this height), time (s), wave (0..1, once), life (birds, sail, glitter) } */
    draw(s) {
      if (gl.isContextLost()) return;
      const { width: w, height: h } = canvas, P = palette(s.el), lit = P[4], shade = P[5];
      const grey = 1 - s.glow;                        // blocked light: the whole evening turns flatter and greyer
      const dull = (c, k) => { const l = c[0] * .35 + c[1] * .45 + c[2] * .2; return mixc(c, [l * .92, l * .96, l * 1.06], k); };
      gl.viewport(0, 0, w, h);
      gl.uniform2f(U.uRes, w, h);
      const f = (n, v) => gl.uniform1f(U[n], v), v3 = (n, v) => gl.uniform3f(U[n], ...v);
      f('uTime', s.time || 0); f('uEl', s.el); f('uHor', s.horizon); f('uGlow', s.glow); f('uHaze', s.haze); f('uLand', +s.land || 0); f('uText', s.text ?? 0); f('uWave', s.wave || 0); f('uLife', s.life ?? 0);
      f('uScale', w / 390);
      gl.uniform2f(U.uSun, s.sunX, s.el * .047 + .012);
      gl.uniform3f(U.uCl, s.low, s.mid, s.high);
      const block = Math.min(.8, grey * .35 + s.low * .45);
      v3('uC0', dull(P[0], block)); v3('uC1', dull(P[1], block)); v3('uC2', dull(P[2], block * .7)); v3('uC3', dull(P[3], block * .5));
      v3('uLitH', mixc(shade, lit, ramp(s.el, -5, -9)));
      v3('uLitM', mixc(shade, lit, ramp(s.el, -3, -6)));
      v3('uLitL', mixc(shade, lit, ramp(s.el, -.8, -3)));
      v3('uShade', dull(shade, .3)); v3('uSunC', dull(P[6], block * .8));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
