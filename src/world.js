import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { height, fbm, noise, rng, smooth, mix, EXTENT, HILL, POND } from './terrain.js';
import { loadWorks, webScreens, phoneScreens, videoScreen, posters } from './screens.js';
import { LOGO } from './logo.js';
import { catGeometry } from './cat.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const C = (h) => new THREE.Color(h);
const TOP_Y = 22.6;
const LOGO_AT = V(-9, 77.5, -40);

// Kamera durakları. "via" bir sonraki durağa giden yayın tepe noktasıdır.
const STOPS = [
  { cam: V(-14, 9, 122), look: V(-9, 19, 0), via: V(-34, 16, 66) },
  { cam: V(-20, 8.2, 35), look: V(-10.5, 10.2, 8), via: V(-22, 13, 60) },
  { cam: V(9, 7.6, 48), look: V(19, 9.2, 22), via: V(-26, 17, 88) },
  { cam: V(-56, -4.9, 27), look: V(-64.5, -4.9, 6), via: V(-74, 46, 62) },
  { cam: V(-14, 66, 12), look: V(-8.6, 67.5, -36), via: V(40, 58, 42) },
  { cam: V(18.5, 30, 9), look: V(3.2, 22.2, -20) },
];
const DAY = { sun: C('#ffe3bd'), si: 2.7, sky: C('#e0cdea'), gnd: C('#8a8a5c'), ai: 1.75, fog: C('#d9c3b4'), tint: V(1, 1, 1) };
const NIGHT = { sun: C('#8db0f0'), si: .85, sky: C('#5270b8'), gnd: C('#1d2b3a'), ai: 1.0, fog: C('#1c2b4a') };
const SUN = V(-.36, .1, -.93).normalize();
const TEAL = C('#1f9c96');

const SKY_GLSL = `
uniform sampler2D skyMap; uniform vec3 sunD; uniform float night;
vec3 skyAt(vec3 d,float lod){
  vec2 uv=vec2(atan(d.z,d.x)/6.2831853+.982,clamp(asin(clamp(d.y,0.,1.))/1.5707963,.004,.996));
  vec3 c=textureLod(skyMap,uv,lod).rgb;
  float up=smoothstep(0.,.5,d.y);
  c=pow(c,vec3(.9))*mix(vec3(1.16,.86,.66),vec3(1.2,.86,.95),up)+vec3(.03,.008,.016);
  float s=max(dot(d,sunD),0.);
  c=mix(c,c/(.62+c*.62),smoothstep(.3,.9,max(c.r,c.g)));c+=vec3(1.,.68,.38)*(pow(s,12.)*.09+pow(s,90.)*.26+pow(s,600.)*.5);
  vec3 n=c*vec3(.07,.11,.24)+vec3(.004,.01,.03);
  n+=vec3(.55,.68,1.)*(pow(s,40.)*.1);
  return mix(c,n,night);
}`;

async function textures(names) {
  const L = new THREE.TextureLoader();
  return Promise.all(names.map(([n, wrap, srgb]) => L.loadAsync(`/dunya/${n}.webp`).then((t) => {
    t.wrapS = t.wrapT = wrap; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  })));
}
// Döşenebilir dalga dokusu: rg = eğim, b = yükseklik
function waveTexture() {
  const N = 256, R = rng(3), h = new Float32Array(N * N), gx = new Float32Array(N * N), gy = new Float32Array(N * N), W = [];
  for (let i = 0; i < 34; i++) { const f = 2 + R() * R() * 24, a = (R() - .5) * 2.6 + .5; W.push([Math.round(Math.cos(a) * f), Math.round(Math.sin(a) * f), R() * 6.283, 1 / (2 + f)]); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = y * N + x; for (const [a, b, p, m] of W) { const t = (a * x + b * y) / N * 6.2832 + p, c = Math.cos(t); h[k] += Math.sin(t) * m; gx[k] += c * a * m; gy[k] += c * b * m; } }
  const d = new Uint8Array(N * N * 4), q = (v, s) => Math.max(0, Math.min(255, 127.5 + v * s));
  for (let k = 0; k < N * N; k++) { d[k * 4] = q(gx[k], 24); d[k * 4 + 1] = q(gy[k], 24); d[k * 4 + 2] = q(h[k], 95); d[k * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
function mistTexture() {
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), im = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const r = Math.hypot(x / N - .5, (y / N - .5) * 1.25) * 2, k = (y * N + x) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = 255; im.data[k + 3] = 255 * smooth(1, .1, r) * smooth(.18, .62, fbm(x * .045, y * .06)); }
  g.putImageData(im, 0, 0); return new THREE.CanvasTexture(c);
}
function paint(geo, color, top) {
  if (geo.index) geo = geo.toNonIndexed();
  const p = geo.attributes.position, a = new Float32Array(p.count * 3), c = C(color), t = top && C(top), m = new THREE.Color();
  geo.computeBoundingBox(); const { min, max } = geo.boundingBox;
  for (let i = 0; i < p.count; i++) { m.copy(c); if (t) m.lerp(t, (p.getY(i) - min.y) / (max.y - min.y)); m.toArray(a, i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); geo.deleteAttribute('uv'); return geo;
}
const at = (g, x = 0, y = 0, z = 0) => g.translate(x, y, z);

export async function startWorld(canvas, getProgress, isCovered = () => false) {
  const small = matchMedia('(max-width:760px), (pointer:coarse)').matches, Q = small ? .4 : 1;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  let dpr = Math.min(devicePixelRatio || 1, 1.5);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const [[skyMap, grassT, sandT, rockT], gltf, works] = await Promise.all([
    textures([['gok', THREE.RepeatWrapping, true], ['cimen', THREE.RepeatWrapping, true], ['kum', THREE.RepeatWrapping, true], ['kaya', THREE.MirroredRepeatWrapping, true]]),
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/dunya/ada.glb'),
    loadWorks(),
    document.fonts.load('800 60px "Outfit Variable"').catch(() => {}),
  ]);
  const waves = waveTexture();
  const time = { value: 0 };
  const U = { skyMap: { value: skyMap }, sunD: { value: SUN.clone() }, night: { value: 0 }, time, waves: { value: waves }, fogC: { value: C('#fff') }, under: { value: 0 } };

  const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xffffff, 60, 520);
  const camera = new THREE.PerspectiveCamera(42, 1, .3, 1200);
  const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(-58, 62, 40); sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 5, far: 200 }); sun.shadow.bias = -.0008; sun.shadow.normalBias = .12;
  const amb = new THREE.HemisphereLight(0xffffff, 0xffffff, 1); scene.add(sun, amb);
  const R = rng(7);
  const add = (geo, mat, parent = scene, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };

  // --- Modeller: her biri [{geo, mat}] olarak, ölçeği uygulanmış halde
  const M = {}; gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    let root = o; while (root.parent !== gltf.scene) root = root.parent;
    const geo = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) { const s = o.geometry.attributes[k], f = new Float32Array(s.count * s.itemSize); for (let i = 0; i < s.count; i++) for (let j = 0; j < s.itemSize; j++) f[i * s.itemSize + j] = s.getComponent(i, j); geo.setAttribute(k, new THREE.BufferAttribute(f, s.itemSize)); }
    geo.setIndex(o.geometry.index); geo.applyMatrix4(o.matrixWorld);
    const s = o.material, leaf = s.alphaTest > 0;
    const mat = new THREE.MeshLambertMaterial({ map: s.map, normalMap: s.normalMap, alphaTest: leaf ? .4 : 0, side: leaf ? THREE.DoubleSide : THREE.FrontSide });
    if (leaf) { mat.color.set(s.name === 'yaprak' ? '#d8f07c' : '#cfe59a'); mat.emissive.set('#33400f'); mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;'); }; }
    else if (s.normalMap) mat.color.set('#fff3f0');
    (M[root.name] ??= []).push({ geo, mat });
  });
  const O = new THREE.Object3D();
  function put(name, list, parent = scene) { // list: [x,y,z, ry, s | [sx,sy,sz], rx]
    for (const { geo, mat } of M[name]) {
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([x, y, z, ry = 0, s = 1, rx = 0], i) => { O.position.set(x, y, z); O.rotation.set(rx, ry, 0, 'YXZ'); Array.isArray(s) ? O.scale.set(...s) : O.scale.setScalar(s); O.updateMatrix(); m.setMatrixAt(i, O.matrix); });
      m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); parent.add(m);
    }
  }

  // --- Zemin: çimen, kum ve kaya eğime göre karışır; su altında ışık oyunları
  const tri = `vec3 tri(sampler2D t,vec3 p,vec3 n,float s){vec3 w=pow(abs(n),vec3(4.));w/=w.x+w.y+w.z;return texture2D(t,p.zy*s).rgb*w.x+texture2D(t,p.xz*s).rgb*w.y+texture2D(t,p.xy*s).rgb*w.z;}`;
  function groundMat(island) {
    const m = new THREE.MeshLambertMaterial({ color: '#fff' });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { gT: { value: grassT }, sT: { value: sandT }, rT: { value: rockT }, waves: U.waves, time });
      s.vertexShader = 'varying vec3 vP,vNo;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;vNo=normal;');
      s.fragmentShader = `varying vec3 vP,vNo;uniform sampler2D gT,sT,rT,waves;uniform float time;${tri}\n` + s.fragmentShader.replace('#include <map_fragment>', `
        vec3 N0=normalize(vNo);vec3 big=texture2D(waves,vP.xz*.011).rgb;float bn=big.b;
        vec3 rock=tri(rT,vP,N0,.16)*mix(1.,tri(rT,vP,N0,.041).g*4.,.6)*vec3(1.42,1.3,1.52);
        float gt=dot(texture2D(gT,vP.xz*.22).rgb,vec3(.33));
        vec3 grass=mix(vec3(.13,.27,.035),vec3(.27,.44,.07),bn)*(.55+gt*3.2);
        ${island ? `vec3 sand=texture2D(sT,vP.xz*.12).rgb*vec3(1.75,1.5,1.25);
        float sm=smoothstep(2.3,1.3,vP.y+(bn-.5)*1.4);
        float rk=smoothstep(.80,.66,N0.y+(bn-.5)*.12)*(1.-sm);
        vec3 col=mix(mix(grass,rock,rk),sand,sm);
        col*=mix(1.,.62,smoothstep(.35,-.1,vP.y));
        float cz=texture2D(waves,vP.xz*.05+time*.012).b,cw=texture2D(waves,vP.zx*.06-time*.014).b;
        float ca=pow(1.-abs(cz+cw-1.),12.);col+=ca*vec3(.5,.7,.6)*smoothstep(-1.,-3.,vP.y)*.55;`
        : `vec3 col=mix(rock,grass*1.1,smoothstep(.45,.75,N0.y));`}
        diffuseColor.rgb=col;`);
    };
    m.customProgramCacheKey = () => 'g' + island; return m;
  }
  const rockMat = groundMat(false);
  {
    const seg = small ? 130 : 210, g = new THREE.PlaneGeometry(EXTENT, EXTENT, seg, seg).rotateX(-Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
    g.computeVertexNormals(); add(g, groundMat(true), scene, true);
  }

  // --- Gökyüzü
  const dome = add(new THREE.SphereGeometry(900, 40, 24), new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `${SKY_GLSL} varying vec3 d;float h3(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);}
      void main(){vec3 n=normalize(d);vec3 c=skyAt(n,0.);float s=dot(n,sunD);
      c=mix(c,mix(vec3(1.,.97,.88),vec3(.86,.92,1.),night),smoothstep(mix(.9986,.9994,night),mix(.9992,.9996,night),s));
      vec3 g=n*170.;float st=step(.9962,h3(floor(g)))*smoothstep(.38,0.,length(fract(g)-.5));c+=st*night*smoothstep(.03,.3,n.y);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
      }`,
  }), scene, false);
  dome.renderOrder = -1; dome.frustumCulled = false;

  // --- Deniz (üstten yansıma, alttan parıldayan yüzey)
  const N = 192, hd = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) hd[j * N + i] = Math.max(0, Math.min(255, (height(((i + .5) / N - .5) * EXTENT, ((j + .5) / N - .5) * EXTENT) + 9) / 14 * 255));
  const hTex = new THREE.DataTexture(hd, N, N, THREE.RedFormat); hTex.minFilter = hTex.magFilter = THREE.LinearFilter; hTex.unpackAlignment = 1; hTex.needsUpdate = true;
  const seaMat = new THREE.ShaderMaterial({
    uniforms: { ...U, hTex: { value: hTex } }, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
    fragmentShader: `${SKY_GLSL} uniform sampler2D waves,hTex;uniform float time;uniform vec3 fogC;varying vec3 w;
      void main(){vec3 v=cameraPosition-w;float dist=length(v);v/=dist;vec2 p=w.xz;
      vec3 a=texture2D(waves,p*.021+vec2(time*.006,time*.004)).rgb,b=texture2D(waves,p.yx*.053-vec2(time*.009,-time*.006)).rgb,e=texture2D(waves,p*.17+vec2(-time*.02,time*.017)).rgb;
      if(cameraPosition.y<0.){
        float r=pow(1.-abs(a.b+b.b-1.),5.)*.6+pow(1.-abs(b.b+e.b-1.),7.)*.7;
        vec3 c=mix(vec3(.02,.33,.34),vec3(.75,1.,.95),r);c*=mix(1.,.2,night);
        gl_FragColor=vec4(mix(c,fogC,smoothstep(12.,85.,dist)),1.);
      }else{
        vec2 g=(a.rg-.5)*.34+(b.rg-.5)*.26+(e.rg-.5)*.2;g/=1.+dist*.0045;
        vec3 n=normalize(vec3(g.x,1.,g.y));float fr=.03+.97*pow(1.-max(dot(n,v),0.),4.2);
        vec3 r=reflect(-v,n);r.y=abs(r.y);vec3 rc=skyAt(normalize(r),2.5);
        vec2 uv=p/${EXTENT.toFixed(1)}+.5;float h=-9.;if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.)h=texture2D(hTex,uv).r*14.-9.;h-=w.y;
        float sh=smoothstep(-6.,-.1,h);vec3 deep=mix(vec3(.028,.075,.16),vec3(.004,.012,.035),night),shal=mix(vec3(.13,.46,.47),vec3(.01,.05,.08),night);
        vec3 c=mix(mix(deep,shal,sh*.85),rc,fr*.82);
        float foam=smoothstep(.3,0.,abs(h+.5+sin(time*.7+a.b*9.)*.3))*smoothstep(.3,.6,e.b+.12);foam+=smoothstep(-.45,-.05,h)*.35;
        c=mix(c,mix(vec3(1.,.96,.93),vec3(.2,.27,.4),night),min(foam,.85));
        float sp=pow(max(dot(r,sunD),0.),260.);c+=mix(vec3(1.,.83,.55),vec3(.5,.6,.8),night)*sp*1.5;
        gl_FragColor=vec4(mix(c,skyAt(normalize(vec3(-v.x,.012,-v.z)),3.),smoothstep(190.,800.,dist)),1.);
      }
      #include <colorspace_fragment>
      }`,
  });
  add(new THREE.CircleGeometry(890, 64).rotateX(-Math.PI / 2), seaMat, scene, false);
  add(new THREE.CircleGeometry(POND.r + .9, 32).rotateX(-Math.PI / 2), seaMat, scene, false).position.set(POND.x, POND.y, POND.z);

  // --- Şelale yüzü, kayalar, ağaçlar
  const yaw = Math.atan2(HILL.fx, HILL.fz), f = V(HILL.fx, 0, HILL.fz), side = V(HILL.fz, 0, -HILL.fx);
  const face = V(HILL.x, 0, HILL.z).addScaledVector(f, 9.2);
  put('mountainside', [[face.x, 1.2, face.z, yaw, [2.25, 2.12, 1.6]]]);
  put('namaqualand_cliff_01', [
    [31, .5, -20, 1.9, [2.6, 2.7, 2.4]], [29, 1, -31, 2.7, [2.6, 2.3, 2.4]], [-6, 1.6, -38, 3.5, [3, 2.4, 2]],
    [66, -4, -26, .9, [3.4, 4, 3.4]], [70, -4, -34, 2.6, [3.6, 4, 3.6]], [60, -4, -34, -1.4, [3.2, 3.9, 3.2]], [66, -4, -38, 3.6, [3.4, 3.6, 3]],
  ]);
  const rockCap = add(new THREE.CylinderGeometry(9, 8, 2, 20, 1), rockMat); rockCap.position.set(65.5, 11.6, -32); rockCap.scale.z = 1.1;
  put('rock_face_02', [[-27, height(-27, 8) - .4, 8, .8, 2.6], [16, height(16, 6) - .5, 6, -.4, 2.8], [33, height(33, 4) - .3, 4, 1.4, 3]]);
  const g3 = (x, z, ry, s, d = .2) => [x, height(x, z) - d * (Array.isArray(s) ? s[1] : s), z, ry, s];
  put('namaqualand_boulder_03', [g3(-9.5, 7, .5, 1.5), g3(3, 6.5, 2, 1.7), g3(-6, 17, 4, 1), g3(33, 31, 1, 1.6), g3(3, 33, 3, 1.1), g3(14, -19, 1, 1.1), g3(-31, 24, 1, 1.8), g3(-60, 1, 1, 2.6), g3(-73, 8, 2, 3), g3(-55, 14, 4, 1.6), g3(-52, 21, 0, 1.3), g3(-68, 15, 3, 1.3)]);
  put('agac', [[25, height(25, 19) - .5, 19, 2.2, 7.2], [-33, height(-33, 9) - .3, 9, .4, 3.6], [17, height(17, -22) - .3, -22, 1.4, 2.6]]);
  { // kıyı taşları ve çalılar
    const moss = [[], [], [], []], bush = [[], [], []]; let n = 0;
    for (let t = 0; t < 9000 && n < 190 * (small ? .6 : 1); t++) { const x = (R() - .5) * 118, z = (R() - .5) * 118, h = height(x, z); const shore = h > -.9 && h < .9; if (!(shore || (h > 2.5 && R() < .05))) continue; if (Math.hypot(x + 20, z - 30) < 7 || Math.hypot(x - 10, z - 44) < 6) continue; moss[n++ % 4].push([x, h - .1, z, R() * 6, (shore ? .8 : .4) * (.5 + R() * R() * 1.5), R() * .5]); }
    moss.forEach((l, i) => put('moss' + i, l)); n = 0;
    const clear = [[-20, 35, 9], [-15, 21, 9], [-15, 13, 4.5], [10, 46, 9], [15, 36, 9], [20, 28, 6], [8, -14, 9.5], [16, 5, 6], [POND.x, POND.z, 6.5]];
    for (let t = 0; t < 9000 && n < (small ? 60 : 125); t++) { const x = (R() - .5) * 100, z = (R() - .5) * 100, h = height(x, z); if (h < 2.2 || clear.some(([a, b, r]) => Math.hypot(x - a, z - b) < r) || fbm(x * .07 + 3, z * .07) < .46) continue; bush[n++ % 3].push([x, h - .1, z, R() * 6, 1.3 + R() * 1.7]); }
    // duraklara çerçeve olan çalılar
    bush[0].push(g3(-22.5, 11, 1, 2.9, .03), g3(-10.4, 11.8, 3, 1.6, .03), g3(31, 34, 2, 2.4, .03)); bush[1].push(g3(-26, 19, 0, 2.8, .03), g3(4, 30, 4, 2.3, .03)); bush[2].push(g3(-8, 15.5, 2, 1.7, .03));
    bush.forEach((l, i) => put('cali' + i, l));
  }

  // --- Çimen öbekleri: bölge bölge, görüş dışındakiler hiç çizilmez
  function tufts(place, count, parent = scene, tall = 1) {
    if (!tufts.geo) {
      const P = [], K = [], r = rng(5), a = C('#3f6a14'), b = C('#a9cf4a');
      for (let i = 0; i < 10; i++) { const an = r() * 6.28, d = Math.sqrt(r()) * .48, x = Math.cos(an) * d, z = Math.sin(an) * d, t = r() * 6.28, w = .035 + r() * .03, h = .55 + r() * .5, lx = (r() - .5) * .5, lz = (r() - .5) * .5; P.push(x - Math.cos(t) * w, 0, z - Math.sin(t) * w, x + Math.cos(t) * w, 0, z + Math.sin(t) * w, x + lx, h, z + lz); K.push(...a.toArray(), ...a.toArray(), ...b.toArray()); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); tufts.geo = g;
      const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
      m.onBeforeCompile = (s) => { s.uniforms.time = time; s.vertexShader = 'uniform float time;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 gp=instanceMatrix[3].xyz;float gw=sin(time*1.5+gp.x*.3+gp.z*.22)+.5*sin(time*2.7+gp.z*.7);transformed.xz+=position.y*position.y*vec2(.13,.07)*gw;').replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal=normalMatrix*vec3(0.,1.,0.);'); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;'); };
      tufts.mat = m;
    }
    const m = new THREE.InstancedMesh(tufts.geo, tufts.mat, count), c = new THREE.Color(); let n = 0;
    for (let t = 0; t < count * 5 && n < count; t++) { const q = place(); if (!q) continue; O.position.set(...q); O.rotation.set(0, R() * 6.28, 0); O.scale.set(1.15, tall * (.55 + R() * .75), 1.15); O.updateMatrix(); m.setMatrixAt(n, O.matrix); m.setColorAt(n++, c.setRGB(.62 + R() * .5, .72 + R() * .35, .55 + R() * .3)); }
    m.count = n; m.receiveShadow = true; m.computeBoundingSphere(); parent.add(m);
  }
  const zone = (cx, cz, r) => () => { const a = R() * 6.283, d = Math.sqrt(R()) * r, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, h = height(x, z); if (h < 2.05 || Math.hypot(x - POND.x, z - POND.z) < POND.r + .6 || Math.hypot(x - HILL.x, z - HILL.z) < 4.7) return; if (Math.hypot(height(x + .7, z) - h, height(x, z + .7) - h) > .8) return; return [x, h - .04, z]; };
  for (const [x, z, r, n] of [[-18, 24, 11, 7500], [-14, 10, 11, 4500], [13, 38, 11, 7500], [25, 28, 12, 5500], [9, -10, 13, 7500], [0, 24, 13, 3500], [-30, -4, 16, 3000], [28, 4, 16, 3000], [8, -32, 15, 2000]]) tufts(zone(x, z, r), n * Q * .8 | 0);
  { // küçük çiçekler
    const g = paint(new THREE.IcosahedronGeometry(.085, 0), '#ffffff'), m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }), 700), p1 = zone(-14, 15, 13), p2 = zone(18, 33, 13); let n = 0; const cc = ['#ff5a36', '#ffb02e', '#c58cff', '#ffffff'].map(C);
    for (let t = 0; t < 4000 && n < 700; t++) { const q = (t % 2 ? p1 : p2)(); if (!q || noise(q[0] * .5, q[2] * .5) < .56) continue; O.position.set(q[0], q[1] + .45 + R() * .3, q[2]); O.rotation.set(0, 0, 0); O.scale.setScalar(.8 + R() * .8); O.updateMatrix(); m.setMatrixAt(n, O.matrix); m.setColorAt(n++, cc[noise(q[0] * .2 + 50, q[2] * .2) * 4.6 % 4 | 0]); }
    m.count = n; m.computeBoundingSphere(); scene.add(m);
  }

  // --- Yordamsal kaya: kemer, deniz sütunları ve havadaki sütunlar
  const rough = (g, amp, sc, seed) => { const p = g.attributes.position, n = g.attributes.normal, weld = new Map(), key = (i) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 100) | 0).join(), K = [];
    for (let i = 0; i < p.count; i++) { const k = K[i] = key(i), w = weld.get(k) ?? [0, 0, 0]; w[0] += n.getX(i); w[1] += n.getY(i); w[2] += n.getZ(i); weld.set(k, w); } // dikiş yerleri birlikte hareket etsin
    for (let i = 0; i < p.count; i++) { const w = weld.get(K[i]), l = Math.hypot(...w) || 1, nx = w[0] / l, ny = w[1] / l, nz = w[2] / l; const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = (fbm((x + z * .7) * sc + seed, (y * .35 + z) * sc) - .5) * 2 * amp + (noise((x - z) * sc * 3 + seed, y * sc) - .5) * amp * .6; p.setXYZ(i, x + nx * k, y + ny * k * .4, z + nz * k); } g.computeVertexNormals(); return g; };
  {
    const curve = new THREE.CatmullRomCurve3([V(-16, -8, 0), V(-15, 9, 0), V(-9, 20, 1), V(3, 21, 0), V(11, 14, 0), V(13, -8, 0)]);
    const arch = add(rough(new THREE.TubeGeometry(curve, 60, 5.4, 18), 2.6, .16, 4), rockMat, scene, false); arch.position.set(-92, 0, -190); arch.rotation.y = .2; arch.scale.setScalar(1.15);
    for (const [x, z, r, h] of [[-160, -205, 5, 31], [-176, -190, 6, 14], [-138, -230, 4, 22], [96, -210, 7, 20]]) { const s = add(rough(new THREE.CylinderGeometry(r * .7, r * 1.15, h, 22, 14), r * .32, .2, x), rockMat, scene, false); s.position.set(x, h / 2 - 4, z); }
  }
  const sky = new THREE.Group(); scene.add(sky);
  const pillarTops = [[-24, 61, -23, 4.6], [-14, 59.5, -31, 4.5], [-2.5, 60.5, -27, 4.4], [8.5, 62.5, -22, 4.6], [-37, 57, -44, 5.5], [-20, 63, -58, 6], [3, 64, -56, 6], [22, 59, -47, 5.5], [-54, 65, -60, 5], [34, 67, -66, 6], [-8, 53, -13, 2.2], [15, 53, -36, 2.4], [-32, 68, -76, 5]];
  pillarTops.forEach(([x, y, z, r], i) => {
    const H = r * 5.2, g = new THREE.CylinderGeometry(1, 1, H, 30, 26), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const t = .5 - p.getY(k) / H, w = r * (1 - .12 * t) * (.3 + .7 * smooth(1.05, .5, t + (noise(p.getX(k) / Math.hypot(p.getX(k), p.getZ(k)) * 1.6 + i * 3 + 9, p.getZ(k) / Math.hypot(p.getX(k), p.getZ(k)) * 1.6 + 9) - .5) * .3)); if (Math.hypot(p.getX(k), p.getZ(k)) > .5) { p.setX(k, p.getX(k) * w); p.setZ(k, p.getZ(k) * w); } }
    g.computeVertexNormals(); rough(g, r * .34, .85 / r + .1, i * 9);
    // tepeyi düzle: çimen ve afiş için
    for (let k = 0; k < p.count; k++) if (p.getY(k) > H / 2 - .6) p.setY(k, H / 2 + (noise(p.getX(k) + i, p.getZ(k)) - .5) * .5);
    g.computeVertexNormals();
    const m = add(g, rockMat, sky, false); m.position.set(x, y - H / 2, z);
    if (i < 8) tufts(() => { const a = R() * 6.28, d = Math.sqrt(R()) * r * .98; return [x + Math.cos(a) * d, y - .1, z + Math.sin(a) * d]; }, (i < 4 ? 520 : 300) * Q | 0, sky, 1.1);
  });
  put('cali1', [[-27, 60.9, -25, 0, 1.5], [-11.5, 59.4, -33.5, 2, 1.4], [11.5, 62.4, -24, 1, 1.6], [-22, 62.9, -57, 4, 2.6], [5, 63.9, -56, 3, 2.8], [22, 58.9, -47, 1, 2.2], [-37, 56.9, -44, 1, 2.4]], sky);
  { // sütunlar arasındaki sarmaşıklar
    const v = [], link = (a, b, s) => { const A = pillarTops[a], B = pillarTops[b], p = V(A[0], A[1] - 1.4, A[2]), q = V(B[0], B[1] - 1.4, B[2]), d = q.clone().sub(p).normalize(); p.addScaledVector(d, A[3] * .9); q.addScaledVector(d, -B[3] * .9); const m = p.clone().add(q).multiplyScalar(.5); m.y -= s; v.push(paint(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(p, m, q), 14, .09, 4), '#4a5226')); };
    link(0, 1, 3); link(0, 1, 5); link(1, 2, 3.2); link(1, 2, 5.5); link(2, 3, 3); link(2, 3, 4.6); link(4, 0, 5); link(5, 6, 5); link(3, 7, 5);
    add(mergeGeometries(v), new THREE.MeshLambertMaterial({ vertexColors: true }), sky, false);
  }

  // --- Bulut ve sis örtüleri
  const mistU = { map: { value: mistTexture() }, fogC: U.fogC, night: U.night, time };
  const mist = (list, op) => {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('o', new THREE.InstancedBufferAttribute(new Float32Array(list.flat()), 4)); g.instanceCount = list.length;
    const m = add(g, new THREE.ShaderMaterial({ uniforms: { ...mistU, op: { value: op } }, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 o;uniform float time;varying vec2 u;varying float a;void main(){float k=fract(sin(o.x*12.9+o.z*7.3)*437.5);u=position.xy*.5+.5;if(k>.5)u.x=1.-u.x;vec3 q=o.xyz+vec3(sin(time*.05+k*6.)*o.w*.12,0.,0.);vec4 m=viewMatrix*vec4(q,1.);a=smoothstep(o.w*.25,o.w*.9,-m.z);m.xy+=position.xy*o.w*vec2(1.3,.62);gl_Position=projectionMatrix*m;}`,
      fragmentShader: 'uniform sampler2D map;uniform float op,night;varying vec2 u;varying float a;void main(){vec3 c=mix(vec3(1.,.87,.85),vec3(.1,.14,.26),night);gl_FragColor=vec4(c,texture2D(map,u).a*op*a);\n#include <colorspace_fragment>\n}',
    }), scene, false); m.frustumCulled = false; m.renderOrder = 5; return m;
  };
  const cl = []; for (let i = 0; i < (small ? 22 : 40); i++) cl.push([-10 + (R() - .5) * 125, 40 + R() * 13, -12 - R() * 85, 15 + R() * 15]);
  cl.sort((a, b) => a[2] - b[2]); const clouds = mist(cl, 1);

  // --- Şelale: ışınla kayanın yüzeyi bulunur, su perdesi önünden akar
  {
    const ray = new THREE.Raycaster(), hit = []; scene.updateMatrixWorld(true); const cliff = scene.children.filter((o) => o.isInstancedMesh && o.geometry === M.mountainside[0].geo);
    const rows = 24, cols = 8, W = 4.4, top = 20.6, bot = POND.y - .1; const P = [], T = [], I = []; let far = 0;
    for (let i = 0; i <= rows; i++) { const y = mix(top, bot, i / rows); let m = -9; for (const l of [-1.6, 0, 1.6]) { ray.set(face.clone().addScaledVector(f, 30).addScaledVector(side, l).setY(y), f.clone().negate()); const q = ray.intersectObjects(cliff)[0]; if (q) m = Math.max(m, 30 - q.distance); } far = Math.max(far, Math.min(m, 6) + .25); hit.push(far); }
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { const t = i / rows, s = j / cols - .5, q = face.clone().addScaledVector(side, s * W * (1 + t * .35)).addScaledVector(f, hit[i] - Math.abs(s) * .9).setY(mix(top, bot, t)); P.push(q.x, q.y, q.z); T.push(j / cols, t); if (i < rows && j < cols) { const a = i * (cols + 1) + j; I.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I);
    const fall = add(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, side: THREE.DoubleSide, depthWrite: false,
      vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform sampler2D waves;uniform float time,night;varying vec2 u;void main(){float v=u.y*.55+u.y*u.y*.2;float a=texture2D(waves,vec2(u.x*.9,v*.35-time*.16)).b,b=texture2D(waves,vec2(u.x*2.3+.3,v*.5-time*.25)).b;float s=smoothstep(.25,.8,a*.55+b*.55);float e=smoothstep(0.,.16,u.x+(a-.5)*.14)*smoothstep(1.,.84,u.x+(b-.5)*.14);
        gl_FragColor=vec4(mix(mix(vec3(.62,.7,.84),vec3(1.),s),vec3(.2,.28,.45),night),e*mix(.55,1.,s)*smoothstep(0.,.04,u.y));\n#include <colorspace_fragment>\n}` }), scene, false); fall.renderOrder = 3;
    const b = face.clone().addScaledVector(f, far + .6); mist([[b.x, POND.y + .8, b.z, 2.6], [b.x + 1.4, POND.y + .5, b.z + .8, 2], [b.x - 1.4, POND.y + .5, b.z + .2, 2], [b.x, POND.y + 2.6, b.z, 2.2]], .6);
  }

  let bronze;
  // --- Çerçeveler
  const gold = new THREE.MeshLambertMaterial({ color: '#e2a92c', emissive: '#7a5208' }), dark = new THREE.MeshLambertMaterial({ color: '#2a211c' }), glow = [];
  const pic = (map) => { const m = new THREE.MeshBasicMaterial({ map }); glow.push(m); return m; };
  function frame(map, w, h, x, y, z, ry, { posts = false, parent = scene, b = .13 } = {}) {
    const g = new THREE.Group(), bars = [at(new THREE.BoxGeometry(w + b * 2, b, .22), 0, h / 2 + b / 2), at(new THREE.BoxGeometry(w + b * 2, b, .22), 0, -h / 2 - b / 2), at(new THREE.BoxGeometry(b, h, .22), w / 2 + b / 2), at(new THREE.BoxGeometry(b, h, .22), -w / 2 - b / 2)];
    add(mergeGeometries(bars), posts ? dark : gold, g); add(new THREE.BoxGeometry(w, h, .12), dark, g).position.z = -.03; add(new THREE.PlaneGeometry(w, h), pic(map), g, false).position.z = .05;
    if (posts) add(at(new THREE.CylinderGeometry(.1, .1, posts + 1, 8), 0, -h / 2 - posts / 2 - .5, -.05), dark, g);
    g.position.set(x, y + h / 2, z); g.rotation.y = ry; parent.add(g); return g;
  }
  const facing = (x, z, s) => Math.atan2(STOPS[s].cam.x - x, STOPS[s].cam.z - z);
  const film = videoScreen(works), filmAt = [-14.2, 13.4];
  const filmFrame = frame(film.still, 8.6, 8.6 * 9 / 16, filmAt[0], height(...filmAt) + 1.9, filmAt[1], facing(...filmAt, 1) + .1, { posts: 1.9 }), filmMat = filmFrame.children[2].material;
  { const W = webScreens(works); for (const [i, x, z, w, up, r] of [[1, 11.2, 27.5, 6.6, 2, .08], [0, 18.4, 30.5, 8, 1.5, -.06], [2, 26, 26.5, 6.6, 2, -.12]]) frame(W[i], w, w * 844 / 1200, x, height(x, z) + up, z, facing(x, z, 2) + r, { posts: up }); }
  { const P = posters(works); [[0, .06], [1, 0], [2, -.03], [3, -.05]].forEach(([i, r]) => { const [x, y, z] = pillarTops[i]; frame(P[i], 4.3, 6.45, x, y + .95, z + .6, facing(x, z, 4) + r, { parent: sky }); }); }

  // --- Tepedeki bronz kedi: logodaki kedinin heykeli, gün batımına bakar
  {
    const envScene = new THREE.Scene(); envScene.add(dome.clone()); const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(envScene, .02, 1, 1000).texture; pm.dispose();
    bronze = new THREE.MeshStandardMaterial({ color: '#b98a4e', vertexColors: true, metalness: .8, roughness: .46, envMap: env, envMapIntensity: 1.25 });
    const g = new THREE.Group(); add(catGeometry(small ? .13 : .085), bronze, g);
    const stone = add(rough(new THREE.CylinderGeometry(1.98, 2.2, 2.4, 40, 6), .09, .9, 3), new THREE.MeshLambertMaterial({ map: rockT, color: '#d9cfd0' }), g); stone.position.y = -1.2;
    g.position.set(HILL.x, TOP_Y + 2, HILL.z); g.rotation.y = facing(HILL.x, HILL.z, 5) + .12; scene.add(g);
    tufts(() => { const a = R() * 6.283, d = 2.1 + R() * 3.6; return [HILL.x + Math.cos(a) * d, height(HILL.x + Math.cos(a) * d, HILL.z + Math.sin(a) * d) - .05, HILL.z + Math.sin(a) * d]; }, 1100 * Q | 0, scene, .8);
  }

  // --- Su altı: telefonlar, balıklar, denizanaları, mercanlar
  const reef = new THREE.Group(); scene.add(reef); const fish = [], jellies = [];
  {
    const S = new THREE.Shape(), w = 1.44, h = 3.117, r = .4; S.moveTo(-w + r, -h); S.lineTo(w - r, -h); S.quadraticCurveTo(w, -h, w, -h + r); S.lineTo(w, h - r); S.quadraticCurveTo(w, h, w - r, h); S.lineTo(-w + r, h); S.quadraticCurveTo(-w, h, -w, h - r); S.lineTo(-w, -h + r); S.quadraticCurveTo(-w, -h, -w + r, -h);
    const body = at(new THREE.ExtrudeGeometry(S, { depth: .24, bevelSize: .1, bevelThickness: .08, bevelSegments: 2, curveSegments: 6 }), 0, 0, -.32), scr = new THREE.ShapeGeometry(S, 8), uv = scr.attributes.uv, p = scr.attributes.position; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 2.88 + .5, p.getY(i) / 6.234 + .5);
    phoneScreens(works).forEach((t, i) => { const [x, z, tilt] = [[-67.5, 12.5, .05], [-62, 10.5, -.04], [-57, 11.5, .06]][i], g = new THREE.Group(); add(body, new THREE.MeshLambertMaterial({ color: '#3a4047' }), g, false); add(scr, pic(t), g, false).position.z = .03; g.position.set(x, height(x, z) + 2.75, z); g.rotation.set(-.06, facing(x, z, 3), tilt, 'YXZ'); reef.add(g); });
    const coral = [], cr = rng(21), cols = ['#ff7a59', '#ffb347', '#e85d9e', '#b07cff', '#ffd9a0'];
    for (let i = 0; i < 46; i++) { const a = cr() * 6.28, d = 5 + cr() * 17, x = -61 + Math.cos(a) * d, z = 10 + Math.sin(a) * d * .85; if (Math.hypot(x + 56, z - 27) < 5 || height(x, z) > -3.5 || (z > 12 && z < 22 && x > -65 && x < -52)) continue; const y = height(x, z) - .1, c = cols[cr() * 5 | 0], k = .7 + cr() * .9;
      if (i % 3) for (let b = 0; b < 7; b++) { const L = (.7 + cr()) * k; coral.push(paint(at(new THREE.CylinderGeometry(.05 * k, .11 * k, L, 6), 0, L / 2).rotateX((cr() - .5) * 1.3).rotateZ((cr() - .5) * 1.3).translate(x, y, z), c, '#fff0df')); }
      else coral.push(paint(rough(new THREE.SphereGeometry(.75 * k, 18, 12), .12, 5, i).scale(1, .75, 1).translate(x, y + .25, z), c)); }
    const cg = mergeGeometries(coral.map((g) => (g.index ? g.toNonIndexed() : g))); add(cg, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#1a0f12' }), reef, false);
    tufts(() => { const a = R() * 6.28, d = 7 + R() * 17, x = -62 + Math.cos(a) * d, z = 6 + Math.sin(a) * d; const y = height(x, z); if (y > -4 || Math.hypot(x + 57, z - 20) < 8 || noise(x * .22, z * .22) < .5) return; return [x, y, z]; }, 620 * (small ? .5 : 1) | 0, reef, 2.6);
    const fb = new THREE.SphereGeometry(1, 14, 10).toNonIndexed(), fp = fb.attributes.position; fb.deleteAttribute('uv');
    for (let i = 0; i < fp.count; i++) { const z = fp.getZ(i), k = z < 0 ? 1 - .72 * z * z : 1 - .12 * z; fp.setXYZ(i, fp.getX(i) * .085 * k, fp.getY(i) * .185 * k, z * .46); } fb.computeVertexNormals();
    const fin = [[0, .02, -.4, 0, .23, -.72, 0, .02, -.56], [0, -.02, -.4, 0, -.02, -.56, 0, -.23, -.72], [0, .05, -.4, 0, -.05, -.4, 0, 0, -.58], [0, .16, .16, 0, .29, -.1, 0, .11, -.26], [0, -.14, .02, 0, -.25, -.16, 0, -.1, -.2]].flat(), fg0 = new THREE.BufferGeometry();
    fg0.setAttribute('position', new THREE.Float32BufferAttribute(fin, 3)); fg0.setAttribute('normal', new THREE.Float32BufferAttribute(fin.map((_, i) => i % 3 ? 0 : 1), 3));
    const fg = mergeGeometries([fb, fg0]), fq = fg.attributes.position, fc = []; for (let i = 0; i < fq.count; i++) { const v = smooth(-.12, .14, fq.getY(i)), eye = Math.hypot(fq.getY(i) - .04, fq.getZ(i) - .34) < .05 ? .15 : 1, q = mix(1.5, .5, v) * eye; fc.push(q, q, q); } fg.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
    for (const [c, n, s] of [['#d9a13a', 16, .85], ['#4f7fb0', 30, .62], ['#c9745a', 9, .8], ['#b9c6c4', 18, .95]]) { const m = new THREE.InstancedMesh(fg, new THREE.MeshLambertMaterial({ color: c, vertexColors: true, side: THREE.DoubleSide }), n); m.frustumCulled = false; const L = []; const gx = -61 + (R() - .5) * 8, gz = 6 + (R() - .5) * 8; for (let i = 0; i < n; i++) L.push({ r: 4 + R() * 9, a: R() * 1.9 + (i % 2) * 3, y: -6.6 + R() * 4.6, v: (.1 + R() * .07) * (c === '#4f7fb0' ? -1 : 1), s: s * (.8 + R() * .5), x: gx, z: gz, p: R() * 6 }); reef.add(m); fish.push([m, L]); }
    const bell = paint(new THREE.SphereGeometry(.7, 18, 8, 0, 6.2832, 0, 1.6).scale(1, .8, 1), '#ff8fc0', '#ffe0ee'), arms = []; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; arms.push(paint(at(new THREE.CylinderGeometry(.03, .012, 2 + (i % 3) * .5, 4), Math.cos(a) * .42, -1, Math.sin(a) * .42), '#ffb3d3')); }
    const jg = mergeGeometries([bell, ...arms]), jm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .62, side: THREE.DoubleSide, depthWrite: false });
    for (const [x, y, z, s] of [[-52, -2.8, 6, .9], [-69, -3, 5, 1.1], [-61, -2.4, 2, .8], [-74, -4, -2, 1.3], [-47, -3.6, 0, 1]]) { const j = new THREE.Mesh(jg, jm); j.position.set(x, y, z); j.scale.setScalar(s); j.userData = { y, p: x }; reef.add(j); jellies.push(j); }
    const beamM = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float time,night;varying vec2 u;void main(){float a=smoothstep(0.,.5,u.x)*smoothstep(1.,.5,u.x)*u.y*u.y*(.75+.25*sin(time*.6+gl_FragCoord.x*.004));gl_FragColor=vec4(vec3(.6,1.,.9)*a*.17*(1.-night*.8),1.);}' });
    for (let i = 0; i < 8; i++) { const b = add(new THREE.PlaneGeometry(1.4 + R() * 2, 11), beamM, reef, false); b.position.set(-74 + i * 4 + R() * 2, -4.6, -1 + R() * 9); b.rotation.set(0, .35, .42, 'YXZ'); b.renderOrder = 6; }
  }

  // --- Logo parçaları farklı derinliktedir, yalnızca grafik durağından bakınca birleşir
  const frags = [];
  {
    const cam = STOPS[4].cam, q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(cam, LOGO_AT, V(0, 1, 0))), W = 15.5, s = W / LOGO.width, D = cam.distanceTo(LOGO_AT), depth = { k: .74, kafa: .6, govde: .9, kuyruk: 1.12, p: 1.3, s: 1.02 };
    const pt = ([x, y]) => new THREE.Vector2((x - LOGO.width / 2) * s, (LOGO.height / 2 - y) * s), outline = (q) => { const o = new THREE.Shape(q.pts.map(pt)); if (q.hole) o.holes.push(new THREE.Path(q.hole.map(pt))); return o; };
    for (const part of LOGO.parts) {
      const g = new THREE.ExtrudeGeometry(outline(part), { depth: 1, bevelEnabled: false }).translate(0, 0, -1), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) if (p.getZ(i) < -.1) { const k = (D + 1) / D * .985; p.setXY(i, p.getX(i) * k, p.getY(i) * k); } g.computeVertexNormals();
      const c = C(part.accent ? '#FFC21A' : '#14304c'), m = add(g, new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: .42, fog: false }), sky, false), k = depth[part.id]; m.quaternion.copy(q); m.position.copy(cam).lerp(LOGO_AT, k); m.scale.setScalar(k); frags.push(m);
    }
  }
  // --- Kuşlar
  const birds = new THREE.Group(); scene.add(birds); { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .3, 0, 0, -.3, 1.3, .3, -.2, 0, 0, .3, -1.3, .3, -.2, 0, 0, -.3], 3)); const m = new THREE.MeshBasicMaterial({ color: '#3b3140', side: THREE.DoubleSide }); for (let i = 0; i < 9; i++) { const b = new THREE.Mesh(g, m); b.userData = { a: i * .11 + (i % 3) * .05, r: 34 + (i % 4) * 2.4, y: 36 + (i % 5) * 1.3 }; birds.add(b); } }

  scene.updateMatrixWorld(true);
  const moving = new Set([dome, ...jellies, ...birds.children]);
  scene.traverse((o) => { if (!moving.has(o)) o.matrixAutoUpdate = false; });

  // --- Kamera ve ışık
  let W = 0, H = 0, dirty = true, night = 0, nightGoal = 0;
  function resize() {
    W = innerWidth; H = innerHeight; const tall = W / H < .8;
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.fov = tall ? 60 : W / H < 1.35 ? 50 : 42;
    camera.setViewOffset(W, H, tall ? 0 : -W * .06, tall ? H * .13 : 0, W, H); dirty = true;
  }
  const from = V(0, 0, 0), look = V(0, 0, 0), ctl = V(0, 0, 0), dA = V(0, 0, 0), dB = V(0, 0, 0);
  function light(under) {
    const n = night; U.night.value = n; U.sunD.value.copy(SUN); if (n > .5) U.sunD.value.set(-.36, .34, -.87).normalize();
    sun.color.lerpColors(DAY.sun, NIGHT.sun, n); sun.intensity = mix(DAY.si, NIGHT.si, n); amb.color.lerpColors(DAY.sky, NIGHT.sky, n); amb.groundColor.lerpColors(DAY.gnd, NIGHT.gnd, n); amb.intensity = mix(DAY.ai, NIGHT.ai, n);
    if (under) { U.fogC.value.copy(TEAL).multiplyScalar(mix(1, .16, n)); scene.fog.near = 5; scene.fog.far = 62; amb.color.lerp(C('#7fe0d6'), .6); }
    else { U.fogC.value.lerpColors(DAY.fog, NIGHT.fog, n); scene.fog.near = 60; scene.fog.far = 620; }
    scene.fog.color.copy(U.fogC.value); renderer.setClearColor(U.fogC.value); dome.visible = !under;
    for (const m of glow) m.color.setScalar(mix(1, .82, n));
  }
  function pose(p) {
    const i = Math.min(STOPS.length - 2, Math.floor(p)), e = smooth(0, 1, p - i), a = STOPS[i], b = STOPS[i + 1], u = 1 - e;
    from.set(0, 0, 0).addScaledVector(a.cam, u * u).addScaledVector(ctl.copy(a.via), 2 * u * e).addScaledVector(b.cam, e * e); look.lerpVectors(a.look, b.look, e);
    camera.position.copy(from); camera.position.y = Math.max(from.y, height(from.x, from.z) + 2.2);
    if (Math.abs(camera.position.y) < .35) camera.position.y = camera.position.y < 0 ? -.35 : .35; // su çizgisinde titremesin
    camera.lookAt(look); const under = camera.position.y < 0;
    reef.visible = p > 2.4 && p < 3.6 && camera.position.y < 14; clouds.visible = !under; for (const m of frags) m.visible = p > 3.45 && p < 4.7; birds.visible = !under;
    light(under); dome.position.copy(camera.position);
  }
  function animate(t, dt, p) {
    time.value = t; film.set(!paused && !covered && p > .3 && p < 1.75, filmMat); bronze.envMapIntensity = mix(1.25, .25, night);
    for (const b of birds.children) { const { a, r, y } = b.userData, k = a + t * .09; b.position.set(HILL.x + Math.cos(k) * r, y + Math.sin(t * .6 + a * 9) * .6, HILL.z + Math.sin(k) * r); b.rotation.set(0, -k, 0); b.scale.set(1, 1 + Math.sin(t * 6 + a * 40) * 1.6, 1); }
    if (reef.visible) {
      for (const [m, L] of fish) { L.forEach((f, i) => { const k = f.a + t * f.v; O.position.set(f.x + Math.cos(k) * f.r, f.y + Math.sin(t * .5 + f.p) * .35, f.z + Math.sin(k) * f.r * .7); O.rotation.set(0, -k + (f.v < 0 ? Math.PI : 0) + Math.sin(t * 5 + f.p) * .16, 0); O.scale.setScalar(f.s); O.updateMatrix(); m.setMatrixAt(i, O.matrix); }); m.instanceMatrix.needsUpdate = true; }
      for (const j of jellies) { const q = Math.sin(t * 1.3 + j.userData.p); j.position.y = j.userData.y + q * .3; j.scale.y = j.scale.x * (1 + q * .1); }
    }
  }

  let p = getProgress(), paused = false, covered = false, t = 4, last = 0, raf = 0, acc = 0, frames = 0;
  renderer.shadowMap.needsUpdate = true;
  resize(); addEventListener('resize', resize); await renderer.compileAsync(scene, camera); pose(3); renderer.render(scene, camera); pose(4); renderer.render(scene, camera); // dokular önceden yüklensin, kaydırırken takılmasın
  animate(t, 0, p); pose(p); renderer.render(scene, camera);

  function loop(now) {
    raf = requestAnimationFrame(loop);
    const raw = now - last, dt = Math.min(.05, raw / 1000); last = now; covered = isCovered(); if (covered) { film.set(false, filmMat); acc = frames = 0; return; } const goal = getProgress(), before = p, nb = night;
    p = paused ? goal : p + (goal - p) * (1 - Math.exp(-dt * 4)); if (Math.abs(goal - p) < .0002) p = goal;
    night = paused ? nightGoal : night + (nightGoal - night) * (1 - Math.exp(-dt * 2.6)); if (Math.abs(night - nightGoal) < .002) night = nightGoal;
    if (paused && p === before && night === nb && !dirty) return;
    dirty = false; if (!paused) t += dt; pose(p); animate(t, paused ? 0 : dt, p); renderer.render(scene, camera);
    if (raw < 250) { acc += raw; frames++; }
    if (frames === 50) { if (acc / 50 > 20 && dpr > .75) { dpr = Math.max(.75, dpr - .25); resize(); } acc = frames = 0; } // zorlanan cihazda çözünürlüğü düşür
  }
  const run = () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); acc = frames = 0; raf = requestAnimationFrame(loop); } };
  document.addEventListener('visibilitychange', run); run();
  canvas.addEventListener('webglcontextrestored', () => { renderer.shadowMap.needsUpdate = true; dirty = true; });
  if (import.meta.env.DEV) window.__kips = { renderer, get dpr() { return dpr; }, stats(q) { pose(q); animate(t, 0, q); renderer.render(scene, camera); return [renderer.info.render.calls, renderer.info.render.triangles]; } };
  return { setPaused(v) { paused = v; dirty = true; }, setNight(v) { nightGoal = v ? 1 : 0; }, get p() { return p; } };
}
