/* ============================================================================
   dots.js: one field of dots that becomes everything on the page.
   ----------------------------------------------------------------------------
   Raw WebGL2, no dependencies. Every "formation" (portrait, chip, FIFO, globe…)
   is the same number of dots with different positions. Between two sections the
   shader blends one formation into the next.

     const field = Dots.create(canvas, { count, reduce });
     await field.load({ me, grad, land });
     field.layout('wide' | 'tall');
     field.frame({ a, b, t, pa, pb, time, ... });

   Point layout (8 floats): x y z size | kind r-g-b-packed extra random
     kind 0 = the ground's ink, 1 = accent, 2 = bug, 3 = cream, 4 = own colour
   ========================================================================== */
(function (global) {
  'use strict';

  const STRIDE = 8;
  const NAMES = ['portrait', 'chip', 'field', 'coverage', 'ring', 'sheets', 'memory', 'wave', 'play', 'globe', 'grad'];

  // 32 bytes: exactly the SPI project's 32 x 8 reference memory.
  const MESSAGE = 'DHIRAJZEN: OPEN TO DV/RTL ROLES.';

  // Repeatable randomness, so every visit gets the same drawing.
  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const VERT = `#version 300 es
  precision highp float;
  layout(location=0) in vec2 corner;
  layout(location=1) in vec4 a0; layout(location=2) in vec4 a1;
  layout(location=3) in vec4 b0; layout(location=4) in vec4 b1;
  uniform vec2 uRes; uniform float uT, uTime, uDpr;
  uniform int uModeA, uModeB; uniform vec2 uP;           // local progress of A, B
  uniform vec4 uCamA, uCamB;                              // yaw pitch dist scale
  uniform vec4 uShift;                                    // A.xy B.xy, in clip space
  uniform vec3 uFgA, uFgB, uAccA, uAccB, uBug;
  uniform float uOcc[16]; uniform vec2 uPtr;              // FIFO model
  uniform vec4 uBugs[3];                                  // x y index caught
  uniform vec4 uRipple;                                   // x y age mode
  uniform vec3 uMouse;                                    // clip xy, strength
  uniform vec4 uQuiet[8];                                 // px rects the dots avoid
  uniform float uDecode;
  out vec2 vUv; out vec4 vCol; out float vPx;

  vec3 unpack(float f){ return vec3(floor(f/65536.), mod(floor(f/256.),256.), mod(f,256.))/255.; }
  float hash(float n){ return fract(sin(n*12.9898)*43758.5453); }

  // Animates one formation. p = position, s = size, k = colour kind.
  void act(int mode, float prog, inout vec3 p, inout float s, inout float k, inout float fade, float e, float r){
    if(mode==0 || mode==10){
      p.z += 0.012*sin(uTime*1.3 + p.x*5. + p.y*3.);
      if(e>0.5){ s *= 1.0 + 0.35*sin(uTime*4.); }
    } else if(mode==1){
      if(e>=0.){ float q = fract(e - uTime*0.12); float g = smoothstep(0.90,1.0,q); s *= 1.0+1.3*g; if(g>0.25) k = 1.; }
      else s *= 0.82 + 0.35*sin(uTime*0.9 + r*40.);
    } else if(mode==2){
      float w = 0.13*sin(p.x*2.6 + uTime*1.5) + 0.09*sin(p.y*3.4 - uTime*1.15 + p.x*1.3);
      s *= 0.75 + 2.6*max(w+0.10,0.);
      for(int i=0;i<3;i++){
        vec4 b = uBugs[i]; vec2 d = p.xy - b.xy; float R = length(d);
        float near = 1.-smoothstep(0.05,0.06,R);
        if(b.w>0.5){ if(R<0.055){ k=1.; s*=1.5; } }
        else if(i==0){ if(R<0.055){ float late = step(0.5,fract(uTime*0.9)); s = mix(0.004,0.0165,late); k=0.; w=0.04; } }
        else if(i==1){ if(R<0.055){ w = 0.17; s = 0.0165; } }
        else { float leak = 0.085+0.03*sin(uTime*1.4); if(R<leak){ k=2.; s*=1.15; w*=0.4; } }
      }
      p.z += w;
    } else if(mode==3){
      float on = smoothstep(e-0.03, e+0.01, prog*1.18-0.06);
      k = on>0.5 ? 1. : 0.; s *= mix(0.30,1.0+0.12*sin(uTime*2.+e*30.),on);
      p.z += (1.-on)*-0.25 + on*0.05*sin(uTime+p.x*3.);
    } else if(mode==4){
      if(e<16.){ int i=int(e+0.5); float o=uOcc[i]; s *= mix(0.26,1.05,o);
        if(abs(e-uPtr.x)<0.5 && o>0.5) k=1.;
        p.z += 0.10*o; }
      else if(e<32.){ float on = 1.-step(0.5,abs(e-16.-uPtr.x)); s*=on; k=1.; }
      else { float on = 1.-step(0.5,abs(e-32.-uPtr.y)); s*=on; }
    } else if(mode==5){
      float sheet=floor(e), line=fract(e); float pick = mod(floor(prog*6.99),7.);
      float on = 1.-step(0.5,abs(sheet-pick));
      p.x += on*0.42; p.z += on*0.10;
      float sweep = 0.30+0.12*pick/7.*4.; float hit = on*(1.-step(0.024,abs(line-sweep)));
      if(hit>0.5){ k=1.; s*=1.7; }
      s *= mix(0.62,1.05,on);
    } else if(mode==6){
      float cell=floor(e), bit=fract(e)>0.25?1.:0.; float col=floor(cell/8.);
      float scan = mod(floor(uTime*7.),40.); float at = 1.-step(0.5,abs(scan-col));
      s *= mix(0.26,1.0,bit); if(bit>0.5 && (at>0.5 || uDecode>0.5)) k=1.;
      p.z += at*0.05*(1.-uDecode);
    } else if(mode==7){
      p.x = mod(p.x - uTime*e + 3.4, 6.8) - 3.4;
    } else if(mode==8){
      p.z += 0.05*sin(uTime*1.2+p.y*4.);
    } else if(mode==9){
      if(e>=0.){ float on=smoothstep(e-0.01,e+0.01,prog*1.25-0.05); s*=on; float h=fract(e-uTime*0.35); s*=1.+0.9*smoothstep(0.93,1.,h); }
    }
    float ra = uRipple.z;
    if(uRipple.w>=0. && int(uRipple.w+0.5)==mode && ra<1.8){
      float d = abs(length(p.xy-uRipple.xy)-ra*2.2); float g = (1.-smoothstep(0.,0.16,d))*(1.-ra/1.8);
      s *= 1.+1.4*g; p.z += 0.22*g; if(g>0.35) k = 1.;
    }
  }

  vec3 place(vec3 p, vec4 cam){
    float cy=cos(cam.x), sy=sin(cam.x), cx=cos(cam.y), sx=sin(cam.y);
    p *= cam.w;
    p = vec3(cy*p.x+sy*p.z, p.y, -sy*p.x+cy*p.z);
    p = vec3(p.x, cx*p.y-sx*p.z, sx*p.y+cx*p.z);
    return p;
  }

  vec3 paint(float k, float packed, vec3 fg, vec3 acc){
    return k<0.5?fg : k<1.5?acc : k<2.5?uBug : k<3.5?vec3(0.965,0.972,0.905) : unpack(packed);
  }

  // Solid globe: whatever is behind it is hidden, the rim fades.
  float limb(vec3 v){ return v.z<0. && length(v.xy)<0.93 ? 0. : mix(0.35,1.,smoothstep(0.,0.3,v.z)); }

  void main(){
    float r = a1.w;
    vec3 pa=a0.xyz, pb=b0.xyz; float sa=a0.w, sb=b0.w, ka=a1.x, kb=b1.x, fa=1., fb=1.;
    act(uModeA,uP.x,pa,sa,ka,fa,a1.z,r); act(uModeB,uP.y,pb,sb,kb,fb,b1.z,r);
    vec3 va=place(pa,uCamA), vb=place(pb,uCamB);
    // The far side of the globe goes quiet.
    if(uModeA==9) sa *= limb(va/uCamA.w);
    if(uModeB==9) sb *= limb(vb/uCamB.w);
    float t = clamp(uT*1.55 - r*0.55, 0., 1.); t = t*t*(3.-2.*t);
    float mid = sin(3.14159*t);
    float za = uCamA.z-va.z, zb = uCamB.z-vb.z;
    // Blend in projected space, so two different cameras still meet in the middle.
    float asp = uRes.x/uRes.y;
    vec2 ca = va.xy*3./max(za,0.05)/vec2(asp,1.) + uShift.xy;
    vec2 cb = vb.xy*3./max(zb,0.05)/vec2(asp,1.) + uShift.zw;
    float ra = sa*uCamA.w*3./max(za,0.05), rb = sb*uCamB.w*3./max(zb,0.05);
    if(za<0.06) ra=0.; if(zb<0.06) rb=0.;
    vec2 c = mix(ca,cb,t); float rad = mix(ra,rb,t);
    float an = r*6.2831*3.; c += mid*0.16*(0.3+hash(r*91.))*vec2(cos(an+t*2.5)/asp, sin(an+t*2.5));
    // Dots step aside for the pointer.
    vec2 md = (c-uMouse.xy)*vec2(asp,1.); float ml=length(md);
    float push = uMouse.z*(1.-smoothstep(0.,0.24,ml)); c += normalize(md+1e-4)*push*0.075/vec2(asp,1.); rad *= 1.+push*0.45;
    // …and for the words.
    vec2 px = vec2((c.x*.5+.5)*uRes.x, (.5-c.y*.5)*uRes.y);
    float q=1.;
    for(int i=0;i<8;i++){ vec4 u=uQuiet[i]; if(u.z<=0.) continue;
      vec2 dd = abs(px-u.xy)-u.zw; float o = length(max(dd,0.))+min(max(dd.x,dd.y),0.);
      q *= smoothstep(0., 70.*uDpr, o - r*r*70.*uDpr); }
    rad *= q;
    float pr = rad*uRes.y*0.5;
    vPx = max(pr,0.5); vUv = corner*(1.+1./vPx);
    float vis = step(0.12,pr)*min(1.,pr/0.5);
    vec3 A=paint(ka,a1.y,uFgA,uAccA), B=paint(kb,b1.y,uFgB,uAccB);
    vCol = vec4(mix(A,B,t), vis*mix(fa,fb,t));
    vec2 off = corner*(vPx+1.)*2./uRes;
    gl_Position = vis<0.01 ? vec4(2.,2.,0.,1.) : vec4(c+off,0.,1.);
  }`;

  const FRAG = `#version 300 es
  precision highp float; in vec2 vUv; in vec4 vCol; in float vPx; out vec4 o;
  void main(){ float d=length(vUv); float a=1.-smoothstep(1.-1./vPx,1.+1./vPx,d); a*=vCol.a; if(a<.004) discard; o=vec4(vCol.rgb*a,a); }`;

  // A flat cut-out of the portrait in the ground colour. It sits behind the
  // dots and in front of the big name, so the name passes behind the person.
  const MASK_V = `#version 300 es
  precision highp float; layout(location=0) in vec2 corner; uniform vec2 uRes, uHalf, uShiftM; uniform vec4 uCam; out vec2 vUv;
  void main(){ vec3 p=vec3(corner*uHalf,-0.03)*uCam.w; float cy=cos(uCam.x),sy=sin(uCam.x),cx=cos(uCam.y),sx=sin(uCam.y);
    p=vec3(cy*p.x+sy*p.z,p.y,-sy*p.x+cy*p.z); p=vec3(p.x,cx*p.y-sx*p.z,sx*p.y+cx*p.z);
    float w=max(uCam.z-p.z,0.05)/3.; vUv=vec2(corner.x*.5+.5,.5-corner.y*.5);
    gl_Position=vec4(p.xy/vec2(uRes.x/uRes.y,1.)+uShiftM*w,0.,w); }`;
  const MASK_F = `#version 300 es
  precision highp float; in vec2 vUv; uniform sampler2D uTex; uniform vec3 uCol; uniform float uA; out vec4 o;
  void main(){ float m=0.; for(int i=0;i<8;i++){ float a=float(i)*.7854; m=max(m,texture(uTex,vUv+vec2(cos(a),sin(a))*.011).a); } m=max(m,texture(uTex,vUv).a);
    m=smoothstep(.35,.65,m)*uA; o=vec4(uCol*m,m); }`;

  function program(gl, v, f) {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }

  function image(src) {
    return new Promise((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i); i.onerror = () => no(new Error('could not load ' + src));
      i.src = src;
    });
  }
  function pixels(img) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    return { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data };
  }

  /* ------------------------------------------------------------ formations --
     Each returns an array of [x, y, z, size, kind, packed, extra].          */

  function portrait(px, N, colour) {
    let inside = 0;
    for (let i = 3; i < px.d.length; i += 4) if (px.d[i] > 128) inside++;
    const step = Math.sqrt(inside / (N * 0.985));
    const nx = Math.floor(px.w / step), ny = Math.floor(px.h / step);
    const half = [px.w / px.h, 1], cell = 2 / ny, out = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const o = (i + (j % 2 ? 0.5 : 0)) * step, v = j * step;
      const k = (Math.min(px.h - 1, v | 0) * px.w + Math.min(px.w - 1, o | 0)) * 4;
      if (px.d[k + 3] < 128) continue;
      const r = px.d[k], g = px.d[k + 1], b = px.d[k + 2];
      const L = Math.pow((0.3 * r + 0.59 * g + 0.11 * b) / 255, colour ? 1 : 0.78);   // the photo was taken at night
      const x = (o / px.w * 2 - 1) * half[0], y = 1 - v / px.h * 2;
      const relief = 0.16 * L + 0.10 * Math.cos(Math.min(1, Math.abs(x)) * 1.4);
      if (colour) {
        const sat = 1.18, m = (r + g + b) / 3, c = (q) => Math.max(0, Math.min(255, Math.round((m + (q - m) * sat) * 1.12)));
        out.push([x, y, relief, cell * 0.62, 4, c(r) * 65536 + c(g) * 256 + c(b), 0]);
      } else if (L < 0.62) {
        out.push([x, y, relief, cell * 0.66 * Math.sqrt(Math.min(1, (0.62 - L) / 0.42)), 0, 0, 0]);
      } else {
        out.push([x, y, relief, cell * 0.60 * Math.sqrt(Math.min(1, (L - 0.62) / 0.24)), 3, 0, 0]);
      }
    }
    return out;
  }

  function chip(N) {
    const R = rng(7), out = [], S = 1.7;
    const blocks = [
      [-1.45, -1.45, 0.95, 1.15, 0.16], [-0.38, -1.45, 0.75, 0.55, 0.30], [0.48, -1.45, 0.97, 0.80, 0.10],
      [-0.38, -0.78, 0.75, 0.62, 0.42], [0.48, -0.52, 0.45, 0.95, 0.24], [1.04, -0.52, 0.41, 0.95, 0.18],
      [-1.45, -0.18, 0.45, 0.75, 0.34], [-0.88, -0.18, 0.38, 0.75, 0.12], [-0.38, -0.04, 0.75, 0.47, 0.22],
      [-1.45, 0.70, 1.20, 0.75, 0.20], [-0.13, 0.56, 0.50, 0.89, 0.46], [0.48, 0.56, 0.97, 0.89, 0.13]
    ];
    const at = (x, y) => blocks.findIndex((b) => x > b[0] && x < b[0] + b[2] && y > b[1] && y < b[1] + b[3]);
    const side = Math.floor(Math.sqrt(N * 0.70)), g = 2 * S / side;
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const x = -S + (i + 0.5) * g, y = -S + (j + 0.5) * g, k = at(x, y);
      if (k < 0) {
        const edge = Math.max(Math.abs(x), Math.abs(y)) > 1.56;
        out.push([x, y, 0, g * (edge ? 0.40 : 0.13), 0, 0, -1]);
      } else {
        const b = blocks[k];
        const stripe = (k % 3 === 0 ? j : k % 3 === 1 ? i : (i >> 2) + (j >> 2)) % 4;
        out.push([x, y, b[4] + (stripe === 0 ? 0.03 : 0), g * (stripe === 0 ? 0.40 : 0.21), 0, 0, -1]);
      }
    }
    // Walls, so the blocks read as buildings.
    const walls = Math.floor(N * 0.18);
    for (let i = 0; i < walls; i++) {
      const b = blocks[(R() * blocks.length) | 0], s = (R() * 4) | 0, u = Math.round(R() * 40) / 40, z = Math.round(R() * 7) / 7 * b[4];
      out.push([s < 2 ? b[0] + u * b[2] : b[0] + (s - 2) * b[2], s < 2 ? b[1] + s * b[3] : b[1] + u * b[3], z, g * 0.2, 0, 0, -1]);
    }
    // Wires, with signals running along them.
    const wires = 26, per = Math.floor((N - out.length) / wires);
    for (let w = 0; w < wires; w++) {
      const horizontal = w % 2, lane = -1.5 + (w / wires) * 3, bend = -0.8 + R() * 1.6, jog = (R() - 0.5) * 0.7, ph = R();
      for (let i = 0; i < per; i++) {
        const t = i / per, q = -S + t * 2 * S, off = q > bend ? jog : 0;
        const x = horizontal ? q : lane + off, y = horizontal ? lane + off : q;
        out.push([x, y, 0.52 + (w % 5) * 0.015, g * 0.17, 0, 0, (t * 0.9 + ph) % 1]);
      }
    }
    return out;
  }

  function field(N, tall) {
    const w = tall ? 1.7 : 5.6, h = tall ? 3.2 : 3.2, g = Math.sqrt(w * h / N), out = [];
    const nx = Math.floor(w / g), ny = Math.floor(h / g);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
      out.push([-w / 2 + (i + 0.5) * g, -h / 2 + (j + 0.5) * g, 0, g * 0.36, 0, 0, 0]);
    return out;
  }

  function coverage(N, tall) {
    const cols = tall ? 9 : 16, rows = tall ? 14 : 9, R = rng(21), out = [], pitch = tall ? 0.205 : 0.22;
    const per = Math.floor(Math.sqrt(N / (cols * rows)));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const order = Math.min(1, 0.04 + 0.62 * (c / cols) + 0.32 * R()), g = pitch * 0.78 / per;
      for (let j = 0; j < per; j++) for (let i = 0; i < per; i++)
        out.push([(c - cols / 2 + 0.5) * pitch + (i - per / 2 + 0.5) * g, (r - rows / 2 + 0.5) * pitch + (j - per / 2 + 0.5) * g, 0, g * 0.44, 0, 0, order]);
    }
    return out;
  }

  function ring(N) {
    const out = [], slots = 16, gap = 0.045, per = Math.floor(N * 0.86 / slots);
    const r0 = 0.52, r1 = 0.88, arc = (Math.PI * 2 / slots);
    const sector = (slot, a, b, n, extra, pad) => {
      const w = (arc - pad) * (a + b) / 2, h = b - a, g = Math.sqrt(w * h / n), nr = Math.max(1, Math.round(h / g)), na = Math.max(1, Math.round(w / g));
      for (let j = 0; j < nr; j++) for (let i = 0; i < na; i++) {
        const th = Math.PI / 2 - slot * arc - pad / 2 - (i + 0.5) / na * (arc - pad), rr = a + (j + 0.5) / nr * h;
        out.push([Math.cos(th) * rr, Math.sin(th) * rr, 0, g * 0.46, 0, 0, extra]);
      }
    };
    for (let s = 0; s < slots; s++) {
      sector(s, r0, r1, per, s, gap / 0.7);
      sector(s, 0.93, 0.99, Math.floor(N * 0.0044), 16 + s, 0.10);
      sector(s, 0.41, 0.47, Math.floor(N * 0.0034), 32 + s, 0.12);
    }
    return out;
  }

  function sheets(N) {
    const R = rng(5), out = [], n = 7, lines = 26, per = Math.floor(N / n), cols = 62;
    for (let s = 0; s < n; s++) {
      const z = (s - 3) * 0.36; let count = 0;
      for (let l = 0; l < lines && count < per; l++) {
        const head = l === 0 || (l + s * 3) % 9 === 0, len = head ? 0.35 + R() * 0.2 : (l + s) % 6 === 5 ? 0.4 + R() * 0.3 : 0.94;
        let word = 2 + R() * 7, run = 0;
        for (let i = 0; i < cols * len; i++) {
          if (++run > word) { run = 0; word = 2 + R() * 7; continue; }
          for (let k = 0; k < (head ? 3 : 2); k++)
            out.push([-0.62 + i / cols * 1.24, 0.84 - l / lines * 1.68 - k * 0.018, z, 0.0085, 0, 0, s + (l + 0.5) / lines]), count++;
        }
      }
      for (let i = 0; i < 520; i++) {
        const u = i / 520 * 4, e = u | 0, f = u - e, X = 0.72, Y = 0.95;
        out.push([e === 0 ? -X + f * 2 * X : e === 1 ? X : e === 2 ? X - f * 2 * X : -X, e === 0 ? Y : e === 1 ? Y - f * 2 * Y : e === 2 ? -Y : -Y + f * 2 * Y, z, 0.006, 0, 0, s + 0.995]);
      }
    }
    return out;
  }

  function memory(N, tall) {
    const out = [], per = Math.floor(Math.sqrt(N / 256)), banks = tall ? 2 : 1, cols = 32 / banks, cell = tall ? 0.105 : 0.098, g = cell * 0.76 / per;
    for (let c = 0; c < 32; c++) for (let b = 0; b < 8; b++) {
      const bit = (MESSAGE.charCodeAt(c) >> (7 - b)) & 1, bank = Math.floor(c / cols), col = c % cols;
      const x = (col - cols / 2 + 0.5) * cell, y = (3.5 - b) * cell + ((banks - 1) / 2 - bank) * cell * 9.1;
      for (let j = 0; j < per; j++) for (let i = 0; i < per; i++)
        out.push([x + (i - per / 2 + 0.5) * g, y + (j - per / 2 + 0.5) * g, 0, g * 0.48, 0, 0, c * 8 + b + bit * 0.5]);
    }
    return out;
  }

  function wave(N) {
    const R = rng(11), out = [], rows = 13, per = Math.floor(N / rows);
    for (let r = 0; r < rows; r++) {
      const y = 1.02 - r * 0.17, amp = 0.05, clock = r % 4 === 0, unit = clock ? 0.17 * (1 + (r % 3)) : 0.17;
      const levels = []; let v = 0;
      const cells = Math.round(6.8 / unit);
      for (let i = 0; i < cells; i++) { v = clock ? i % 2 : (R() > 0.55 ? 1 - v : v); levels.push(v); }
      if (clock && cells % 2) levels[cells - 1] = 0;
      const speed = 0.10 + (r % 4) * 0.035, kind = r === 3 ? 1 : 0;
      for (let i = 0; i < per; i++) {
        const edge = i % 5 === 0, u = i / per * cells, c = Math.min(cells - 1, u | 0);
        const prev = levels[(c + cells - 1) % cells], cur = levels[c];
        const x = edge ? c * unit : u * unit, yy = edge ? (prev === cur ? cur : R()) : cur;
        out.push([x - 3.4, y + (yy - 0.5) * 2 * amp + (i % 2) * 0.008, 0, 0.0058, kind, 0, speed]);
      }
    }
    return out;
  }

  function play(N) {
    const out = [], g = Math.sqrt(1.75 * 1.55 * 0.5 / (N * 0.95));
    for (let y = -0.88; y < 0.88; y += g) for (let x = -0.78; x < 0.98; x += g) {
      const lim = (0.95 - x) / 1.68 * 0.86;
      if (Math.abs(y) < lim && x > -0.73) out.push([x, y, 0, g * (0.30 + 0.24 * (x + 0.73) / 1.7), 0, 0, 0]);
    }
    return out;
  }

  const DEG = Math.PI / 180;
  const sph = (lat, lon, r) => [Math.cos(lat * DEG) * Math.sin(lon * DEG) * r, Math.sin(lat * DEG) * r, Math.cos(lat * DEG) * Math.cos(lon * DEG) * r];
  const CHENNAI = [13.08, 80.27], NYC = [40.71, -74.0], READING = [40.34, -75.93];

  function globe(px, N) {
    const out = [], Rr = 0.92, golden = Math.PI * (3 - Math.sqrt(5)), M = Math.floor(N * 0.88);
    for (let i = 0; i < M; i++) {
      const y = 1 - (i + 0.5) / M * 2, th = golden * i, lat = Math.asin(y) / DEG, lon = ((th / DEG) % 360 + 360) % 360 - 180;
      const land = px.d[(Math.min(179, (90 - lat) | 0) * 360 + Math.min(359, (lon + 180) | 0)) * 4] > 128;
      const p = sph(lat, lon, Rr);
      out.push([p[0], p[1], p[2], land ? 0.0092 : 0.0021, 0, 0, -1]);
    }
    const a = sph(...CHENNAI, 1), b = sph(...NYC, 1), om = Math.acos(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]), K = Math.floor(N * 0.05);
    for (let i = 0; i < K; i++) {
      const t = i / (K - 1), s1 = Math.sin((1 - t) * om) / Math.sin(om), s2 = Math.sin(t * om) / Math.sin(om), h = Rr * (1.012 + 0.26 * Math.sin(Math.PI * t));
      out.push([(a[0] * s1 + b[0] * s2) * h, (a[1] * s1 + b[1] * s2) * h, (a[2] * s1 + b[2] * s2) * h, 0.0085, 1, 0, 0.06 + t * 0.62]);
    }
    [[CHENNAI, 0.02, 0.05], [NYC, 0.70, 0.05], [READING, 0.92, 0.03]].forEach(([c, e, size]) => {
      for (let i = 0; i < 160; i++) {
        const q = Math.sqrt(i / 160) * size / DEG, an = i * golden, p = sph(c[0] + Math.sin(an) * q, c[1] + Math.cos(an) * q / Math.cos(c[0] * DEG), Rr * 1.02);
        out.push([p[0], p[1], p[2], 0.007, 1, 0, e]);
      }
    });
    return out;
  }

  /* Every formation is filed left to right, then bottom to top, so a dot's
     neighbours stay its neighbours and a morph reads as one cloth moving. */
  function pack(points, N) {
    const R = rng(99), rows = points.length;
    const idx = [...points.keys()];
    let pick = idx;
    if (rows > N) { pick = []; for (let i = 0; i < N; i++) pick.push(idx[Math.floor(i * rows / N)]); }
    const bands = 90; let lo = Infinity, hi = -Infinity;
    pick.forEach((i) => { lo = Math.min(lo, points[i][0]); hi = Math.max(hi, points[i][0]); });
    const list = pick.map((i) => points[i]);
    while (list.length < N) { const s = points[(R() * rows) | 0].slice(); s[3] = 0; list.push(s); }
    const key = (p) => Math.floor((p[0] - lo) / (hi - lo + 1e-6) * bands) * 10 + p[1];
    list.sort((a, b) => key(a) - key(b));
    const out = new Float32Array(N * STRIDE);
    list.forEach((p, i) => { out.set(p, i * STRIDE); out[i * STRIDE + 7] = R(); });
    return out;
  }

  function create(canvas, { count }) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) return null;
    const N = count, main = program(gl, VERT, FRAG), mask = program(gl, MASK_V, MASK_F);
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const buffers = {}, images = {}; let tex = null, half = [1, 1];

    const upload = (name, points) => {
      buffers[name] = buffers[name] || gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
      gl.bufferData(gl.ARRAY_BUFFER, pack(points, N), gl.STATIC_DRAW);
    };

    async function load(src) {
      const [me, grad, land] = await Promise.all([image(src.me), image(src.grad), image(src.land)]);
      images.me = pixels(me); images.grad = pixels(grad); images.land = pixels(land);
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, me);
      [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((f) => gl.texParameteri(gl.TEXTURE_2D, f, gl.LINEAR));
      [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((f) => gl.texParameteri(gl.TEXTURE_2D, f, gl.CLAMP_TO_EDGE));
      half = [images.me.w / images.me.h, 1];
      const mine = portrait(images.me, N, false);
      // The one wrong dot: his ear stud, in bug red.
      const spot = [0.267, 0.241];
      mine.forEach((p) => { if (Math.hypot(p[0] - spot[0], p[1] - spot[1]) < 0.015) { p[4] = 2; p[3] = 0.009; p[6] = 1; p[2] += 0.04; } });
      upload('portrait', mine);
      upload('chip', chip(N)); upload('ring', ring(N)); upload('sheets', sheets(N));
      upload('wave', wave(N)); upload('play', play(N)); upload('globe', globe(images.land, N));
      upload('grad', portrait(images.grad, N, true));
    }

    function layout(shape) {
      const tall = shape === 'tall';
      upload('field', field(N, tall)); upload('coverage', coverage(N, tall)); upload('memory', memory(N, tall));
    }

    function resize(w, h, dpr) {
      const W = Math.round(w * dpr), H = Math.round(h * dpr);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      gl.viewport(0, 0, W, H);
    }

    const attrib = (buffer, first) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      [0, 1].forEach((k) => {
        gl.enableVertexAttribArray(first + k);
        gl.vertexAttribPointer(first + k, 4, gl.FLOAT, false, STRIDE * 4, k * 16);
        gl.vertexAttribDivisor(first + k, 1);
      });
    };

    function frame(s) {
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      const res = [canvas.width, canvas.height];
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(0, 0);

      if (s.a === 'portrait' && s.maskAlpha > 0.01) {
        for (let k = 1; k < 5; k++) gl.disableVertexAttribArray(k);
        gl.useProgram(mask.p); gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform2fv(mask.u.uRes, res); gl.uniform2fv(mask.u.uHalf, half);
        gl.uniform2f(mask.u.uShiftM, s.shift[0], s.shift[1]); gl.uniform4fv(mask.u.uCam, s.camA);
        gl.uniform3fv(mask.u.uCol, s.maskColour); gl.uniform1f(mask.u.uA, s.maskAlpha);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      const u = main.u;
      gl.useProgram(main.p);
      attrib(buffers[s.a], 1); attrib(buffers[s.b], 3);
      gl.uniform2fv(u.uRes, res); gl.uniform1f(u.uT, s.t); gl.uniform1f(u.uTime, s.time); gl.uniform1f(u.uDpr, s.dpr);
      gl.uniform1i(u.uModeA, NAMES.indexOf(s.a)); gl.uniform1i(u.uModeB, NAMES.indexOf(s.b));
      gl.uniform2f(u.uP, s.pa, s.pb); gl.uniform4fv(u.uCamA, s.camA); gl.uniform4fv(u.uCamB, s.camB); gl.uniform4fv(u.uShift, s.shift);
      gl.uniform3fv(u.uFgA, s.fgA); gl.uniform3fv(u.uFgB, s.fgB); gl.uniform3fv(u.uAccA, s.accA); gl.uniform3fv(u.uAccB, s.accB); gl.uniform3fv(u.uBug, s.bug);
      gl.uniform1fv(u.uOcc, s.occ); gl.uniform2fv(u.uPtr, s.ptr); gl.uniform4fv(u.uBugs, s.bugs); gl.uniform4fv(u.uRipple, s.ripple);
      gl.uniform3fv(u.uMouse, s.mouse); gl.uniform4fv(u.uQuiet, s.quiet); gl.uniform1f(u.uDecode, s.decode);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N);
    }

    return { load, layout, resize, frame, gl };
  }

  /* The same maths as the shader's place(), for putting real buttons on dots. */
  function project([x, y, z], cam, shift, aspect) {
    const [yaw, pitch, dist, scale] = cam;
    x *= scale; y *= scale; z *= scale;
    const X = Math.cos(yaw) * x + Math.sin(yaw) * z, Z0 = -Math.sin(yaw) * x + Math.cos(yaw) * z;
    const Y = Math.cos(pitch) * y - Math.sin(pitch) * Z0, Z = Math.sin(pitch) * y + Math.cos(pitch) * Z0;
    const w = 3 / Math.max(dist - Z, 0.05);
    return [X * w / aspect + shift[0], Y * w + shift[1]];
  }

  global.Dots = { create, project, MESSAGE };
})(window);
