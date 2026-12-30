{
  const T = THREE, V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), $ = id => document.getElementById(id);
  T.ColorManagement.enabled = false;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pick = list => list[Math.floor(Math.random() * list.length)];

  // Keys, by physical position. The first one of each list is shown in the instructions.
  const KEYS = {
    up: ['KeyW', 'ArrowUp'], left: ['KeyA', 'ArrowLeft'], down: ['KeyS', 'ArrowDown'], right: ['KeyD', 'ArrowRight'],
    laser: ['Space'], missile: ['KeyJ'], roll: ['KeyE'], boost: ['KeyK'], brake: ['KeyL'], pause: ['KeyP', 'Escape'], mute: ['KeyM'], full: ['KeyF'], start: ['Enter', 'NumpadEnter'],
  };
  const ACTION = Object.fromEntries(Object.entries(KEYS).flatMap(([action, codes]) => codes.map(c => [c, action])));
  const keyName = action => KEYS[action][0].replace(/^Key/, '');

  // =====================================================================
  // Tuning. Every rule and number of the game is in this block.
  // =====================================================================
  const RULES = {
    levelPoints: 2500,           // the game gets one step harder every this many points
    sectorPoints: 10000,         // a new part of the galaxy
    bossPoints: 5000,            // a mini-boss; every second one is a wanted boss instead
    survival: 10,                // points per second just for staying alive
    chainMax: 5, chainTime: 6,   // quick kills multiply kill points; damage resets it
    shields: 3, shieldBack: 15,  // one shield returns after this many seconds without damage
    shotHit: 1, rockHit: 2, safeAfterHit: 1.2,
    missiles: { start: 1, max: 3, kills: 8, damage: 14 },
    roll: { time: 0.5, recharge: 3, slide: 95 },     // enemy fire misses while rolling, asteroids do not
    laser: { speed: 620, every: 0.105, overheat: 4, lock: 2, cool: 3, damage: 1 },   // overheat, lock and cool in seconds
    zone: 0.36, range: 540,      // auto-target circle (share of half the screen height) and reach
    beam: { aim: 1.5, warn: 0.55, fire: 0.28, width: 4.5 },
    front: { angle: 0.42, near: 55, bossNear: 95 },   // outlaws stay inside this cone ahead of you (radians), and never closer than this
    gap: 20,                     // always this much free space between two asteroids
  };
  const MAX_ROCKS = 270, SHIP_R = 2.6;
  function difficulty(score) {
    const L = Math.floor(score / RULES.levelPoints);
    return {
      L,
      speed: 78 * Math.min(2, 1.05 ** L),
      rocks: Math.min(MAX_ROCKS, 60 + 12 * L),
      rockSize: Math.min(1.6, 1 + 0.03 * L),
      enemies: Math.min(7, 2 + Math.floor(L * 0.4)),
      fireEvery: Math.max(0.65, 2.8 * 0.93 ** L),
      spread: Math.max(0.012, 0.08 * 0.91 ** L),     // smaller is more accurate
      boltSpeed: Math.min(330, 190 + 7 * L),
      burst: Math.min(3, 1 + Math.floor(L / 5)),
      toughness: 1 + L * 0.04,
    };
  }
  const KINDS = {
    scout:   { hp: 3, r: 8, scale: 1.5, points: 100, from: 0,    agility: 1.6 },               // runs ahead, shoots backwards
    fighter: { hp: 5, r: 8, scale: 1.5, points: 250, from: 2500, agility: 2.1, hunts: true },  // swoops in close, then peels away
    bomber:  { hp: 8, r: 10, scale: 1.4, points: 400, from: 7500, agility: 1.2, mines: 1.5 },  // lays mines in your path
    drone:   { hp: 2, r: 6, scale: 1, points: 50, agility: 2 },                                // henchmen launched by carriers
    carrier: { hp: 50, r: 19, scale: 1.4, points: 750, agility: 0.8, boss: 'Outlaw carrier', does: ['launch'] },
    gunship: { hp: 50, r: 16, scale: 1.4, points: 750, agility: 0.8, boss: 'Outlaw gunship', does: ['fan'] },
    sniper:  { hp: 40, r: 14, scale: 1.5, points: 750, agility: 1.1, boss: 'Outlaw sniper', does: ['beam'] },
    wanted:  { hp: 95, r: 21, scale: 1.8, points: 1500, agility: 0.9, boss: 'Wanted', does: ['fan', 'launch', 'beam'] },
  };
  const MINI_BOSSES = ['carrier', 'gunship', 'sniper'], WANTED = ['Iron Magda', 'Dust-Eye Corso', 'Mother Rook', 'The Tax Man', 'Little Vex'];
  const SECTORS = [
    { name: 'The Rust Belt',   top: '#3b0f2b', mid: '#c2452d', low: '#ffb45c', rock: '#a8694e', planet: '#e8a15a', ring: '#ffd9a0' },
    { name: 'Verdigris Reach', top: '#06312f', mid: '#1d8a75', low: '#d9f0a3', rock: '#6f8f7c', planet: '#f0785a', ring: '#ffd0a8' },
    { name: 'The Rose Shoals', top: '#4a0d3d', mid: '#d6447d', low: '#ffd1b8', rock: '#a65f86', planet: '#4fc0b5', ring: '#d8fff0' },
    { name: 'Sulphur Deep',    top: '#2b2208', mid: '#a8841a', low: '#fff09a', rock: '#8c7a48', planet: '#b0412e', ring: '#ffb08a' },
    { name: 'Cobalt Graves',   top: '#0b1746', mid: '#3566c4', low: '#b7ecff', rock: '#6478a6', planet: '#ffc266', ring: '#fff0c9' },
    { name: 'The Red Silence', top: '#1a0206', mid: '#8f0f1e', low: '#ff6a4a', rock: '#74383a', planet: '#1f0a12', ring: '#ff8a5a' },
  ];

  // ---------------------------------------------------------------- Renderer
  const view = $('view'), marks = $('marks'), g = marks.getContext('2d');
  const renderer = new T.WebGLRenderer({ canvas: view, antialias: false });
  renderer.outputColorSpace = T.LinearSRGBColorSpace;
  renderer.setPixelRatio(1);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(68, 1, 0.5, 3000);
  scene.fog = new T.Fog(0, 260, 860);
  const sun = new T.DirectionalLight(0xffffff, 3.4), fill = new T.HemisphereLight(0xffffff, 0x000000, 2);
  sun.position.set(0.6, 0.8, 0.45);
  scene.add(sun, fill);

  // The picture is drawn small, cut down to few colours with an ordered dither, then enlarged.
  let W = 480, H = 270, coarser = 1, touch = matchMedia('(pointer: coarse)').matches;
  const target = new T.WebGLRenderTarget(W, H, { minFilter: T.NearestFilter, magFilter: T.NearestFilter });
  const post = new T.ShaderMaterial({
    uniforms: { pic: { value: target.texture }, size: { value: new T.Vector2(W, H) } },
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform sampler2D pic; uniform vec2 size; varying vec2 v;
      float bayer2(vec2 a){ a = floor(a); return fract(a.x / 2. + a.y * a.y * .75); }
      void main(){
        vec2 p = floor(v * size);
        float d = bayer2(p * .5) * .25 + bayer2(p) - .5;
        vec3 c = texture2D(pic, v).rgb;
        gl_FragColor = vec4(floor(c * 15. + d * .9 + .5) / 15., 1.);
      }`,
    depthTest: false, depthWrite: false,
  });
  const postScene = new T.Scene(), postCam = new T.Camera();
  postScene.add(new T.Mesh(new T.PlaneGeometry(2, 2), post));
  let baseFov = 68, frontAngle = 0.42, zoneSize = 0.36, scale = 1;
  function resize() {
    const w = innerWidth, h = innerHeight, small = Math.min(w, h);
    // Every size in style.css is in rem, so this one number fits the text and controls to the screen. 1 = the screen it was drawn for.
    scale = !touch ? clamp(Math.min(w / 1280, h / 720), 0.65, 4)
      : clamp(w > h ? Math.min(w / 844, h / 390) : Math.min(w / 390, h / 700), 0.82, 1.5);      // fingers do not grow or shrink with the screen
    document.documentElement.style.fontSize = `${16 * scale}px`;
    const px = (touch ? Math.max(1, small / 250) : Math.max(2, Math.round(small / 270))) * coarser;
    W = Math.ceil(innerWidth / px); H = Math.ceil(innerHeight / px);
    renderer.setSize(W, H, false); target.setSize(W, H);
    marks.width = W; marks.height = H;
    post.uniforms.size.value.set(W, H);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    // An upright screen is narrow, so look wider and keep outlaws and the targeting circle closer to the middle.
    baseFov = Math.max(68, Math.min(95, 2 * Math.atan(0.5 / camera.aspect) * 180 / Math.PI));
    frontAngle = Math.min(RULES.front.angle, Math.atan(Math.tan(baseFov * Math.PI / 360) * camera.aspect * 0.75));
    zoneSize = RULES.zone * Math.min(1, camera.aspect * 1.4);
  }
  addEventListener('resize', resize); resize();
  addEventListener('orientationchange', () => setTimeout(resize, 300));      // some phones report the new size late

  // ---------------------------------------------------------------- Models (noses point along -Z)
  const mat = (color, glow) => glow ? new T.MeshBasicMaterial({ color, fog: false }) : new T.MeshLambertMaterial({ color, flatShading: true });
  const M = {
    cream: mat('#f6e2bd'), red: mat('#e5402a'), steel: mat('#6d6470'), glass: mat('#2b8f9e'), dark: mat('#33222e'),
    thrust: mat('#aef8ff', 1), hull: mat('#8a63b0'), hull2: mat('#c58be0'), acid: mat('#d6ef3c'), eye: mat('#f6ff7a', 1), exhaust: mat('#ff8de0', 1),
  };
  M.hull.emissive.set('#3a2358'); M.hull2.emissive.set('#5a2f70'); M.acid.emissive.set('#5c6a10');      // so outlaws stand out in shadow
  // A flat wing: outline points [x, z], given a thickness.
  function wing(points, thick, m) {
    const s = new T.Shape(points.map(([x, z]) => new T.Vector2(x, z)));
    const geo = new T.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false });
    geo.rotateX(Math.PI / 2); geo.translate(0, thick / 2, 0);
    return new T.Mesh(geo, m);
  }
  function part(geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const mesh = new T.Mesh(geo, m); mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); return mesh;
  }
  const cyl = (a, b, h, n) => new T.CylinderGeometry(a, b, h, n), box = (x, y, z) => new T.BoxGeometry(x, y, z);
  const flip = points => points.map(([x, z]) => [-x, z]).reverse();
  const group = (...parts) => { const o = new T.Group(); o.add(...parts); return o; };

  // The player's ship never goes fully dark, whatever the light does.
  M.shipCream = mat('#fff0d0'); M.shipRed = mat('#ff4a30'); M.shipCream.emissive.set('#6b604c'); M.shipRed.emissive.set('#7a1c10');
  function rangerShip() {
    const w = [[0.6, -1.6], [5.2, 2.2], [5.2, 3.6], [0.6, 2.6]], stripe = [[3.4, 0.75], [4.3, 1.45], [4.3, 3.42], [3.4, 3.22]];
    const ship = group(
      part(cyl(0.12, 1, 4.6, 6), M.shipCream, 0, 0, -2.9, -Math.PI / 2),
      part(cyl(1, 0.85, 3.4, 6), M.shipCream, 0, 0, 1.1, -Math.PI / 2),
      part(cyl(0.62, 0.62, 0.3, 6), M.thrust, 0, 0, 2.75, Math.PI / 2),
      part(new T.OctahedronGeometry(0.8), M.glass, 0, 0.62, -0.9),
      wing(w, 0.3, M.shipRed), wing(flip(w), 0.3, M.shipRed), wing(stripe, 0.42, M.shipCream), wing(flip(stripe), 0.42, M.shipCream),
      part(box(0.22, 1.9, 1.7), M.shipRed, 0, 1.4, 2.1, -0.35));
    ship.children[3].scale.set(0.8, 0.7, 1.9);
    ship.flames = [];
    for (const x of [-1.5, 1.5]) {
      ship.add(part(cyl(0.55, 0.7, 2.6, 6), M.steel, x, -0.1, 2, -Math.PI / 2), part(cyl(0.12, 0.12, 2.6, 4), M.steel, x * 3.4, -0.05, 1, Math.PI / 2));
      const f = part(new T.ConeGeometry(0.5, 1, 6), M.thrust, x, -0.1, 3.3, Math.PI / 2);
      f.geometry.translate(0, 0.5, 0); ship.add(f); ship.flames.push(f);
    }
    ship.outline = addOutline(ship);
    return ship;
  }
  // A light line with a dark line around it, always one screen pixel wide, so the ship shows on any background.
  function addOutline(ship) {
    ship.updateMatrixWorld(true);
    const all = [], v = V();
    ship.traverse(o => {
      if (!o.isMesh || ship.flames.includes(o)) return;
      const p = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry).attributes.position;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); all.push(v.x, v.y, v.z); }
    });
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(all, 3));
    const lines = new T.Group();
    for (const [width, color, back] of [[2, '#1c0a14', 0.004], [1, '#fffbe8', 0.002]]) for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
      const m = new T.Mesh(geo, new T.ShaderMaterial({
        side: T.DoubleSide, uniforms: { size: post.uniforms.size, off: { value: new T.Vector2(x * width, y * width) }, color: { value: new T.Color(color) }, back: { value: back } },
        vertexShader: 'uniform vec2 size, off; uniform float back; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.xy += off * 2. / size * gl_Position.w; gl_Position.z += back * gl_Position.w; }',
        fragmentShader: 'uniform vec3 color; void main(){ gl_FragColor = vec4(color, 1.); }',
      }));
      lines.add(m);
    }
    ship.add(lines); return lines;
  }

  function enemyShip(kind) {
    let s;
    if (kind === 'scout' || kind === 'drone') {
      const w = [[0, -5], [1.6, -1], [6, 3.4], [4.4, 4.4], [0, 2.4]];
      s = group(wing(w, 0.6, M.hull), wing(flip(w), 0.6, M.hull), part(new T.OctahedronGeometry(1.7), M.hull2, 0, 0.5, 0),
        part(box(0.35, 2.6, 1.6), M.acid, 4.6, 0.8, 3.4, -0.3), part(box(0.35, 2.6, 1.6), M.acid, -4.6, 0.8, 3.4, -0.3),
        part(box(1.6, 0.5, 0.6), M.eye, 0, 0.9, -1.5), part(cyl(0.9, 0.9, 0.5, 6), M.exhaust, 0, 0.3, 2.6, Math.PI / 2));
    } else if (kind === 'fighter') {
      s = group(part(new T.IcosahedronGeometry(2.1), M.hull2), part(box(1.8, 0.7, 0.5), M.eye, 0, 0.3, -2),
        part(cyl(0.9, 0.9, 0.5, 6), M.exhaust, 0, 0, 2.1, Math.PI / 2));
      for (const k of [-1, 1]) {
        const claw = [[k * 1.6, 0.4], [k * 4.8, -1], [k * 3.4, -5.4], [k * 6.2, -1], [k * 5.4, 2.6], [k * 1.6, 1.6]];
        s.add(wing(k > 0 ? claw : claw.reverse(), 0.8, M.hull), part(box(0.5, 1.5, 2.4), M.acid, k * 5.4, 0, 0.8));
      }
    } else if (kind === 'bomber') {
      s = group(part(new T.IcosahedronGeometry(3.6), M.hull2), part(cyl(4.6, 4.6, 1.2, 8), M.acid), part(box(2.6, 0.8, 0.5), M.eye, 0, 1.4, -3.3), part(cyl(1.3, 1.7, 2, 6), M.dark, 0, -3.2, 1));
      for (const k of [-1, 1]) s.add(part(box(4, 0.8, 3.4), M.hull, k * 5.6, 0, 0.6), part(cyl(0.9, 0.9, 5, 6), M.hull, k * 7.4, 0, 0.6, Math.PI / 2), part(cyl(0.8, 0.8, 0.5, 6), M.exhaust, k * 7.4, 0, 3.3, Math.PI / 2));
    } else if (kind === 'carrier') {
      s = group(part(box(13, 3, 24), M.hull), part(box(9, 3.4, 0.6), M.eye, 0, -0.1, -12), part(box(5, 4, 5), M.hull2, 4, 3.4, 5), part(box(3, 0.8, 0.5), M.eye, 4, 4.2, 2.4), part(box(13.2, 0.7, 16), M.acid, 0, 0.9, 0), part(box(6, 2, 20), M.hull2, 0, -2.4, 0));
      for (const k of [-1, 1]) s.add(part(box(3, 5, 16), M.hull2, k * 8, 0, 2), part(cyl(1.5, 1.5, 0.6, 6), M.exhaust, k * 4, 0, 12.2, Math.PI / 2));
    } else if (kind === 'sniper') {
      const w = [[1, -1], [8, 4], [7, 7], [1, 5]];
      s = group(part(cyl(1, 1.4, 18, 6), M.hull2, 0, 0, -5, Math.PI / 2), part(cyl(1.7, 1.7, 1, 6), M.eye, 0, 0, -14, Math.PI / 2), part(box(3.4, 3.4, 9), M.hull, 0, 0, 3), wing(w, 0.8, M.hull), wing(flip(w), 0.8, M.hull),
        part(box(0.8, 8, 3), M.acid, 0, 0, 5), part(cyl(1.3, 1.3, 0.6, 6), M.exhaust, 0, 0, 7.8, Math.PI / 2));
    } else {
      const paint = kind === 'wanted' ? M.red : M.hull2;
      s = group(part(box(6, 4, 17), M.hull), part(cyl(1.2, 3.6, 6, 4), paint, 0, 0, -11, -Math.PI / 2, 0, 0), part(box(3.4, 3, 5), paint, 0, 3.2, 3),
        part(box(2.8, 0.8, 0.5), M.eye, 0, 3.8, 0.4), part(box(22, 1, 4), paint, 0, 0, 3), part(box(6.2, 0.7, 12), M.acid, 0, 0.6, 1));
      for (const k of [-1, 1]) s.add(part(box(2.6, 3.4, 11), M.hull, k * 10.5, 0, 2), part(cyl(1, 1, 0.6, 6), M.exhaust, k * 10.5, 0, 7.7, Math.PI / 2), part(cyl(0.4, 0.4, 6, 5), M.acid, k * 10.5, 0, -5.5, Math.PI / 2));
      s.add(part(cyl(1.6, 1.6, 0.6, 6), M.exhaust, 0, 0, 8.7, Math.PI / 2));
      if (kind === 'wanted') for (const k of [-1, 1]) { const claw = [[k * 11, 2], [k * 15, -2], [k * 12.5, -12], [k * 17, -2], [k * 16, 6], [k * 11, 6]]; s.add(wing(k > 0 ? claw : claw.reverse(), 1.2, M.red), part(box(0.6, 6, 4), M.acid, k * 6, 3, 5)); }
    }
    return s;
  }

  // ---------------------------------------------------------------- Scenery
  const sky = new T.Mesh(new T.SphereGeometry(2400, 24, 16), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new T.Color() }, mid: { value: new T.Color() }, low: { value: new T.Color() } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 top, mid, low; varying vec3 d;
      float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float n(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1)), f.x), f.y), f.z); }
      void main(){
        vec3 p = normalize(d);
        float a = n(p * 2.2 + 3.), b = n(p * 5. + a * 2.), c = n(p * 11. + b);
        float cloud = smoothstep(.42, .95, a * .55 + b * .3 + c * .2 + .1 * p.y);
        vec3 col = mix(top, mid, cloud);
        col = mix(col, low, smoothstep(.62, 1., cloud) * (.35 + .65 * c));
        gl_FragColor = vec4(col, 1.);
      }`,
  }));
  scene.add(sky);
  const starGeo = new T.BufferGeometry();
  starGeo.setAttribute('position', new T.Float32BufferAttribute(Array.from({ length: 700 }, () => V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(2200).toArray()).flat(), 3));
  const stars = new T.Points(starGeo, new T.PointsMaterial({ color: '#fff3d6', size: 1, sizeAttenuation: false, fog: false }));
  scene.add(stars);
  const planet = new T.Group(), planetMat = new T.MeshLambertMaterial({ flatShading: true, fog: false }), ringMat = new T.MeshBasicMaterial({ side: T.DoubleSide, fog: false, transparent: true, opacity: 0.8 });
  planet.add(new T.Mesh(new T.IcosahedronGeometry(270, 3), planetMat), part(new T.RingGeometry(360, 500, 40), ringMat, 0, 0, 0, 1.25, 0.35, 0));
  scene.add(planet);
  let planetDir = V(0.5, 0.22, -1).normalize();

  const dustN = 130, dust = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ color: '#fff0d0', transparent: true, opacity: 0.6, fog: false }));
  const dustPos = Array.from({ length: dustN }, () => V(rnd(-90, 90), rnd(-90, 90), rnd(-90, 90)));
  dust.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(dustN * 6), 3));
  dust.frustumCulled = false; scene.add(dust);

  // Asteroids: a few lumpy shapes, each drawn many times.
  const rockMat = new T.MeshLambertMaterial({ flatShading: true });
  const rockMeshes = [1, 2, 3].map(seed => {
    const geo = new T.IcosahedronGeometry(1, 1), p = geo.attributes.position, v = V();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = Math.sin(v.x * 3.1 * seed + 1) * Math.cos(v.y * 2.7 + seed) + Math.sin(v.z * 4.3 + seed * 2);
      v.multiplyScalar(0.9 + k * 0.13); p.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const m = new T.InstancedMesh(geo, rockMat, MAX_ROCKS / 3); m.frustumCulled = false; scene.add(m); return m;
  });
  function pool(geo, material, n) { const m = new T.InstancedMesh(geo, material, n); m.frustumCulled = false; m.count = 0; m.setColorAt(0, new T.Color()); scene.add(m); return m; }
  const beamGeo = box(0.5, 0.5, 11);
  const shotMesh = pool(beamGeo, mat('#ffffff', 1), 260), bitMesh = pool(new T.TetrahedronGeometry(1), mat('#ffffff', 1), 700);

  // ---------------------------------------------------------------- State
  const ship = new T.Group(), body = rangerShip();
  ship.add(body); scene.add(ship);
  const vel = V(), fwd = V(0, 0, -1), up = V(0, 1, 0), right = V(1, 0, 0);
  const rocks = Array.from({ length: MAX_ROCKS }, (_, i) => ({ i, on: false, p: V(), q: new T.Quaternion(), spin: V(), r: 1, hp: 1, grow: 0, show: 1 }));
  let enemies = [], shots = [], missiles = [], bits = [], mines = [], boss = null;
  const drift = V();
  let mode = 'menu', D = difficulty(0), sector = 0;
  const S = {};
  // keys: which way WASD points. gx, gy: the same, eased, so the ship glides.
  const input = { keys: V(), stick: V(), gx: 0, gy: 0, fire: false, boost: false, brake: false, roll: false, missile: false };
  const store = {
    get() { try { return JSON.parse(localStorage.getItem('comet-rangers-best')) || []; } catch { return []; } },
    set(v) { try { localStorage.setItem('comet-rangers-best', JSON.stringify(v)); } catch { /* storage blocked */ } },
  };
  let table = store.get().filter(Number.isFinite);

  const camPos = V(), camQ = new T.Quaternion(), tmp = V(), tmp2 = V(), q = new T.Quaternion(), m4 = new T.Matrix4(), ONE = V(1, 1, 1), ZERO = V(), col = new T.Color();

  function setSector(i) {
    sector = i; const s = SECTORS[i % SECTORS.length];
    sky.material.uniforms.top.value.set(s.top); sky.material.uniforms.mid.value.set(s.mid); sky.material.uniforms.low.value.set(s.low);
    scene.fog.color.set(s.top).lerp(col.set(s.mid), 0.45);
    rockMat.color.set(s.rock); planetMat.color.set(s.planet); ringMat.color.set(s.ring);
    fill.color.set(s.low); fill.groundColor.set(s.mid);
    planetDir.copy(fwd).addScaledVector(right, rnd(0.35, 0.7) * pick([-1, 1])).addScaledVector(up, rnd(0.05, 0.35)).normalize();
    planet.scale.setScalar(rnd(0.8, 1.5));
  }

  function reset() {
    for (const e of enemies) scene.remove(e.o);
    for (const m of missiles) scene.remove(m.o);
    for (const m of mines) scene.remove(m.o);
    enemies = []; shots = []; missiles = []; bits = []; mines = []; boss = null;
    Object.assign(S, {
      score: 0, time: 0, kills: 0, shields: RULES.shields, back: RULES.shieldBack, safe: 1.5, dead: 0,
      heat: 0, jam: 0, gun: 0, side: 1, missiles: RULES.missiles.start, chain: 1, chainT: 0,
      roll: 0, rollWait: 0, rollDir: 1, bank: 0, boost: 100, tired: false, boosting: false, speed: 78,
      spawn: 1.5, nextBoss: RULES.bossPoints, warp: 0, shake: 0, flash: 0, bestShown: false, camBack: 25,
    });
    D = difficulty(0);
    ship.position.set(0, 0, 0); ship.quaternion.identity(); body.visible = true;
    fwd.set(0, 0, -1); up.set(0, 1, 0); right.set(1, 0, 0); vel.set(0, 0, -78);
    for (const r of rocks) r.on = false;
    camPos.set(0, 5, 17); camQ.identity();
    setSector(0); drift.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(3); fillRocks(true);
  }

  // ---------------------------------------------------------------- Asteroids
  function placeRock(r, first) {
    const far = first ? rnd(170, 850) : rnd(620, 850), a = rnd(Math.PI * 2), out = Math.sqrt(rnd()) * 330;
    r.p.copy(ship.position).addScaledVector(fwd, far).addScaledVector(right, Math.cos(a) * out).addScaledVector(up, Math.sin(a) * out);
    const big = Math.random();
    r.r = (big < 0.6 ? rnd(4, 11) : big < 0.93 ? rnd(11, 24) : rnd(28, 48)) * D.rockSize;
    // Keep a gap to every other asteroid. They all drift together, so the gap stays open.
    for (const o of rocks) if (o.on && o !== r && o.p.distanceToSquared(r.p) < (o.r + r.r + RULES.gap) ** 2) return;
    r.hp = Math.ceil(r.r / 3); r.on = true; r.show = 1; r.grow = first ? 1 : 0;
    r.spin.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(6 / (r.r + 4));
    r.q.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
  }
  function fillRocks(first) { for (let n = first ? 8 : 1; n--;) for (let i = 0; i < D.rocks; i++) if (!rocks[i].on) placeRock(rocks[i], first); }
  function stepRocks(dt) {
    fillRocks(false);
    for (const r of rocks) {
      if (!r.on) continue;
      r.p.addScaledVector(drift, dt); r.grow = Math.min(1, r.grow + dt * 1.2);
      r.q.multiply(q.set(r.spin.x * dt / 2, r.spin.y * dt / 2, r.spin.z * dt / 2, 1)).normalize();
      tmp.subVectors(r.p, ship.position);
      const d = tmp.length(), ahead = tmp.dot(fwd);
      if (d > 920 || (d > r.r + 90 && ahead < d * 0.35)) { r.on = false; continue; }
      if (mode !== 'play' || S.dead) continue;
      const gap = d - r.r * 0.93 - SHIP_R;
      if (gap < 0 && S.safe <= 0) {
        tmp.normalize();
        vel.addScaledVector(tmp, -Math.max(0, vel.dot(tmp)) * 1.6);
        ship.position.addScaledVector(tmp, gap - 1);
        S.speed *= 0.45;
        burst(tmp2.copy(ship.position).addScaledVector(tmp, SHIP_R), 26, ['#ffb52e', '#ffe9c4', SECTORS[sector % 6].rock], 40, 1);
        hurt(RULES.rockHit, 1.4);
        if (r.r < 14) breakRock(r);
      }
    }
  }
  function breakRock(r) {
    r.on = false;
    burst(r.p, 10 + r.r, [SECTORS[sector % 6].rock, '#ffe9c4', '#5a3a3a'], 26, r.r / 7);
    sound.boom(0.35);
  }

  // ---------------------------------------------------------------- Enemies
  function addEnemy(kind, at) {
    const k = KINDS[kind], o = enemyShip(kind), a = rnd(Math.PI * 2);
    if (at) o.position.copy(at);
    else o.position.copy(ship.position).addScaledVector(fwd, k.boss ? 460 : rnd(380, 480)).addScaledVector(right, Math.cos(a) * 130).addScaledVector(up, Math.sin(a) * 110);
    o.scale.setScalar(k.scale); scene.add(o);
    const hp = Math.round(k.hp * D.toughness);
    const e = {
      kind, k, o, p: o.position, v: vel.clone(), dir: fwd.clone(), hp, max: hp, phase: rnd(9), up: V(0, 1, 0), goal: V(), away: 0, flash: 0,
      far: k.boss ? 150 : k.mines ? 130 : rnd(85, 145), wide: k.boss ? 26 : k.mines ? 16 : rnd(28, 60),
      fire: rnd(1.2, 2.5), burst: 0, gap: 0, mine: 1, turn: 0, act: 2.5, beam: null, fan: 0,
    };
    enemies.push(e); return e;
  }
  function spawnEnemy() {
    const open = ['scout', 'fighter', 'bomber'].filter(n => S.score >= KINDS[n].from && !(n === 'bomber' && enemies.filter(e => e.kind === n).length > 1));
    addEnemy(Math.random() < 0.4 ? 'scout' : pick(open));
  }
  function spawnBoss() {
    const n = Math.round(S.nextBoss / RULES.bossPoints); S.nextBoss += RULES.bossPoints;
    const wanted = n % 2 === 0;
    boss = addEnemy(wanted ? 'wanted' : MINI_BOSSES[(n - 1) / 2 % 3]);
    boss.name = wanted ? `Wanted: ${WANTED[(n / 2 - 1) % WANTED.length]}` : boss.k.boss;
    say(boss.name, 2.6); sound.alarm();
  }
  function stepEnemies(dt) {
    if (boss && boss.hp <= 0) boss = null;
    if (!S.dead) {
      if (!boss && S.score >= S.nextBoss) spawnBoss();
      S.spawn -= dt;
      const room = boss ? Math.floor(D.L / 8) : D.enemies;             // a boss mostly fights alone
      if (S.spawn <= 0 && enemies.filter(e => !e.k.boss && e.kind !== 'drone').length < room) { spawnEnemy(); S.spawn = rnd(0.7, 2.4) * Math.max(0.5, 1.2 - D.L * 0.04); }
    }
    for (const e of [...enemies]) {
      e.phase += dt; e.flash -= dt;
      const to = tmp2.subVectors(ship.position, e.p).clone(), dist = to.length(), cruise = Math.max(D.speed, S.speed * 0.8);
      if (e.k.hunts) {
        if (e.away > 0) e.away -= dt;
        else if (dist < 95) { e.away = rnd(1.6, 2.8); e.goal.copy(fwd).multiplyScalar(rnd(200, 300)).addScaledVector(right, rnd(-150, 150)).addScaledVector(up, rnd(-110, 110)); }
        if (e.away > 0) tmp.copy(ship.position).add(e.goal); else tmp.copy(ship.position).addScaledVector(fwd, 75);
      } else {
        // Hold a weaving position ahead of the player.
        e.dir.lerp(fwd, 1 - Math.exp(-dt * 2.5)).normalize();
        const w = e.k.boss ? 0.45 : 1;
        tmp.copy(ship.position).addScaledVector(e.dir, e.far)
          .addScaledVector(right, Math.sin(e.phase * 0.9 * w + e.far) * e.wide).addScaledVector(up, Math.cos(e.phase * 0.7 * w + e.far * 2) * e.wide * 0.6);
      }
      tmp.sub(e.p);
      const want = tmp.multiplyScalar(0.9).clone().add(vel);
      want.clampLength(20, cruise * 1.35 + (dist > 350 ? 90 : 0));
      for (const r of rocks) {                       // steer around asteroids
        if (!r.on) continue;
        const dx = e.p.x - r.p.x, dy = e.p.y - r.p.y, dz = e.p.z - r.p.z, lim = r.r + e.k.r + 16, dd = dx * dx + dy * dy + dz * dz;
        if (dd < lim * lim) {
          if (e.k.boss && r.r < 20) { breakRock(r); continue; }          // bosses plough through small ones
          const d = Math.sqrt(dd) || 1, f = 150 * (lim - d) / 16 / d; want.x += dx * f; want.y += dy * f; want.z += dz * f;
        }
      }
      e.v.lerp(want, 1 - Math.exp(-dt * e.k.agility));
      e.p.addScaledVector(e.v, dt);
      keepInFront(e, dt);
      // Face the way it flies and lean into turns. Bosses and attacking fighters face you.
      const look = e.k.boss || (e.k.hunts && e.away <= 0) ? to : e.v;
      e.up.lerp(tmp.copy(up).addScaledVector(want.sub(e.v), 0.02).normalize(), 1 - Math.exp(-dt * 4)).normalize();
      q.setFromRotationMatrix(m4.lookAt(ZERO, look, e.up));
      e.o.quaternion.slerp(q, 1 - Math.exp(-dt * 5));
      e.o.scale.setScalar(e.k.scale * (e.flash > 0 ? 1.1 : 1));
      if (S.dead) { e.beam = null; continue; }

      if (e.k.boss) bossActs(e, dt, dist);
      else if (e.k.mines) { if ((e.mine -= dt) <= 0 && dist < 330 && dist > 70) { e.mine = e.k.mines * Math.max(0.6, 1 - D.L * 0.02); layMine(e); } }
      else {
        e.fire -= dt;
        const facing = !e.k.hunts || e.away <= 0;
        if (e.fire <= 0 && dist < 430 && dist > 30 && facing) { e.burst = e.kind === 'drone' ? 1 : D.burst; e.gap = 0; e.fire = D.fireEvery * rnd(0.8, 1.4); }
        if (e.burst > 0 && (e.gap -= dt) <= 0) { e.burst--; e.gap = 0.14; enemyShot(e, D.spread); }
      }
    }
    enemies = enemies.filter(e => {
      if (e.hp > 0 && (e.k.boss || e.p.distanceTo(ship.position) < 1100)) return true;
      scene.remove(e.o); return false;
    });
  }

  // Turn or boost as hard as you like: outlaws are carried along so they never end up beside or behind you.
  function keepInFront(e, dt) {
    const F = RULES.front, near = e.k.boss ? F.bossNear : F.near;
    const rel = tmp.subVectors(e.p, ship.position), ahead = Math.max(near, rel.dot(fwd));
    const side = rel.addScaledVector(fwd, -rel.dot(fwd)), most = ahead * Math.tan(frontAngle);
    if (side.length() > most) side.setLength(most);
    const high = side.dot(up); if (high > most * 0.6) side.addScaledVector(up, most * 0.6 - high);      // the camera looks down a little, so there is less room above
    side.addScaledVector(fwd, ahead).add(ship.position);
    e.p.lerp(side, 1 - Math.exp(-dt * 14));
  }

  // Each boss has one trick. A wanted boss takes turns with all three.
  function bossActs(e, dt, dist) {
    if (e.beam) return stepBeam(e, dt);
    if ((e.act -= dt) > 0 || dist > 420) return;
    const trick = e.k.does[e.turn++ % e.k.does.length], hurry = Math.max(0.6, 1 - D.L * 0.02);
    if (trick === 'launch') {
      const out = enemies.filter(o => o.kind === 'drone').length;
      for (let i = out; i < Math.min(4, out + 2); i++) addEnemy('drone', tmp.copy(e.p).addScaledVector(right, (i % 2 ? 1 : -1) * 22));
      sound.launch(); enemyShot(e, D.spread * 1.5); e.act = 4.2 * hurry;
    } else if (trick === 'fan') {
      // Seven shots across, then seven up and down, then a ring. You can slip between them.
      const shape = e.fan++ % 3, n = shape === 2 ? 8 : 7;
      for (let i = 0; i < n; i++) {
        const a = shape === 2 ? i / n * Math.PI * 2 : (i - 3) * 0.085;
        if (shape === 0) enemyShot(e, 0, a, 0, 'fan'); else if (shape === 1) enemyShot(e, 0, 0, a, 'fan'); else enemyShot(e, 0, Math.cos(a) * 0.1, Math.sin(a) * 0.1, 'fan');
      }
      e.act = 1.9 * hurry;
    } else { e.beam = { t: 0, stage: 'aim', to: ship.position.clone(), v: V() }; sound.charge(); }
  }
  // The sniper's thin line follows you, freezes and flashes, then the beam fires along it.
  function stepBeam(e, dt) {
    const b = e.beam, R = RULES.beam; b.t += dt;
    if (b.stage === 'aim') { b.to.copy(ship.position); if (b.t > R.aim) { b.stage = 'warn'; b.t = 0; b.v.copy(vel); } return; }
    b.to.addScaledVector(b.v, dt);
    if (b.stage === 'warn') { if (b.t > R.warn) { b.stage = 'fire'; b.t = 0; sound.beam(); } return; }
    tmp.subVectors(b.to, e.p).normalize(); tmp2.subVectors(ship.position, e.p);
    const off = tmp2.addScaledVector(tmp, -tmp2.dot(tmp)).length();
    if (off < R.width && S.roll <= 0 && S.safe <= 0) hurt(RULES.shotHit, 1.2);
    if (b.t > R.fire) { e.beam = null; e.act = 1.6 * Math.max(0.6, 1 - D.L * 0.02); }
  }
  function enemyShot(e, s, ax = 0, ay = 0, style = '') {
    // Aims where you will be if you hold your course, plus an error. ax and ay fan shots out.
    const dir = tmp.subVectors(ship.position, e.p).normalize();
    if (ax || ay) dir.addScaledVector(right, ax).addScaledVector(up, ay);
    dir.x += rnd(-s, s); dir.y += rnd(-s, s); dir.z += rnd(-s, s); dir.normalize();
    const speed = D.boltSpeed * (style === 'fan' ? 0.7 : 1);
    shots.push({ foe: true, style, p: e.p.clone().addScaledVector(dir, e.k.r), v: dir.clone().multiplyScalar(speed).add(vel), dir: dir.clone(), life: 3.4 });
    if (e.p.distanceTo(ship.position) < 320 && (!style || (!ax && !ay))) sound.enemy();
  }
  function hitEnemy(e, damage) {
    if (e.hp <= 0) return;
    e.hp -= damage; e.flash = 0.07;
    if (e.hp > 0) return sound.tick();
    const big = !!e.k.boss;
    burst(e.p, big ? 130 : 42, ['#ffffff', '#ffb52e', '#ff4b2e', '#c58be0'], big ? 80 : 50, big ? 3 : 1.5, e.v);
    sound.boom(big ? 1.2 : 0.65); S.shake = Math.max(S.shake, big ? 1.5 : 0.4);
    if (S.dead) return;
    const points = e.k.points * S.chain; S.score += points; pop(`+${points.toLocaleString('en')}`);
    S.chain = Math.min(RULES.chainMax, S.chain + 1); S.chainT = RULES.chainTime;
    S.kills++;
    if (S.kills % RULES.missiles.kills === 0 && S.missiles < RULES.missiles.max) { S.missiles++; pop('Missile earned'); sound.pickup(); }
    if (big) say(`${e.name} is down`, 2);
    const best = table[0] || 0;
    if (!S.bestShown && best && S.score > best) { S.bestShown = true; say('New best score', 2); }
  }

  // ---------------------------------------------------------------- Mines
  function layMine(e) {
    const o = group(part(new T.IcosahedronGeometry(2.6), M.dark), part(new T.OctahedronGeometry(4), M.hull), part(new T.IcosahedronGeometry(1.5), M.exhaust));
    o.children[2].position.y = 2.4; o.position.copy(e.p); scene.add(o); mines.push({ o, p: o.position, on: true });
  }
  function popMine(m) { m.on = false; burst(m.p, 34, ['#ff8de0', '#ffffff', '#ffb52e'], 45, 1.3); sound.boom(0.5); }
  function stepMines(dt) {
    mines = mines.filter(m => {
      m.o.rotation.x += dt; m.o.rotation.y += dt * 1.7;
      tmp.subVectors(m.p, ship.position); const d = tmp.length();
      if (m.on && d < 11 && !S.dead && S.safe <= 0 && S.roll <= 0) { popMine(m); hurt(RULES.shotHit, 1); }
      if (m.on && d < 900 && (d < 60 || tmp.dot(fwd) > -40)) return true;
      scene.remove(m.o); return false;
    });
  }

  // ---------------------------------------------------------------- Player weapons
  let lock = null; const aimAt = V(), zone = { x: 0, y: 0 };
  // The targeting circle floats ahead of the ship. The nearest outlaw inside it is the target.
  function aim() {
    tmp.copy(ship.position).addScaledVector(fwd, 300).project(camera); zone.x = tmp.x; zone.y = tmp.y;
    lock = null; let best = RULES.range;
    for (const e of enemies) {
      const d = e.p.distanceTo(ship.position);
      if (e.hp <= 0 || d > best || tmp.subVectors(e.p, ship.position).dot(fwd) < 0) continue;
      const size = e.k.r / d / Math.tan(camera.fov * Math.PI / 360);
      tmp.copy(e.p).project(camera);
      if (Math.hypot((tmp.x - zone.x) * camera.aspect, tmp.y - zone.y) < zoneSize + size) { best = d; lock = e; }
    }
    if (lock) aimAt.copy(lock.p).addScaledVector(tmp.subVectors(lock.v, vel), lock.p.distanceTo(ship.position) / RULES.laser.speed);
    else aimAt.copy(ship.position).addScaledVector(fwd, 420);
  }
  function weapons(dt) {
    const L = RULES.laser; S.gun -= dt; S.jam -= dt;
    if (input.fire && S.jam <= 0) {
      S.heat += 100 / L.overheat * dt;
      if (S.gun <= 0) {
        S.gun = L.every; S.side *= -1;
        const p = V(S.side * 5.1, 0, -1.5).applyQuaternion(body.quaternion).applyQuaternion(ship.quaternion).add(ship.position);
        const dir = tmp.subVectors(aimAt, p).normalize();
        shots.push({ foe: false, p, v: dir.clone().multiplyScalar(L.speed).add(vel), dir: dir.clone(), life: 1 });
        sound.laser();
      }
      if (S.heat >= 100) { S.heat = 100; S.jam = L.lock; pop('Lasers overheated'); sound.jam(); }
    } else S.heat = Math.max(0, S.heat - (S.jam > 0 ? 100 / L.lock : 100 / L.cool) * dt);
    if (input.missile) { input.missile = false; fireMissile(); }
  }
  function fireMissile() {
    if (S.missiles > 0) {
      S.missiles--;
      const o = group(part(cyl(0.05, 0.5, 1.4, 5), M.red, 0, 0, -1.9, -Math.PI / 2), part(cyl(0.5, 0.5, 2.6, 5), M.cream, 0, 0, 0, Math.PI / 2), part(box(2, 0.15, 0.9), M.red, 0, 0, 1));
      o.scale.setScalar(1.3); o.position.copy(ship.position).addScaledVector(up, -2); o.quaternion.copy(ship.quaternion); scene.add(o);
      missiles.push({ o, p: o.position, dir: fwd.clone(), speed: S.speed + 40, life: 5, foe: lock || nearestAhead() });
      sound.missile();
    } else pop('No missiles left');
  }
  function nearestAhead() {
    let best = 1, found = null;
    for (const e of enemies) { const a = tmp.subVectors(e.p, ship.position).angleTo(fwd); if (a < best) { best = a; found = e; } }
    return found;
  }
  function stepMissiles(dt) {
    missiles = missiles.filter(m => {
      m.life -= dt; m.speed = Math.min(m.speed + 260 * dt, S.speed + 260);
      if (!m.foe || m.foe.hp <= 0) m.foe = enemies.filter(e => e.hp > 0).sort((a, b) => a.p.distanceTo(m.p) - b.p.distanceTo(m.p))[0];
      let boom = m.life <= 0;
      if (m.foe) {
        tmp.subVectors(m.foe.p, m.p); const d = tmp.length();
        m.dir.lerp(tmp.normalize(), 1 - Math.exp(-dt * 6)).normalize();
        if (d < m.foe.k.r + 6 + m.speed * dt) boom = true;
      }
      m.p.addScaledVector(m.dir, m.speed * dt);
      m.o.quaternion.setFromRotationMatrix(m4.lookAt(V(), m.dir, up));
      bit(m.p, V(rnd(-4, 4), rnd(-4, 4), rnd(-4, 4)), 0.5, pick(['#ffe9c4', '#ffb52e', '#9a8a90']), 0.8);
      if (!boom) return true;
      scene.remove(m.o);
      burst(m.p, 40, ['#ffffff', '#ffb52e', '#ff4b2e'], 55, 1.6); sound.boom(0.7);
      for (const e of enemies) if (e.p.distanceTo(m.p) < 38 + e.k.r) hitEnemy(e, RULES.missiles.damage);
      for (const n of mines) if (n.on && n.p.distanceTo(m.p) < 40) popMine(n);
      for (const r of rocks) if (r.on && r.p.distanceTo(m.p) < 26 + r.r && r.r < 26) breakRock(r);
      return false;
    });
  }
  // Does the step from a to a + v*dt pass within r of c?
  function sweep(p, v, dt, c, r) {
    const dx = v.x * dt, dy = v.y * dt, dz = v.z * dt, fx = c.x - p.x, fy = c.y - p.y, fz = c.z - p.z;
    const len = dx * dx + dy * dy + dz * dz, k = clamp((fx * dx + fy * dy + fz * dz) / (len || 1), 0, 1);
    const x = fx - dx * k, y = fy - dy * k, z = fz - dz * k;
    return x * x + y * y + z * z < r * r;
  }
  function stepShots(dt) {
    const rel = V();
    shots = shots.filter(s => {
      if ((s.life -= dt) <= 0) return false;
      if (s.foe) {
        rel.subVectors(s.v, vel);
        if (!S.dead && S.safe <= 0 && S.roll <= 0 && sweep(s.p, rel, dt, ship.position, SHIP_R + 0.9)) { burst(s.p, 10, ['#ff5ad0', '#ffffff'], 25, 0.7, vel); hurt(RULES.shotHit, 0.8); return false; }
      } else for (const m of mines) if (m.on && sweep(s.p, s.v, dt, m.p, 5.5)) { popMine(m); return false; }
      if (!s.foe) for (const e of enemies) {
        rel.subVectors(s.v, e.v);
        if (e.hp > 0 && sweep(s.p, rel, dt, e.p, e.k.r + 1.2)) { burst(s.p, 5, ['#aef8ff', '#ffffff'], 22, 0.7, e.v); hitEnemy(e, RULES.laser.damage); return false; }
      }
      for (const r of rocks) if (r.on && sweep(s.p, s.v, dt, r.p, r.r * 0.95)) {
        burst(s.p, 4, [SECTORS[sector % 6].rock, '#ffe9c4'], 16, 0.8);
        if (!s.foe && (r.hp -= 1) <= 0) breakRock(r);
        return false;
      }
      s.p.addScaledVector(s.v, dt);
      return true;
    });
  }

  // ---------------------------------------------------------------- Debris
  function bit(p, v, life, color, size) { if (bits.length < 690) bits.push({ p: p.clone(), v, life, full: life, color, size, spin: rnd(6) }); }
  function burst(p, n, colors, speed, size, carry) {
    for (let i = 0; i < n; i++) {
      const v = V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(speed * rnd(0.2, 1)); if (carry) v.addScaledVector(carry, 0.8);
      bit(p, v, rnd(0.35, 1.2), pick(colors), size * rnd(0.5, 1.3));
    }
  }

  // ---------------------------------------------------------------- Score, damage, messages
  function hurt(n, shake) {
    if (S.dead || S.safe > 0) return;
    S.flash = 1; S.shake = Math.max(S.shake, shake); S.chain = 1; S.safe = RULES.safeAfterHit; S.back = RULES.shieldBack;
    sound.hurt();
    if (S.shields <= 0) return die();
    S.shields = Math.max(0, S.shields - n);
    if (!S.shields) pop('Shields gone');
  }
  function dodge() {
    if (S.dead || S.rollWait > 0) return;
    S.roll = RULES.roll.time; S.rollWait = RULES.roll.recharge; S.rollDir = input.keys.x < 0 ? -1 : 1; sound.roll();
  }
  function die() {
    S.shields = 0; S.dead = 0.001; body.visible = false; S.shake = 2.2;
    burst(ship.position, 150, ['#ffffff', '#ffb52e', '#ff4b2e', '#f6e2bd'], 60, 2, vel); sound.boom(1.3);
  }
  function finish() {
    const score = Math.floor(S.score), best = table[0] || 0;
    table = [...table, score].filter(n => n > 0).sort((a, b) => b - a).slice(0, 5); store.set(table);
    const mins = Math.floor(S.time / 60), secs = String(Math.floor(S.time % 60)).padStart(2, '0');
    showPanel('gameover', score > best ? 'New best' : 'Ship lost', `You took down ${S.kills} outlaw${S.kills === 1 ? '' : 's'} in ${mins}:${secs} and made it to ${SECTORS[sector % 6].name}.`, 'Launch again', `${score.toLocaleString('en')} points`);
  }
  function pop(text) {
    const el = document.createElement('div'); el.textContent = text; $('pops').append(el);
    if ($('pops').children.length > 3) $('pops').firstChild.remove();
    setTimeout(() => el.remove(), 1100);
  }
  let bannerTimer; function say(text, secs) { $('banner').textContent = text; clearTimeout(bannerTimer); bannerTimer = setTimeout(() => { $('banner').textContent = ''; }, secs * 1000); }

  // ---------------------------------------------------------------- One step of the world
  function fly(dt) {
    const ease = 1 - Math.exp(-dt * 5);
    input.gx += (input.keys.x - input.gx) * ease; input.gy += (input.keys.y - input.gy) * ease;
    const boosting = input.boost && S.boost > 0 && !S.tired;
    if (boosting) { S.boost -= 30 * dt; if (S.boost <= 0) S.tired = true; } else { S.boost = Math.min(100, S.boost + 15 * dt); if (S.boost > 25) S.tired = false; }
    const want = D.speed * (boosting ? 1.7 : input.brake ? 0.5 : 1);
    S.speed += (want - S.speed) * (1 - Math.exp(-dt * 2.2)); S.boosting = boosting;
    if (input.roll) { input.roll = false; dodge(); }
    S.roll = Math.max(0, S.roll - dt); S.rollWait = Math.max(0, S.rollWait - dt);
    const turn = (input.brake ? 1.45 : 1.1) * (boosting ? 0.8 : 1), x = input.gx, y = input.gy;
    q.setFromEuler(new T.Euler(y * turn * 0.9 * dt, -x * turn * dt, 0));
    ship.quaternion.multiply(q).normalize();
    S.bank += (-x * 0.8 - S.bank) * (1 - Math.exp(-dt * 7));
    body.rotation.z = S.bank - S.rollDir * Math.PI * 2 * (S.roll > 0 ? 1 - S.roll / RULES.roll.time : 0);
    body.rotation.x += (y * 0.4 - body.rotation.x) * (1 - Math.exp(-dt * 7));
    axes();
    // Turning also slides the ship sideways, so a quick tap is enough to slip past a shot.
    vel.lerp(tmp.copy(fwd).multiplyScalar(S.speed).addScaledVector(right, x * 26 + (S.roll > 0 ? S.rollDir * RULES.roll.slide : 0)).addScaledVector(up, y * 22), 1 - Math.exp(-dt * 5));
    ship.position.addScaledVector(vel, dt);
  }
  function axes() { fwd.set(0, 0, -1).applyQuaternion(ship.quaternion); up.set(0, 1, 0).applyQuaternion(ship.quaternion); right.set(1, 0, 0).applyQuaternion(ship.quaternion); }

  function step(dt) {
    if (mode === 'pause') return;
    if (mode !== 'play') {                             // gentle drift behind the menu
      ship.quaternion.multiply(q.setFromEuler(new T.Euler(0, Math.sin(performance.now() / 5000) * 0.05 * dt, 0.02 * dt))).normalize(); axes();
      vel.copy(fwd).multiplyScalar(45); ship.position.addScaledVector(vel, dt);
      for (const r of rocks) if (r.on) { tmp.subVectors(r.p, ship.position); const d = tmp.length(); if (d < r.r + 30) r.p.addScaledVector(tmp.normalize(), r.r + 30 - d); }
      stepRocks(dt); stepBits(dt); return;
    }
    D = difficulty(S.score);
    if (S.dead) {
      S.dead += dt; vel.multiplyScalar(Math.exp(-dt * 1.5)); ship.position.addScaledVector(vel, dt);
      if (S.dead > 1.9) return finish();
    } else {
      S.time += dt; S.score += dt * RULES.survival;
      S.safe -= dt;
      if (S.shields < RULES.shields && (S.back -= dt) <= 0) { S.shields++; S.back = RULES.shieldBack; pop('Shield restored'); sound.pickup(); }
      if ((S.chainT -= dt) <= 0) S.chain = 1;
      fly(dt); aim(); weapons(dt);
      const next = Math.floor(S.score / RULES.sectorPoints);
      if (next > sector) {                             // jump to the next part of the galaxy
        S.warp = 1.3; S.safe = 1.8; setSector(next); say(SECTORS[next % 6].name, 2.4); sound.warp();
        for (const r of rocks) r.on = false; shots = shots.filter(s => !s.foe); for (const m of mines) m.on = false;
      }
    }
    S.warp = Math.max(0, S.warp - dt); S.flash = Math.max(0, S.flash - dt * 2.5); S.shake *= Math.exp(-dt * 4);
    stepRocks(dt); stepEnemies(dt); stepShots(dt); stepMissiles(dt); stepMines(dt); stepBits(dt);
  }
  function stepBits(dt) { bits = bits.filter(b => { b.p.addScaledVector(b.v, dt); b.v.multiplyScalar(Math.exp(-dt * 0.8)); return (b.life -= dt) > 0; }); }

  // ---------------------------------------------------------------- Drawing
  function placeCamera(dt) {
    const menu = mode === 'menu' || mode === 'gameover';
    camQ.slerp(ship.quaternion, 1 - Math.exp(-dt * 7));
    if (menu) {                                        // a three-quarter view of the ship, beside the panel
      const a = 0.65 + Math.sin(performance.now() / 6000) * 0.25, wide = W > H * 1.1;
      tmp.set(Math.sin(a) * 15, 4.5, -Math.cos(a) * -15).applyQuaternion(ship.quaternion).add(ship.position);
      camera.position.copy(tmp);
      tmp2.copy(ship.position);
      m4.lookAt(tmp, tmp2, up); camera.quaternion.setFromRotationMatrix(m4);
      camera.translateX(wide ? -5.5 : 0); camera.translateY(wide ? 0 : -6);
      body.visible = mode === 'menu'; body.outline.visible = false;
      camPos.set(0, 5, 17).applyQuaternion(ship.quaternion).add(ship.position); camQ.copy(ship.quaternion);
    } else {
      body.outline.visible = true;
      const back = 25 + (S.boosting ? 5 : 0);
      S.camBack = S.camBack + (back - (S.camBack)) * (1 - Math.exp(-dt * 4));
      // The ship sits in the middle and glides towards the side it is turning to.
      camera.position.set(-input.gx * 8, 6.6 - input.gy * 5, S.camBack).applyQuaternion(camQ).add(ship.position);
      camera.quaternion.copy(camQ).multiply(q.setFromAxisAngle(tmp.set(1, 0, 0), -0.14));     // looks slightly down, so the tops of the wings show
      if (!calm && S.shake > 0.02) { camera.position.x += rnd(-1, 1) * S.shake; camera.position.y += rnd(-1, 1) * S.shake; }
    }
    const fov = baseFov + (calm || menu ? 0 : (S.boosting ? 9 : 0) + Math.sin(clamp(S.warp / 1.3, 0, 1) * Math.PI) * 45);
    camera.fov += (fov - camera.fov) * (1 - Math.exp(-dt * 7)); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }
  function draw(now) {
    const c = camera.position;
    sky.position.copy(c); stars.position.copy(c); planet.position.copy(c).addScaledVector(planetDir, 1500);
    const flame = (S.boosting ? 5 : 2.4) * (mode === 'menu' ? 0.9 : S.speed / 80);
    body.flames.forEach(f => f.scale.set(1, flame * rnd(0.8, 1.2), 1));

    const n = [0, 0, 0];
    const view = tmp2.subVectors(ship.position, c), reach = view.length(); view.normalize();
    for (const r of rocks) if (r.on) {
      // One that you have already passed must not block the view of the ship: it shrinks away.
      const along = tmp.subVectors(r.p, c).dot(view), off = Math.sqrt(Math.max(0, tmp.lengthSq() - along * along));
      const blocks = mode === 'play' && along - r.r * 0.6 < reach && tmp.subVectors(r.p, ship.position).dot(fwd) < r.r * 0.5 && off < r.r + 7 && along > -r.r;
      r.show += ((blocks ? 0 : 1) - r.show) * 0.3;
      if (r.show < 0.03) continue;
      const k = r.i % 3; rockMeshes[k].setMatrixAt(n[k]++, m4.compose(r.p, r.q, tmp.setScalar(r.r * r.grow * r.show)));
    }
    rockMeshes.forEach((m, k) => { m.count = n[k]; m.instanceMatrix.needsUpdate = true; });

    let i = 0;
    for (const s of shots.slice(0, 240)) {
      if (s.foe && tmp.subVectors(s.p, ship.position).dot(fwd) < -5) continue;      // already missed you: do not let it cover the ship
      q.setFromUnitVectors(tmp.set(0, 0, -1), s.dir);
      shotMesh.setMatrixAt(i, m4.compose(s.p, q, s.style ? tmp.set(4, 4, 0.36) : s.foe ? tmp.set(2.6, 2.6, 0.55) : ONE)); shotMesh.setColorAt(i++, col.set(s.foe ? (Math.floor(now / 60) % 2 ? s.style ? '#ffa21f' : '#ff3fc0' : s.style ? '#ffdf9a' : '#ffa8e4') : '#aef8ff'));
    }
    for (const e of enemies) if (e.beam) {                 // sniper line, then the beam itself
      const b = e.beam, len = e.p.distanceTo(b.to) + 6, w = b.stage === 'fire' ? RULES.beam.width * 1.6 * (1 - b.t / RULES.beam.fire * 0.6) : b.stage === 'warn' ? 1.4 : 0.5;
      q.setFromUnitVectors(tmp.set(0, 0, -1), tmp2.subVectors(b.to, e.p).normalize());
      shotMesh.setMatrixAt(i, m4.compose(tmp.copy(e.p).addScaledVector(tmp2, len / 2), q, V(w, w, len / 11)));
      shotMesh.setColorAt(i++, col.set(b.stage === 'aim' ? '#ff4b2e' : b.stage === 'warn' ? (Math.floor(now / 50) % 2 ? '#ffffff' : '#ff4b2e') : '#ffe08a'));
    }
    shotMesh.count = i; shotMesh.instanceMatrix.needsUpdate = true; shotMesh.instanceColor.needsUpdate = true;
    i = 0;
    for (const b of bits) { q.setFromEuler(new T.Euler(b.spin + b.life * 5, b.life * 7, 0)); bitMesh.setMatrixAt(i, m4.compose(b.p, q, tmp.setScalar(b.size * b.life / b.full))); bitMesh.setColorAt(i++, col.set(b.color)); }
    bitMesh.count = i; bitMesh.instanceMatrix.needsUpdate = true; bitMesh.instanceColor.needsUpdate = true;

    const line = dust.geometry.attributes.position, stretch = S.warp > 0 && !calm ? 0.35 : 0.028, wrap = v => ((v + 90) % 180 + 180) % 180 - 90;
    dustPos.forEach((p, k) => {
      p.set(c.x + wrap(p.x - c.x), c.y + wrap(p.y - c.y), c.z + wrap(p.z - c.z));
      line.setXYZ(k * 2, p.x, p.y, p.z); line.setXYZ(k * 2 + 1, p.x + vel.x * stretch, p.y + vel.y * stretch, p.z + vel.z * stretch);
    });
    line.needsUpdate = true;

    renderer.setRenderTarget(target); renderer.render(scene, camera);
    renderer.setRenderTarget(null); renderer.render(postScene, postCam);
    drawMarks();
  }
  function drawMarks() {
    g.clearRect(0, 0, W, H);
    if (mode !== 'play' || S.dead) return;
    const at = p => { tmp.copy(p).project(camera); return [Math.round((tmp.x + 1) * W / 2), Math.round((1 - tmp.y) * H / 2)]; };
    const seen = p => tmp.copy(p).applyMatrix4(camera.matrixWorldInverse).z < 0;
    for (const e of enemies) {
      const front = seen(e.p); let [x, y] = at(e.p);
      if (front && x > 4 && x < W - 4 && y > 4 && y < H - 4) {
        const s = Math.max(5, Math.round(e.k.r * H * 0.75 / e.p.distanceTo(camera.position))), c = Math.ceil(s / 2.5);
        g.fillStyle = e === lock ? '#ff4b2e' : '#ffb52e';
        for (const a of [-1, 1]) for (const b of [-1, 1]) { g.fillRect(a < 0 ? x - s : x + s - c, y + b * s, c, 1); g.fillRect(x + a * s, b < 0 ? y - s : y + s - c, 1, c + 1); }
        if (e.hp < e.max && !e.k.boss) { g.fillStyle = '#0008'; g.fillRect(x - s, y - s - 4, s * 2, 2); g.fillStyle = '#d6ef3c'; g.fillRect(x - s, y - s - 4, Math.ceil(s * 2 * Math.max(0, e.hp) / e.max), 2); }
      } else {                                         // arrow at the edge of the screen
        let dx = x - W / 2, dy = y - H / 2; if (!front) { dx = -dx; dy = -dy; }
        const k = Math.min((W / 2 - 12) / (Math.abs(dx) || 1), (H / 2 - 12) / (Math.abs(dy) || 1)), a = Math.atan2(dy, dx);
        g.fillStyle = '#ffb52e'; g.beginPath();
        for (const [r, o] of [[6, 0], [6, 2.5], [6, -2.5]]) g.lineTo(W / 2 + dx * k + Math.cos(a + o) * r, H / 2 + dy * k + Math.sin(a + o) * r);
        g.fill();
      }
    }
    const x = Math.round((zone.x + 1) * W / 2), y = Math.round((1 - zone.y) * H / 2), R = zoneSize * H / 2;
    g.fillStyle = S.jam > 0 ? '#8a7f86' : lock ? '#ff4b2e' : '#ffe9c4';
    for (let i = 0; i < 48; i++) if (i % 12 < 8) g.fillRect(Math.round(x + Math.cos((i - 3.5) * Math.PI / 24) * R), Math.round(y + Math.sin((i - 3.5) * Math.PI / 24) * R), 2, 2);
    g.fillRect(x, y, 1, 1);
  }
  const pips = (el, n, max) => { const key = n + '/' + max; if (el.dataset.n !== key) { el.dataset.n = key; el.replaceChildren(...Array.from({ length: max }, (_, i) => { const p = document.createElement('i'); p.className = i < n ? '' : 'off'; return p; })); } };
  function hud() {
    $('points').textContent = Math.floor(S.score).toLocaleString('en');
    $('chain').textContent = S.chain > 1 ? `x${S.chain}` : '';
    $('best').textContent = Math.max(table[0] || 0, Math.floor(S.score)).toLocaleString('en');
    $('threat').textContent = D.L + 1;
    const bar = (id, v) => { $(id).style.transform = `scaleX(${clamp(v, 0, 1)})`; };
    bar('heat', S.heat / 100); bar('boost', S.boost / 100); bar('roll', 1 - S.rollWait / RULES.roll.recharge);
    if (touch) {
      $('troll').style.setProperty('--v', 1 - S.rollWait / RULES.roll.recharge); $('tboost').style.setProperty('--v', S.boost / 100);
      $('tmissile').classList.toggle('empty', !S.missiles); if ($('tcount').textContent !== String(S.missiles)) $('tcount').textContent = S.missiles;
    }
    $('heat').className = S.jam > 0 ? 'hot' : '';
    pips($('shields'), S.shields, RULES.shields); pips($('missiles'), S.missiles, RULES.missiles.max);
    $('shields').className = S.shields ? '' : 'hot';
    $('boss').hidden = !boss; if (boss) { $('bossname').textContent = boss.name; bar('bosshp', boss.hp / boss.max); }
    $('flash').style.opacity = S.flash * 0.75;
  }

  // ---------------------------------------------------------------- Music
  // Each bar of a tune is eight half-beats: a note, "." to hold the last one, "-" for silence. Chords name one bar each.
  const TRACKS = {
    main: {                                            // heroic, D major; gets faster with the threat
      bpm: 138, rise: 26, bass: [0, 0, 7, 0, 0, 7, 12, 7], drums: { kick: 'x...x...x...x.x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' },
      chords: 'D A Bm G D C G A Bm G D A Bm G Em A',
      tune: `D5 . . A4 D5 . F#5 . | E5 . . C#5 A4 . . . | D5 . . B4 D5 . F#5 . | G5 . F#5 . E5 . D5 . |
             A5 . . F#5 D5 . A5 . | G5 . . E5 C5 . G5 . | F#5 . E5 . D5 . B4 . | E5 . . . A4 B4 C#5 E5 |
             F#5 . B5 . A5 F#5 . D5 | G5 . . F#5 D5 . B4 . | A5 . F#5 . D5 . E5 F#5 | E5 . . . - . C#5 D5 |
             F#5 . B5 . C#6 . B5 A5 | B5 . . G5 D5 . G5 . | G5 . F#5 . E5 . G5 . | A5 . . . A5 B5 C#6 .`,
    },
    boss: {                                            // dark, D minor, with a galloping bass
      bpm: 156, rise: 20, bass: [0, 0, 0, 0, 1, 0, 0, 0], gallop: true, drums: { kick: 'x..xx.x.x..xx.x.', snare: '....x.......x.xx', hat: 'xxx.xxx.xxx.xxx.' },
      chords: 'Dm Dm Eb Dm Bb C Dm A',
      tune: `D5 . Eb5 D5 . A4 . . | D5 . F5 . Eb5 . D5 . | Eb5 . G5 . F5 Eb5 . Bb4 | D5 . . . - . A4 C5 |
             F5 . . D5 Bb4 . F5 . | G5 . . E5 C5 . G5 . | A5 . G#5 A5 . F5 . D5 | C#5 . E5 . A5 . . .`,
    },
    over: {                                            // plays once
      bpm: 104, rise: 0, once: true, bass: [0, -1, -1, -1, 0, -1, -1, -1], drums: {},
      chords: 'Dm Bb Gm Dm', tune: 'A5 . F5 . D5 . F5 . | E5 . D5 . Bb4 . . . | A4 . G4 . Bb4 . A4 . | D4 . . . . . . .',
    },
  };
  const midi = n => { const [, l, a, o] = /^([A-G])([#b]?)(\d)$/.exec(n); return 12 * (+o + 1) + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[l] + (a === '#' ? 1 : a === 'b' ? -1 : 0); };
  const hz = m => 440 * 2 ** ((m - 69) / 12);
  for (const t of Object.values(TRACKS)) {
    const cells = t.tune.split(/[\s|]+/).filter(Boolean);
    t.notes = cells.map((c, i) => { if (c === '.' || c === '-') return null; let len = 1; while (cells[i + len] === '.') len++; return [midi(c), len]; });
    t.roots = t.chords.split(' ').map(c => { const minor = c.endsWith('m'); return { root: midi((minor ? c.slice(0, -1) : c) + '2'), tones: minor ? [0, 3, 7, 12] : [0, 4, 7, 12] }; });
    if (t.notes.length !== t.roots.length * 8) throw new Error('A tune needs eight half-beats for each chord');
  }

  // ---------------------------------------------------------------- Sound (all made in code)
  const sound = (() => {
    let ac = null, out, noise, muted = false;
    const tone = (type, a, b, len, vol, when = 0) => {
      if (!ac || muted) return; const t = ac.currentTime + when, o = ac.createOscillator(), v = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + len);
      v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.0008, t + len); o.connect(v).connect(out); o.start(t); o.stop(t + len);
    };
    const hiss = (freq, end, len, vol) => {
      if (!ac || muted) return; const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain();
      s.buffer = noise; s.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(end, t + len);
      v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.0008, t + len); s.connect(f).connect(v).connect(out); s.start(t); s.stop(t + len);
    };
    // Music goes through its own volume, below the effects.
    let band, track = null, at = 0, nextAt = 0;
    const voice = (type, m, t, len, vol, detune = 0) => {
      const o = ac.createOscillator(), v = ac.createGain(); o.type = type; o.frequency.value = hz(m); o.detune.value = detune;
      v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(vol, t + 0.008); v.gain.setValueAtTime(vol * 0.75, t + len * 0.6); v.gain.linearRampToValueAtTime(0, t + len);
      o.connect(v).connect(band); o.start(t); o.stop(t + len + 0.01);
    };
    const thud = (t, vol) => { const o = ac.createOscillator(), v = ac.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.11); v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.001, t + 0.14); o.connect(v).connect(band); o.start(t); o.stop(t + 0.15); };
    const shh = (t, freq, len, vol) => { const n = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain(); n.buffer = noise; f.type = 'highpass'; f.frequency.value = freq; v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.001, t + len); n.connect(f).connect(v).connect(band); n.start(t, Math.random() * 0.5); n.stop(t + len); };
    // Schedules one sixteenth of a bar at time t.
    function sixteenth(T, i, t, len) {
      const half = Math.floor(i / 2) % T.notes.length, bar = T.roots[Math.floor(half / 8)], s = i % 16;
      if (i % 2 === 0) {
        const n = T.notes[half];
        if (n) { const long = n[1] * len * 2 * 0.94; voice('square', n[0], t, long, 0.075, -5); voice('square', n[0], t, long, 0.05, 7); if (T !== TRACKS.over) voice('square', n[0] - 12, t, long, 0.03); }
        const b = T.bass[half % 8]; if (b >= 0) voice('triangle', bar.root + b, t, len * (T.once ? 7 : 1.8), 0.32);
      } else if (T.gallop) voice('triangle', bar.root, t, len * 0.8, 0.24);
      if (!T.once) voice('square', bar.root + 24 + bar.tones[[0, 1, 2, 3, 2, 1, 2, 1][i % 8]], t, len * 0.7, 0.022);
      else if (s === 0) bar.tones.forEach(n => voice('triangle', bar.root + 24 + n, t, len * 15, 0.06));
      const hit = k => T.drums[k]?.[s] === 'x';
      if (hit('kick')) thud(t, 0.5);
      if (hit('snare')) { shh(t, 1400, 0.13, 0.17); voice('triangle', 50, t, 0.06, 0.15); }
      if (hit('hat')) shh(t, 7000, 0.035, s % 4 === 0 ? 0.05 : 0.03);
    }
    return {
      wake() {
        if (ac) return ac.resume();
        try {
          ac = new AudioContext(); out = ac.createGain(); out.gain.value = 0.5; out.connect(ac.destination); band = ac.createGain(); band.gain.value = 0.62; band.connect(out);
          noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        } catch { ac = null; }
      },
      mute() { muted = !muted; return muted; },
      music() {                                        // called every frame; stays a moment ahead of the clock
        if (!ac || muted) return;
        const want = mode === 'gameover' || (mode === 'play' && S.dead) ? 'over' : mode !== 'play' ? null : boss ? 'boss' : 'main';
        if (want !== track) { track = want; at = 0; nextAt = Math.max(nextAt, ac.currentTime + 0.03); }
        if (!track) return;
        const T = TRACKS[track], total = T.notes.length * 2;
        if (nextAt < ac.currentTime) nextAt = ac.currentTime + 0.02;
        while (nextAt < ac.currentTime + 0.15) {
          if (T.once && at >= total) return;
          const len = 15 / (T.bpm + T.rise * (1 - Math.exp(-D.L / 8)));
          sixteenth(T, at, nextAt, len); at = T.once ? at + 1 : (at + 1) % total; nextAt += len;
        }
      },
      laser: () => tone('square', 1250, 240, 0.1, 0.07), enemy: () => tone('sawtooth', 420, 110, 0.16, 0.06), tick: () => tone('square', 220, 160, 0.04, 0.06),
      boom: k => { hiss(1800, 60, 0.35 + k * 0.6, 0.35 + k * 0.3); tone('sine', 130, 30, 0.3 + k * 0.4, 0.35); },
      hurt: () => { hiss(3000, 200, 0.22, 0.4); tone('sawtooth', 190, 60, 0.25, 0.2); }, missile: () => { hiss(400, 3500, 0.6, 0.25); },
      pickup: () => [523, 784, 1047].forEach((f, i) => tone('square', f, f, 0.09, 0.08, i * 0.07)), jam: () => tone('sawtooth', 700, 90, 0.5, 0.12),
      roll: () => { hiss(700, 3000, 0.3, 0.22); tone('triangle', 260, 620, 0.3, 0.12); }, launch: () => tone('square', 130, 330, 0.35, 0.1),
      charge: () => tone('sawtooth', 160, 900, 1.9, 0.07), beam: () => { tone('sawtooth', 1500, 120, 0.4, 0.2); hiss(5000, 300, 0.4, 0.3); },
      alarm: () => [0, 0.28, 0.56].forEach(w => tone('square', 392, 311, 0.22, 0.12, w)),
      warp: () => { tone('sawtooth', 80, 1400, 1.1, 0.12); hiss(300, 6000, 1.2, 0.3); },
    };
  })();

  // ---------------------------------------------------------------- Screens and controls
  function setMode(m) { mode = m; document.body.classList.remove('menu', 'play', 'pause', 'gameover'); document.body.classList.add(m); }
  function showPanel(m, title, lead, button, final = '') {
    setMode(m); $('title').textContent = title; $('lead').textContent = lead; $('final').textContent = final; $('go').textContent = button;
    $('table').replaceChildren(...table.map(n => Object.assign(document.createElement('li'), { textContent: n.toLocaleString('en') })));
    $('flash').style.opacity = 0; input.fire = input.boost = input.brake = false; input.roll = input.missile = false; input.keys.set(0, 0, 0); input.stick.set(0, 0, 0); held.clear(); letGo();
    shownAt = performance.now();
    if (m !== 'pause') $('go').blur();
  }
  function launch() {
    if (touch && mode === 'gameover' && performance.now() - shownAt < 700) return;      // a thumb still on the screen must not restart
    sound.wake(); goWide();
    if (mode === 'pause') { setMode('play'); return; }
    reset(); input.gx = input.gy = 0; input.missile = input.roll = false; $('pops').replaceChildren(); setMode('play'); say(SECTORS[0].name, 2);
    $('go').blur();
  }
  const pause = () => { if (mode === 'play' && !S.dead) showPanel('pause', 'Paused', 'The outlaws are waiting politely.', 'Resume', `Score so far: ${Math.floor(S.score).toLocaleString('en')}`); };
  $('go').addEventListener('click', launch);

  const held = new Set();
  function keysChanged() {
    const h = action => held.has(action) ? 1 : 0;
    input.keys.set(h('right') - h('left'), h('up') - h('down'), 0);
    if (input.stick.lengthSq() > 0) input.keys.copy(input.stick);
    if (input.keys.lengthSq() > 1) input.keys.normalize();
    input.fire = !!h('laser'); input.boost = !!h('boost'); input.brake = !!h('brake');
  }
  addEventListener('keydown', e => {
    const action = ACTION[e.code];
    if (!action || e.ctrlKey || e.metaKey || e.altKey) return;
    if (touch && !matchMedia('(pointer: coarse)').matches) { touch = false; document.body.classList.remove('touch', 'turn'); resize(); }   // a laptop with a touch screen, back on the keyboard
    if (action === 'mute') { if (e.repeat) return; const off = sound.mute(); if (mode === 'play') pop(off ? 'Sound off' : 'Sound on'); return; }
    if (action === 'full') { if (!e.repeat) switchFull(); return; }
    if (mode !== 'play') {
      if (action === 'start' || (action === 'pause' && mode === 'pause')) { e.preventDefault(); if (!e.repeat) launch(); }
      else if (action === 'laser') e.preventDefault();       // still holding fire when the ship is lost must not restart
      return;
    }
    e.preventDefault();
    if (e.repeat) return;
    if (action === 'pause') return pause();
    if (action === 'missile' || action === 'roll') input[action] = true;
    held.add(action); keysChanged();
  });
  addEventListener('keyup', e => { if (ACTION[e.code] === 'laser') e.preventDefault(); if (held.delete(ACTION[e.code])) keysChanged(); });
  addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  // The mouse has no part in the game: during a run every button does nothing.
  for (const t of ['mousedown', 'mouseup', 'click', 'auxclick', 'dblclick', 'dragstart']) addEventListener(t, e => { if (mode === 'play') e.preventDefault(); }, { passive: false });
  addEventListener('contextmenu', e => e.preventDefault());

  // ---------------------------------------------------------------- Touch: joystick on the left, buttons on the right
  let stickFinger = null, sx = 0, sy = 0, shownAt = 0;
  const REACH = 34, pressed = new Map();                    // finger id -> button
  function useTouch() { if (!touch) { touch = true; resize(); } document.body.classList.add('touch'); }
  if (touch) useTouch();
  addEventListener('touchstart', e => { useTouch(); if (mode === 'play') e.preventDefault(); }, { passive: false });
  addEventListener('touchmove', e => { if (mode === 'play') e.preventDefault(); }, { passive: false });
  addEventListener('gesturestart', e => e.preventDefault());

  function moveStick(x, y) {
    let dx = (x - sx) / REACH / scale, dy = (y - sy) / REACH / scale; const len = Math.hypot(dx, dy);
    if (len > 1) {                                           // the joystick follows a thumb that slides past its edge
      dx /= len; dy /= len; sx = x - dx * REACH * scale; sy = y - dy * REACH * scale;
      $('stick').style.left = `${sx}px`; $('stick').style.top = `${sy}px`;
    }
    $('knob').style.transform = `translate(${dx * REACH * scale}px, ${dy * REACH * scale}px)`;
    const push = Math.min(1, len) < 0.14 ? 0 : 1;            // small dead spot in the middle
    input.stick.set(dx * push, -dy * push, 0); keysChanged();
  }
  function letGo() {
    stickFinger = null; input.stick.set(0, 0, 0);
    $('stick').style.left = $('stick').style.top = $('knob').style.transform = '';
    for (const b of pressed.values()) b.classList.remove('down');
    pressed.clear();
  }
  $('stickarea').addEventListener('pointerdown', e => {
    if (mode !== 'play' || stickFinger !== null || e.pointerType === 'mouse') return;
    stickFinger = e.pointerId; $('stickarea').setPointerCapture(e.pointerId);
    // The joystick appears under the thumb, wherever it lands.
    sx = Math.max(e.clientX, 44 * scale); sy = Math.min(e.clientY, innerHeight - 44 * scale);
    $('stick').style.left = `${sx}px`; $('stick').style.top = `${sy}px`; moveStick(e.clientX, e.clientY);
  });
  $('stickarea').addEventListener('pointermove', e => { if (e.pointerId === stickFinger) moveStick(e.clientX, e.clientY); });
  for (const b of document.querySelectorAll('#touch [data-do]')) b.addEventListener('pointerdown', e => {
    if (mode !== 'play' || e.pointerType === 'mouse') return;
    const action = b.dataset.do;
    if (action === 'pause') return pause();
    b.setPointerCapture(e.pointerId); pressed.set(e.pointerId, b); b.classList.add('down');
    if (action === 'missile' || action === 'roll') input[action] = true;
    held.add(action); keysChanged();
  });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => {
    if (e.pointerId === stickFinger) { stickFinger = null; input.stick.set(0, 0, 0); $('stick').style.left = $('stick').style.top = $('knob').style.transform = ''; keysChanged(); }
    const b = pressed.get(e.pointerId);
    if (b) { pressed.delete(e.pointerId); b.classList.remove('down'); held.delete(b.dataset.do); keysChanged(); }
  });
  // Full screen. The corner button and the F key switch it; launching on a phone asks for it too.
  // iPhone browsers keep it from web pages. There, the game added to the home screen opens without browser bars.
  const page = document.documentElement, askFull = page.requestFullscreen || page.webkitRequestFullscreen;
  const fullNow = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const fromHome = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || (touch && matchMedia('(display-mode: fullscreen)').matches);
  let wantFull = true, leaving = false;
  async function goFull() {
    if (!askFull || !(document.fullscreenEnabled || document.webkitFullscreenEnabled)) return false;
    try { await askFull.call(page, { navigationUI: 'hide' }); } catch { return false; }
    for (let i = 0; i < 10 && !fullNow(); i++) await new Promise(done => setTimeout(done, 100));      // some browsers accept and then do nothing
    if (!fullNow()) return false;
    if (touch) try { await screen.orientation.lock('landscape'); } catch { /* the phone keeps its own rotation */ }
    return true;
  }
  function goWide() { if (touch && wantFull && !fullNow() && !fromHome) goFull(); }
  async function switchFull() {
    if (fromHome) return;
    if (fullNow()) { wantFull = false; leaving = true; (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    wantFull = true;
    if (!await goFull()) { pause(); fullHelp(); }
  }
  function fullHelp() {
    const iphone = /iPhone|iPod/.test(navigator.userAgent), inside = window.top !== window;
    const [lead, steps] = inside ? ['The game is inside another page here, which keeps it from covering the screen.', ['Open huynguyen2305.github.io/CometRangers', 'Press Full screen there.']]
      : iphone ? ['iPhone browsers do not let a web page cover their bars. The home screen can:', ['Tap the Share button.', 'Choose Add to Home Screen.', 'Start the game from its new icon.']]
      : touch ? ['This browser does not let the game cover the screen.', ['Open this page in Chrome.', 'Tap Full screen there.']]
      : ['This browser did not let the game cover the screen. Its own shortcut can:', ['Windows or Linux: press F11.', 'Mac: press Control, Command and F.']];
    $('helplead').textContent = lead; $('helpsteps').replaceChildren(...steps.map(t => Object.assign(document.createElement('li'), { textContent: t })));
    document.body.classList.add('help');
  }
  function fullChanged() {
    const on = fullNow(); document.body.classList.toggle('full', on); $('fulltext').textContent = on ? 'Exit full screen' : 'Full screen';
    if (!on && !leaving) pause();                            // Esc or the phone's back gesture: stop, rather than fly on in a changed window
    leaving = false; resize();
  }
  for (const t of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(t, fullChanged);
  if (fromHome) document.body.classList.add('fromhome');
  $('fullbtn').addEventListener('click', () => { $('fullbtn').blur(); switchFull(); });
  $('gotit').addEventListener('click', () => document.body.classList.remove('help'));
  const upright = matchMedia('(orientation: portrait)');
  let uprightOk = false;
  function checkTurn() {
    const ask = touch && upright.matches && !uprightOk;
    document.body.classList.toggle('turn', ask); if (ask) pause();
  }
  upright.addEventListener('change', checkTurn);
  $('stay').addEventListener('click', () => { uprightOk = true; checkTurn(); });
  addEventListener('touchstart', checkTurn, { passive: true });
  $('soundbtn').addEventListener('click', () => { $('soundbtn').textContent = sound.mute() ? 'Sound off' : 'Sound on'; });

  // If a phone cannot keep up, draw a slightly coarser picture instead of slowing down.
  let slow = 0;
  function watchSpeed(ms) {
    if (!touch || coarser > 1.6 || mode !== 'play') return;
    slow = clamp(slow + (ms > 24 ? ms : -ms * 2), 0, 2500);
    if (slow >= 2500) { slow = 0; coarser *= 1.25; resize(); }
  }

  $('keys').replaceChildren(...[
    [['up', 'left', 'down', 'right'].map(keyName).join(' '), 'glide up, left, down, right'], [`Hold ${keyName('laser')}`, 'lasers, aimed for you'], [keyName('missile'), 'homing missile'],
    [keyName('roll'), 'dodge roll'], [`${keyName('boost')} / ${keyName('brake')}`, 'boost, brake'], [`${keyName('pause')} / ${keyName('mute')}`, 'pause, mute'], [keyName('full'), 'full screen'],
  ].map(row => { const d = document.createElement('div'); row.forEach((t, i) => d.append(Object.assign(document.createElement(i ? 'dd' : 'dt'), { textContent: t }))); return d; }));

  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0); if (last) watchSpeed(now - last); last = now;
    if (mode === 'pause') return;
    step(dt); placeCamera(dt); draw(now); sound.music();
    if (mode === 'play') hud();
  }
  checkTurn();
  reset(); showPanel('menu', 'Comet Rangers', $('lead').textContent, 'Launch');
  requestAnimationFrame(frame);
  // For tests and tuning from the browser console.
  window.game = { S, camera, input, difficulty, step, placeCamera, launch, rocks, ship, fwd, up, right, vel, get enemies() { return enemies; }, get shots() { return shots; }, get mode() { return mode; }, get lock() { return lock; }, get D() { return D; }, get coarser() { return coarser; }, draw, get boss() { return boss; }, get mines() { return mines; }, get missiles() { return missiles; }, RULES, KINDS, hurt, addEnemy, setSector };
}
