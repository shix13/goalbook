/* Goalbook's toy companions. The same models drive the portraits and the playroom. */
import * as THREE from "./pets/three.module.min.js";
const names = { dog: "Biscuit", cat: "Miso", bird: "Kiwi", lizard: "Ziggy" };
const types = { dog: "Puppy", cat: "Kitten", bird: "Parrot", lizard: "Gecko" };
const pi = Math.PI,
  sin = Math.sin,
  cos = Math.cos;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const cream = 0xfff1d8,
  ink = 0x291d2b,
  teal = 0x008c86;
// Soft studio lighting at the vertices keeps the fragment pass inexpensive.
function vinyl(color, map = null, gloss = 0, batch = false) {
  const T = THREE;
  return new T.ShaderMaterial({
    defines: map ? { PAINT: 1 } : batch ? { BATCH: 1 } : {},
    uniforms: {
      tint: { value: new T.Color(color).convertLinearToSRGB() },
      paint: { value: map },
      gloss: { value: gloss }
    },
    vertexShader: `
      #ifdef BATCH
        attribute vec4 finish;
        #define tint finish.rgb
        #define gloss finish.a
      #else
      uniform vec3 tint;
      uniform float gloss;
      #endif
      varying vec3 base, light;
      varying vec2 tc;
      void main(){
        vec4 v=modelViewMatrix*vec4(position,1.);
        vec3 n=normalize(normalMatrix*normal);
        vec3 viewDir=normalize(-v.xyz);
        float sun=dot(n,vec3(-.48,.69,.54));
        float edge=pow(1.-clamp(dot(n,viewDir),0.,1.),2.);
        float rim=max(0.,dot(n,vec3(.76,.56,-.32)));
        float sheen=pow(max(0.,dot(n,vec3(-.32,.51,.798))),16.);
        float bounce=max(0.,-n.y);
        base=tint*(vec3(.68,.615,.67)+vec3(.375,.42,.35)*smoothstep(-.57,.91,sun));
        light=vec3(.085,.042,.018)*bounce*bounce+vec3(.32,.36,.33)*rim*rim
             +vec3(.125,.15,.16)*edge+vec3(.96,.95,.84)*sheen*(.115+gloss*.38);
        tc=uv;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: `
      varying vec3 base, light;
      varying vec2 tc;
      uniform sampler2D paint;
      void main(){
        vec3 c=base;
        #ifdef PAINT
          c*=texture2D(paint,tc).rgb;
        #endif
        gl_FragColor=vec4(c+light,1.);
      }`
  });
}
function model(kind) {
  const T = THREE,
    toy = new T.Group();
  const dog = kind === "dog",
    cat = kind === "cat",
    bird = kind === "bird",
    liz = kind === "lizard";
  const fur = dog ? 0xffaf45 : cat ? 0x899aca : bird ? 0x28c1a6 : 0xa2d543;
  const dark = dog ? 0xd97022 : cat ? 0x415386 : bird ? 0x148881 : 0x6cac38;
  const belly = bird ? 0xffce32 : liz ? 0xffed9a : cream;
  function group(p, x, y, z) {
    const o = new T.Group();
    p.add(o);
    o.position.set(x, y, z);
    return o;
  }
  const colors = new Map(),
    spheres = new Map();
  function mesh(p, g, color, x, y, z) {
    if (!colors.has(color)) colors.set(color, vinyl(color, null, color === ink ? 0.75 : color === 0xffc226 ? 0.55 : 0));
    const o = new T.Mesh(g, colors.get(color));
    o.position.set(x, y, z);
    p.add(o);
    return o;
  }
  function oval(p, c, x, y, z, w, h, d, angle = 0) {
    const size = Math.max(w, h, d);
    const n = size >= 1 ? 44 : size > 0.5 ? 26 : size > 0.24 ? 18 : size > 0.08 ? 14 : 10;
    if (!spheres.has(n)) spheres.set(n, new T.SphereGeometry(1, n, Math.round(n * 0.67)));
    const o = mesh(p, spheres.get(n), c, x, y, z);
    o.scale.set(w, h, d);
    o.rotation.z = angle;
    return o;
  }
  function stroke(p, c, points, r) {
    const curve = new T.CatmullRomCurve3(points.map(v => new T.Vector3(...v)));
    return mesh(p, new T.TubeGeometry(curve, r < 0.03 ? 6 : 28, r, r < 0.03 ? 6 : 12), c, 0, 0, 0);
  }
  const body = group(toy, 0, 0, 0),
    tail = group(body, 0, 0.46, -0.28);
  if (bird) {
    for (const i of [-1, 0, 1]) oval(tail, dark, i * 0.15, 0.06, -0.45, 0.14, 0.1, 0.54).rotation.y = -i * 0.25;
  } else {
    const path = liz
      ? [
          [0, 0, 0],
          [-0.66, -0.16, -0.22],
          [-1.1, 0.04, -0.12],
          [-1.15, 0.54, 0.02],
          [-0.86, 0.68, 0.07],
          [-0.76, 0.45, 0.12],
          [-0.9, 0.34, 0.17]
        ]
      : [
          [0, 0, 0],
          [-0.53, -0.13, -0.2],
          [-0.88, 0.03, -0.16],
          [-1, 0.35, 0],
          [-0.88, 0.58, 0.14]
        ];
    const r = liz ? 0.117 : 0.16;
    stroke(tail, fur, path, r);
    oval(tail, dog ? cream : fur, ...path.at(-1), r * 1.04, r * 1.04, r * 1.04);
    // Paint stripes around the tail instead of intersecting it with extra meshes.
    if (cat) tail.children[0].userData.striped = true;
  }
  oval(body, fur, 0, 0.59, 0, 0.66, 0.63, 0.55);
  oval(body, belly, 0, 0.56, 0.18, 0.53, 0.55, 0.423);
  const arms = [],
    ears = [],
    eyes = [];
  for (const i of [-1, 1]) {
    if (!bird) oval(body, fur, i * 0.46, 0.29, 0.04, 0.32, 0.28, 0.4);
    const paw = group(body, i * (bird ? 0.56 : 0.345), 0.785, 0.34);
    arms.push(paw);
    if (bird) {
      for (let n = 0; n < 3; n++)
        oval(
          paw,
          n === 1 ? dark : fur,
          i * (0.14 - n * 0.05),
          -0.21 - n * 0.068,
          -n * 0.07,
          0.145,
          0.285,
          0.175,
          i * 0.48
        );
      oval(paw, fur, 0, -0.05, 0, 0.195, 0.245, 0.175, i * 0.5);
    } else {
      oval(paw, fur, 0, -0.26, 0.075, 0.18, 0.335, 0.188, i * 0.09);
      oval(paw, liz ? fur : cream, 0, -0.59, 0.205, 0.215, 0.19, 0.241);
      for (const j of [-1, 0, 1]) oval(paw, liz ? 0xc3ee5d : cream, j * 0.102, -0.625, 0.347, 0.069, 0.087, 0.093);
    }
    if (bird || liz)
      for (const j of [-1, 0, 1])
        oval(body, bird ? 0xff8045 : fur, i * 0.285 + j * 0.107, 0.105, 0.385, 0.092, 0.106, 0.21);
  }
  // Teal kerchief with a rounded, extruded North Star charm.
  oval(body, teal, 0, 0.957, 0.005, 0.697, 0.22, 0.64);
  const scarf = new T.Shape();
  scarf.moveTo(-0.38, 0.935);
  scarf.quadraticCurveTo(-0.02, 0.49, 0.085, 0.63);
  scarf.lineTo(0.38, 0.935);
  scarf.quadraticCurveTo(0, 0.89, -0.38, 0.935);
  mesh(
    body,
    new T.ExtrudeGeometry(scarf, { depth: 0.044, bevelSize: 0.024, bevelThickness: 0.021, bevelSegments: 3 }),
    0x007e80,
    0,
    0,
    0.566
  );
  const star = new T.Shape();
  for (let j = 0; j < 10; j++) {
    const a = (j * pi) / 5,
      r = j % 2 ? 0.089 : 0.156;
    star[j ? "lineTo" : "moveTo"](r * sin(a), r * cos(a));
  }
  star.closePath();
  mesh(
    body,
    new T.ExtrudeGeometry(star, { depth: 0.04, bevelSize: 0.021, bevelThickness: 0.018, bevelSegments: 4 }),
    0xffbf19,
    0,
    0.86,
    0.642
  );
  const head = group(body, 0, 1.68, 0.018);
  const face = oval(head, fur, 0, 0, 0, 1, 0.76, 0.82);
  const pos = face.geometry.attributes.position;
  for (let k = 0; k < pos.count; k++) {
    const y = pos.getY(k),
      f = 1 - 0.115 * y;
    pos.setXYZ(k, pos.getX(k) * f, y, pos.getZ(k) * f);
  }
  face.geometry.computeVertexNormals();
  // A painted vinyl surface wraps around the head, including its rear.
  const tex = document.createElement("canvas");
  tex.width = 1024;
  tex.height = 512;
  const ctx = tex.getContext("2d");
  ctx.scale(2 / 3, 2 / 3);
  ctx.fillStyle = "#" + fur.toString(16);
  ctx.fillRect(0, 0, 1536, 768);
  function patch(x, y, w, h, c, angle = 0) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, angle, 0, pi * 2);
    ctx.fill();
  }
  if (dog) {
    ctx.fillStyle = "#fff1d8";
    ctx.beginPath();
    ctx.moveTo(318, -4);
    ctx.bezierCurveTo(352, 189, 365, 303, 313, 415);
    ctx.lineTo(455, 415);
    ctx.bezierCurveTo(403, 303, 416, 189, 450, -4);
    ctx.fill();
  }
  if (cat) for (const i of [-1, 0, 1]) patch(384 + i * 84, 105, 22, 123, "#415386", i * 0.17);
  if (liz)
    for (const [x, y, r] of [
      [380, 88, 59],
      [286, 156, 36],
      [484, 153, 39],
      [590, 210, 17],
      [185, 225, 19],
      [993, 236, 36],
      [1190, 194, 54],
      [1276, 302, 23]
    ])
      patch(x, y, r * 1.35, r, "#e4f68a");
  if (bird) for (const i of [-1, 1]) patch(384 + i * 83, 453, 160, 225, "#ffda4b", i * 0.22);
  else patch(384, 667, 330, liz ? 228 : 238, liz ? "#ffed9a" : "#fff1d8");
  if (cat)
    for (const i of [-1, 1])
      for (let j = 0; j < 2; j++) patch(384 + i * 328, 360 + j * 52, 110, 16, "#415386", i * (j - 0.5) * 0.46);
  function blush(x, y, w, h, c) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w, h);
    const tone = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    tone.addColorStop(0, c);
    tone.addColorStop(1, c.slice(0, 7) + "00");
    ctx.fillStyle = tone;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  for (const i of [-1, 1]) {
    blush(384 + i * 103, 375, 46, 70, "#6228347a");
    blush(384 + i * 156, 422, 54, 27, "#ff726b99");
    if (dog) blush(384 + i * 305, 332, 100, 240, "#8b3c127a");
  }
  blush(384, 469, 119, 87, "#a74b3047");
  const map = new T.CanvasTexture(tex);
  face.material = vinyl(0xffffff, map);
  for (const i of [-1, 1]) {
    const ear = group(head, i * 0.68, 0.478, 0);
    ears.push(ear);
    if (dog) {
      oval(ear, 0xf69732, i * 0.223, -0.398, 0.043, 0.339, 0.624, 0.4, i * 0.44);
    }
    if (cat) {
      const outline = new T.Shape();
      outline.moveTo(-0.36, 0);
      outline.quadraticCurveTo(0, 0.92, 0.15, 0.63);
      outline.quadraticCurveTo(0.31, 0.33, 0.25, -0.12);
      outline.lineTo(-0.36, 0);
      for (const c of [fur, 0xff9b99]) {
        const tip = mesh(
          ear,
          new T.ExtrudeGeometry(outline, { depth: 0.075, bevelSize: 0.074, bevelThickness: 0.084, bevelSegments: 6 }),
          c,
          0,
          c === fur ? -0.203 : -0.088,
          c === fur ? 0 : 0.126
        );
        tip.scale.set(i * (c === fur ? 1 : 0.62), c === fur ? 1 : 0.61, 1);
      }
    }
    const eye = group(head, i * 0.397, 0.044, 0.748);
    eye.rotation.y = i * 0.315;
    eyes.push(eye);
    oval(eye, 0x553337, 0, -0.006, 0, 0.107, 0.154, 0.057);
    oval(eye, 0x211928, 0, 0.008, 0.012, 0.099, 0.139, 0.058);
    oval(eye, 0xffffff, -0.026, 0.067, 0.066, 0.029, 0.032, 0.013);
    oval(eye, 0xffe5cb, 0.036, -0.051, 0.065, 0.013, 0.014, 0.008);

    if (cat)
      for (let j = 0; j < 2; j++)
        stroke(
          head,
          ink,
          [
            [i * 0.59, -0.205 - j * 0.062, 0.701],
            [i * 0.772, -0.169 - j * 0.12, 0.622],
            [i * 0.96, -0.135 - j * 0.17, 0.5]
          ],
          0.017
        );
  }
  if (bird) {
    for (let j = 0; j < 3; j++)
      oval(head, fur, -0.18 + j * 0.12, 0.725 - j * 0.052, -0.018, 0.14, 0.31, 0.147, 1.06 - j * 0.31);
    oval(head, 0xff7839, 0, -0.105, 0.797, 0.167, 0.138, 0.192);
    oval(head, 0xd75c32, 0, -0.211, 0.79, 0.117, 0.114, 0.13);
  } else {
    if (!liz) for (const i of [-1, 1]) oval(head, cream, i * 0.139, -0.155, 0.751, 0.242, 0.178, 0.106);
    oval(head, 0x562335, 0, -0.266, 0.8, 0.165, 0.15, 0.042);
    oval(head, 0xff7787, 0, -0.338, 0.828, 0.105, 0.075, 0.032);
    if (!liz) {
      for (const i of [-1, 1]) oval(head, cream, i * 0.106, -0.157, 0.806, 0.128, 0.093, 0.074);
      oval(head, cat ? 0xe78773 : ink, 0, -0.087, 0.872, 0.108, 0.072, 0.054);
    } else for (const i of [-1, 1]) oval(head, 0x638430, i * 0.053, -0.061, 0.834, 0.019, 0.022, 0.012);
  }
  // Bake solid colors and gentle contact shading into one indexed mesh per moving joint.
  const coating = vinyl(0xffffff, null, 0, true),
    v = new T.Vector3(),
    normal = new T.Vector3();
  for (const joint of [body, head, tail, ...ears, ...eyes, ...arms]) {
    const parts = joint.children.filter(o => o.isMesh && o !== face);
    if (!parts.length) continue;
    const positions = [],
      normals = [],
      finishes = [],
      indices = [];
    for (const part of parts) {
      part.updateMatrix();
      const matrix = part.matrix,
        nmat = new T.Matrix3().getNormalMatrix(matrix);
      const { position, normal: ns } = part.geometry.attributes,
        ix = part.geometry.index;
      const { tint, gloss } = part.material.uniforms,
        color = tint.value;
      const offset = positions.length / 3;
      for (let j = 0; j < position.count; j++) {
        v.fromBufferAttribute(position, j).applyMatrix4(matrix);
        normal.fromBufferAttribute(ns, j).applyMatrix3(nmat).normalize();
        let ao = 1;
        if (joint === body) {
          ao -= 0.22 * Math.exp(-((v.y - 1) ** 2) * 19) + 0.13 * Math.exp(-v.y * 7);
          if (v.z > 0.62) ao = 1;
        } else if (arms.includes(joint)) ao -= 0.19 * Math.max(0, 1 + v.y * 2.1) + 0.17 * Math.max(0, -v.y - 0.62) * 5;
        else if (joint === tail) ao -= 0.22 * Math.max(0, 1 - Math.abs(v.x));
        positions.push(v.x, v.y, v.z);
        normals.push(normal.x, normal.y, normal.z);
        const band = part.userData.striped && [11, 12, 13, 14, 19, 20, 21, 22].includes(Math.floor(j / 13));
        finishes.push(
          color.r * ao * (band ? 0.55 : 1),
          color.g * ao * (band ? 0.6 : 1),
          color.b * ao * (band ? 0.75 : 1),
          gloss.value
        );
      }
      const flip = matrix.determinant() < 0;
      for (let j = 0; j < (ix?.count ?? position.count); j += 3) {
        const a = ix ? ix.getX(j) : j,
          b = ix ? ix.getX(j + 1) : j + 1,
          c = ix ? ix.getX(j + 2) : j + 2;
        indices.push(offset + a, offset + (flip ? c : b), offset + (flip ? b : c));
      }
      joint.remove(part);
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    g.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
    g.setAttribute("finish", new T.Float32BufferAttribute(finishes, 4));
    g.setIndex(indices);
    joint.add(new T.Mesh(g, coating));
  }
  return { toy, head, arms, ears, tail, eyes };
}
export function open(kind, getState, feedPet) {
  if (document.getElementById("toy-room")) return;
  const room = document.createElement("dialog");
  room.id = "toy-room";
  room.setAttribute("aria-labelledby", "toy-name");
  room.addEventListener("click", e => {
    if (e.target.closest("#badge-pop a")) room.close();
    e.stopPropagation();
  });
  room.addEventListener("keydown", e => e.stopPropagation());
  room.innerHTML = `<div class="toy-top"><div><small>★ &nbsp; GOALBOOK &nbsp; / &nbsp; PLAYROOM</small><h2 id="toy-name"></h2></div><button aria-label="Close playroom" class="toy-close">×</button></div>
    <div class="toy-stage"><canvas tabindex="0" aria-label="Drag or use arrow keys to rotate. Pinch or use plus and minus to zoom. Tap or press Enter to pet."></canvas><div class="toy-response" role="status"></div>
    <div class="toy-camera"><button aria-label="Zoom out">−</button><button aria-label="Reset view">↺</button><button aria-label="Zoom in">+</button></div></div>
    <div class="toy-care" hidden><div></div><button type="button"></button></div>
    <p class="toy-help">Drag to turn · Pinch to zoom · Tap to pet</p>
    <div class="toy-actions"><button>Pet</button><button>High five</button><button>Spin</button><button>Play ball</button></div>
    <div class="toy-tabs">${Object.keys(names)
      .map(k => `<button data-kind="${k}"><img alt="" src="${Pet.portrait(k)}">${types[k]}</button>`)
      .join("")}</div>`;
  document.body.append(room);
  const q = s => room.querySelector(s),
    canvas = q("canvas"),
    message = q(".toy-response");
  q(".toy-close").onclick = () => room.close();
  room.onclose = () => room.remove();
  room.showModal();
  let renderer;
  try {
    // Avoid costly multisampling if the browser has to use software WebGL.
    const context = canvas.getContext("webgl2", { alpha: true, antialias: true, failIfMajorPerformanceCaveat: true });
    renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: false });
  } catch {
    q(".toy-stage").innerHTML = "<p>Enable hardware acceleration to play in 3D.</p>";
    q(".toy-actions").remove();
    q(".toy-tabs").remove();
    q(".toy-help").remove();
    return;
  }
  const T = THREE,
    scene = new T.Scene(),
    camera = new T.PerspectiveCamera(31, 1, 0.05, 45);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const quality = Math.min(devicePixelRatio, renderer.getContext().getContextAttributes().antialias ? 1.75 : 1.25);
  renderer.setPixelRatio(quality);
  const ground = new T.Group();
  scene.add(ground);
  for (const [r, y, h, c] of [
    [1.68, -0.108, 0.142, 0x248c86],
    [1.66, -0.031, 0.066, 0xf5ddab]
  ]) {
    const base = new T.Mesh(new T.CylinderGeometry(r, r, h, 64), vinyl(c));
    base.position.y = y;
    ground.add(base);
  }
  // Rounded rims catch the key light as the camera tilts.
  for (const [r, y, c] of [
    [1.655, -0.025, 0xf2d6a0],
    [1.665, -0.145, 0x137770]
  ]) {
    const lip = new T.Mesh(new T.TorusGeometry(r, 0.029, 6, 64), vinyl(c));
    lip.rotation.x = pi / 2;
    lip.position.y = y;
    ground.add(lip);
  }
  const shade = document.createElement("canvas");
  shade.width = shade.height = 128;
  const pen = shade.getContext("2d"),
    fade = pen.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, "#5d3611c9");
  fade.addColorStop(0.55, "#7245247a");
  fade.addColorStop(1, "#72452400");
  pen.fillStyle = fade;
  pen.fillRect(0, 0, 128, 128);
  const shadow = new T.Mesh(
    new T.PlaneGeometry(2.05, 1.58),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(shade), transparent: true, depthWrite: false })
  );
  shadow.rotation.x = -pi / 2;
  shadow.position.set(0, 0.007, 0.07);
  ground.add(shadow);
  const contacts = new T.Group();
  ground.add(contacts);
  for (const side of [-1, 1]) {
    const paw = shadow.clone();
    paw.scale.set(0.335, 0.39, 1);
    paw.position.set(0.345 * side, 0.01, 0.535);
    contacts.add(paw);
  }
  const ball = new T.Mesh(new T.SphereGeometry(0.165, 20, 14), vinyl(0xf54828, null, 0.38));
  ball.visible = false;
  scene.add(ball);
  const stripe = new T.Mesh(new T.TorusGeometry(0.162, 0.013, 10, 48), vinyl(cream));
  ball.add(stripe);
  const bounceShadow = shadow.clone();
  bounceShadow.material = shadow.material.clone();
  ground.add(bounceShadow);
  const ray = new T.Raycaster(),
    pointer = new T.Vector2();
  let rig,
    yaw,
    pitch,
    zoom,
    action = "",
    start = 0,
    frame,
    eyeX = 0,
    eyeY = 0;
  const reset = () => {
    yaw = 0.34;
    pitch = 0.17;
    zoom = 1;
    eyeX = eyeY = 0;
  };
  const rigs = new Map();
  function dispose(obj) {
    obj.traverse(m => {
      m.geometry?.dispose();
      m.material?.map?.dispose();
      m.material?.uniforms?.paint?.value?.dispose();
      m.material?.dispose();
    });
  }
  const care = q(".toy-care"),
    feed = care.querySelector("button");
  let selected;
  room.refreshPet = () => {
    const s = getState(),
      adopted = s?.pet?.kind === selected;
    q("#toy-name").textContent = (adopted && s.pet.name) || names[selected];
    care.hidden = !adopted;
    q(".toy-help").textContent = adopted ? "Drag to turn · Pinch to zoom · Tap to pet"
      : s?.pet?.kind ? `Preview only · ${s.pet.name} is still your saved companion.`
      : "Preview only · Close and adopt a companion to save it and start feeding.";
    if (!adopted) return;
    care.firstElementChild.innerHTML = Pet.health(s);
    feed.disabled = !Pet.ready(s);
    feed.textContent = Pet.ready(s)
      ? "Feed " + Pet.KINDS[selected].food
      : Pet.fed(s) === 3
        ? "All fed"
        : "Finish a task to earn a meal";
  };
  feed.onclick = () => {
    const s = getState();
    if (s?.pet?.kind !== selected || !Pet.ready(s)) return;
    feedPet(feed);
    play("eat");
  };
  function select(k) {
    if (rig) scene.remove(rig.toy);
    if (!rigs.has(k)) rigs.set(k, model(k));
    rig = rigs.get(k);
    scene.add(rig.toy);
    reset();
    action = "";
    message.textContent = "";
    selected = k;
    room.refreshPet();
    room.querySelectorAll("[data-kind]").forEach(b => b.setAttribute("aria-pressed", b.dataset.kind === k));
  }
  select(kind);
  function play(name) {
    action = name;
    start = performance.now();
    if (!reduce && message.animate)
      message.animate(
        [
          { opacity: 0, transform: "translateY(9px)" },
          { opacity: 1, transform: "translateY(0)" }
        ],
        { duration: 200 }
      );
    message.textContent = {
      eat: "Yum! ♥",
      pet: "♥  More, please!",
      wave: "High five!",
      spin: "Wheee!",
      ball: "Catch!"
    }[name];
    if (!reduce && (name === "pet" || name === "eat") && message.animate) {
      for (const x of [-1, 0, 1]) {
        const heart = document.createElement("span");
        heart.className = "toy-heart";
        heart.setAttribute("aria-hidden", "true");
        heart.textContent = "♥";
        q(".toy-stage").append(heart);
        heart.animate(
          [
            { transform: "scale(.4)", opacity: 0 },
            { opacity: 1, offset: 0.25 },
            { transform: `translate(${x * 58}px,-76px) scale(1.15)`, opacity: 0 }
          ],
          { duration: 900, delay: Math.abs(x) * 130, fill: "both" }
        ).onfinish = () => heart.remove();
      }
    }
    if (name !== "eat") window.Rewards?.Sound.voice(selected);
  }
  room.querySelectorAll("[data-kind]").forEach(b => (b.onclick = () => select(b.dataset.kind)));
  room
    .querySelectorAll(".toy-actions button")
    .forEach((b, i) => (b.onclick = () => play(["pet", "wave", "spin", "ball"][i])));
  function magnify(scale) {
    zoom = clamp(zoom * scale, 0.75, 1.7);
  }
  room
    .querySelectorAll(".toy-camera button")
    .forEach((b, i) => (b.onclick = () => (i === 1 ? reset() : magnify(i ? 1.14 : 1 / 1.14))));
  const fingers = new Map();
  let moved = false;
  const distance = () => {
    const [a, b] = fingers.values();
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  };
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, e);
    moved = fingers.size > 1;
  };
  canvas.onpointermove = e => {
    const box = canvas.getBoundingClientRect();
    eyeX = clamp((e.clientX - box.left) / box.width - 0.5, -0.5, 0.5);
    eyeY = clamp((e.clientY - box.top) / box.height - 0.5, -0.5, 0.5);
    const prev = fingers.get(e.pointerId);
    if (!prev) return;
    const gap = fingers.size === 2 ? distance() : 0;
    const dx = e.clientX - prev.clientX,
      dy = e.clientY - prev.clientY;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true;
    fingers.set(e.pointerId, e);
    if (gap) magnify(distance() / gap);
    else {
      yaw += dx * 0.014;
      pitch = clamp(pitch + dy * 0.009, -0.06, 1.06);
    }
  };
  canvas.onpointerleave = () => {
    eyeX = eyeY = 0;
    wake();
  };
  canvas.onpointercancel = e => {
    fingers.delete(e.pointerId);
    moved = true;
  };
  canvas.onpointerup = e => {
    fingers.delete(e.pointerId);
    if (moved) return;
    const rect = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2);
    ray.setFromCamera(pointer, camera);
    play(ray.intersectObject(rig.toy, true).length ? "pet" : "ball");
  };
  canvas.onwheel = e => {
    e.preventDefault();
    magnify(Math.exp(-e.deltaY * 0.0015));
  };
  canvas.onkeydown = e => {
    if (e.key === "ArrowLeft") yaw -= 0.27;
    else if (e.key === "ArrowRight") yaw += 0.27;
    else if (e.key === "ArrowUp") pitch = clamp(pitch + 0.13, -0.06, 1.06);
    else if (e.key === "ArrowDown") pitch = clamp(pitch - 0.13, -0.06, 1.06);
    else if (e.key === "+" || e.key === "=") magnify(1.14);
    else if (e.key === "-") magnify(1 / 1.14);
    else if (e.key === "Enter" || e.key === " ") play("pet");
    else return;
    e.preventDefault();
  };
  let last = 0,
    slow = 0,
    fast = 0,
    lastInput = 0;
  const wake = () => {
    lastInput = performance.now();
  };
  for (const type of ["pointermove", "pointerdown", "wheel", "keydown", "click"])
    room.addEventListener(type, wake, { passive: true });
  const observer = new ResizeObserver(() => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    wake();
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });
  observer.observe(canvas);
  function draw(now) {
    frame = requestAnimationFrame(draw);
    const elapsed = now - last;
    const active = action || fingers.size || now - lastInput < 350;
    if (!active && ((reduce && last > lastInput) || elapsed < 32)) return;
    // Only lower resolution during sustained load. Never count the idle cap as lag.
    if (active && elapsed < 1000 && last) {
      if (elapsed > 37) {
        slow++;
        fast = 0;
      } else if (elapsed < 21) {
        fast++;
        slow = 0;
      }
      const current = renderer.getPixelRatio();
      if (slow >= 4 && current > 0.85) {
        renderer.setPixelRatio(elapsed > 70 ? 0.85 : Math.max(0.85, current * 0.8));
        slow = 0;
      }
      if (fast >= 100 && current < quality) {
        renderer.setPixelRatio(Math.min(quality, current + 0.18));
        fast = 0;
      }
    }
    last = now;
    const { toy, head, arms, ears, tail, eyes } = rig;
    const t = reduce ? 0 : now * 0.001,
      u = clamp((now - start) / 1450, 0, 1);
    if (reduce && action && now - start > 350) {
      message.textContent = "";
      action = "";
    }
    if (u >= 1 && action) {
      action = "";
      message.textContent = "";
    }
    const phase = sin(u * pi),
      p = reduce ? 0.2 : 1;
    const spin = action === "spin" && !reduce,
      wave = action === "wave" && !reduce,
      rub = action === "pet",
      catchBall = action === "ball" && !reduce;
    const eating = action === "eat",
      chew = eating ? phase * Math.abs(sin(4 * pi * u)) : 0;
    const lift = catchBall ? Math.max(0, 1 - Math.pow((u - 0.52) * 3.4, 2)) : 0;
    toy.rotation.y = yaw + (spin && !reduce ? 2 * pi * u * u * (3 - 2 * u) : 0);
    toy.position.y =
      p * (0.49 * lift + (spin ? 0.205 * phase : 0) + (eating && u > 0.7 ? 0.14 * sin(((u - 0.7) * pi) / 0.3) : 0));
    shadow.material.opacity = 0.88 - 0.72 * lift;
    contacts.rotation.y = toy.rotation.y;
    contacts.visible = !spin && lift < 0.14;
    contacts.children[1].visible = !wave;
    tail.rotation.z = sin(t * (action ? 14 : 4)) * (action ? 0.41 : 0.19);
    head.rotation.z = 0.047 * sin(t * 1.7) + (rub ? 0.28 * phase : wave ? -0.18 * phase : 0);
    head.rotation.y = 0.09 * sin(t * 0.96) + eyeX * 0.33 + (catchBall ? 0.52 * sin(2 * pi * u) : 0);
    head.rotation.x = eyeY * 0.24 + 0.032 * sin(t * 2.3) - 0.13 * lift + p * 0.24 * chew;
    head.position.y = 1.68 + 0.017 * sin(t * 2.8) - p * 0.08 * chew;
    eyes.forEach(o => (o.scale.y = rub || chew > 0.45 ? 0.13 : 1 - 0.95 * Math.pow(Math.max(0, cos(t * 1.73)), 160)));
    arms.forEach((o, i) => {
      const hi = wave && i === 1 ? Math.min(1, phase * 2) : 0;
      o.rotation.x = -hi * 1.25 - lift * 0.9;
      const flap = selected === "bird" && !reduce && (spin || catchBall) ? 0.55 * phase * (1 + sin(t * 20)) : 0;
      o.rotation.z = (i ? 1 : -1) * (flap + hi * (1.66 + 0.23 * sin(t * 18)) + 0.87 * lift);
    });
    ears.forEach(
      (o, i) =>
        (o.rotation.z = (i ? 1 : -1) * (0.04 * sin(t * 3) + lift * 0.38 + (spin ? 0.34 * phase : 0) + 0.18 * chew))
    );
    ball.visible = bounceShadow.visible = catchBall;
    if (catchBall) {
      const x = (0.5 - u) * 2.52;
      bounceShadow.position.set(x, 0.014, 0.855);
      bounceShadow.scale.setScalar(0.172 + 0.09 * phase);
      bounceShadow.material.opacity = 0.84 - 0.63 * phase;
      ball.position.set(x, 0.175 + 1.662 * (1 - 4 * (u - 0.5) ** 2), 0.855 + 0.28 * phase);
      ball.rotation.set(1, u * 9, 0.7);
    }
    const d = Math.max(7.22, 6.68 / camera.aspect) / zoom + 0.66 * lift * p;
    camera.position.set(0, 1.075 + d * sin(pitch), d * cos(pitch));
    camera.lookAt(0, 1.075, 0);
    renderer.render(scene, camera);
  }
  frame = requestAnimationFrame(draw);
  room.onclose = () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    scene.remove(rig.toy);
    dispose(scene);
    for (const r of rigs.values()) dispose(r.toy);
    renderer.dispose();
    renderer.forceContextLoss();
    room.remove();
  };
}
