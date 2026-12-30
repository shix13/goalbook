/* Goalbook's toy companions. The same models drive the portraits and the playroom. */
import * as THREE from "./pets/three.module.min.js";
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
    const curve = new T.CatmullRomCurve3(points.map((v) => new T.Vector3(...v)));
    return mesh(p, new T.TubeGeometry(curve, r < 0.03 ? 6 : 28, r, r < 0.03 ? 6 : 12), c, 0, 0, 0);
  }
  const body = toy;
  const side = [-1, 1],
    caramel = 0xc77742,
    cocoa = 0x663628,
    gold = 0xffc226;
  function smile(y, z, spacing, nose = false, depth = 0) {
    for (const i of side) {
      const x = i * spacing;
      oval(body, ink, x, y, z, 0.084, 0.117, 0.067);
      oval(body, 0xffffff, x - 0.023, y + 0.042, z + 0.055, 0.024, 0.026, 0.016);
      oval(body, 0xff887d, x * 1.36, y - 0.15, z - 0.075 + depth, 0.115, 0.061, 0.051);
    }
    z += depth;
    if (nose) {
      oval(body, cream, 0, y - 0.16, z + 0.052, 0.31, 0.226, 0.13);
      oval(body, ink, 0, y - 0.092, z + 0.182, 0.109, 0.07, 0.048);
      z += 0.18;
    }
    stroke(
      body,
      ink,
      [
        [-0.108, y - 0.147, z + 0.028],
        [0, y - 0.211, z + 0.046],
        [0.108, y - 0.147, z + 0.028]
      ],
      0.021
    );
  }
  // Legacy save keys keep the original four slots readable by older clients.
  if (kind === "dog") {
    for (let j = 0; j < 12; j++) {
      const a = (j * pi) / 6;
      oval(body, j % 2 ? 0xff912c : 0xffb125, -0.946 * sin(a), 1.25 + 0.946 * cos(a), 0, 0.19, 0.304, 0.176, a);
    }
    oval(body, 0xffd43b, 0, 1.25, 0, 0.95, 0.95, 0.649);
    smile(1.29, 0.613, 0.322);
  } else if (kind === "cat") {
    oval(body, caramel, 0, 0.686, 0, 0.652, 0.69, 0.53);
    oval(body, 0xffd597, 0, 0.615, 0.342, 0.446, 0.481, 0.208);
    for (const i of side) {
      oval(body, caramel, i * 0.677, 2.083, -0.056, 0.357, 0.357, 0.202);
      oval(body, 0xffb694, i * 0.677, 2.083, 0.064, 0.23, 0.23, 0.121);
      oval(body, caramel, i * 0.591, 0.735, 0.09, 0.212, 0.419, 0.244, i * 0.47);
      oval(body, caramel, i * 0.463, 0.309, 0.39, 0.331, 0.312, 0.315);
      oval(body, 0xffd597, i * 0.463, 0.309, 0.63, 0.215, 0.206, 0.098);
      oval(body, teal, i * 0.18, 0.962, 0.571, 0.207, 0.145, 0.094, i * 0.22);
    }
    oval(body, gold, 0, 0.962, 0.65, 0.103, 0.103, 0.08);
    oval(body, caramel, 0, 1.637, 0, 0.884, 0.702, 0.674);
    smile(1.646, 0.63, 0.319, true);
  } else if (kind === "bird") {
    oval(body, 0xe58b3b, 0, 0.71, 0, 1.061, 0.73, 0.984);
    oval(body, 0xffb254, 0, 1.056, 0, 1.121, 0.72, 1.023);
    const coil = [],
      glaze = [];
    for (let j = 0; j <= 88; j++) {
      const a = j * 0.177,
        r = 0.039 + 0.00955 * j;
      const x = r * cos(a),
        z = r * sin(a),
        y = 1.847 - 0.384 * r * r - 0.36 * z;
      coil.push(new T.Vector3(x, y, z));
      glaze.push(new T.Vector3(x, y + 0.171, z));
    }
    for (const [points, radius, color] of [
      [coil, 0.19, 0xa44820],
      [glaze, 0.134, cream]
    ]) {
      mesh(body, new T.TubeGeometry(new T.CatmullRomCurve3(points), 112, radius, 12), color, 0, 0, 0);
      for (const p of [points[0], points.at(-1)]) oval(body, color, p.x, p.y, p.z, radius, radius, radius);
    }
    for (const i of side) oval(body, cream, i * 0.733, 1.393, 0.601, 0.105, 0.254, 0.117);
    smile(0.902, 0.963, 0.351);
  } else {
    for (const i of side) {
      oval(body, 0xc8f4ff, i * 0.655, 1.688, -0.391, 0.349, 0.694, 0.176, -i * 0.704);
      oval(body, 0x91deec, i * 0.846, 1.212, -0.392, 0.414, 0.248, 0.151, i * 0.24);
      stroke(
        body,
        cocoa,
        [
          [i * 0.25, 1.745, 0],
          [i * 0.313, 2.144, 0],
          [i * 0.451, 2.263, 0]
        ],
        0.039
      );
      oval(body, cocoa, i * 0.451, 2.263, 0, 0.104, 0.104, 0.104);
    }
    oval(body, gold, 0, 0.999, 0, 0.958, 1, 0.802);
    for (const y of [0.425, 0.788]) {
      const ring = mesh(body, new T.TorusGeometry(0.96 * Math.sqrt(1 - (y - 1) ** 2), 0.083, 12, 52), cocoa, 0, y, 0);
      ring.rotation.x = pi / 2;
      ring.scale.y = 0.843;
    }
    smile(1.34, 0.712, 0.307, false, 0.067);
    for (const i of side) oval(body, 0xffcf46, i * 0.821, 0.888, 0.317, 0.176, 0.222, 0.154, i * 0.33);
  }
  // Bake solid colors and gentle contact shading into one indexed mesh per companion.
  const coating = vinyl(0xffffff, null, 0, true),
    v = new T.Vector3(),
    normal = new T.Vector3();
  {
    const parts = body.children.slice();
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
        const ao = 1 - 0.18 * Math.exp(-Math.max(0, v.y) * 5);
        positions.push(v.x, v.y, v.z);
        normals.push(normal.x, normal.y, normal.z);
        finishes.push(color.r * ao, color.g * ao, color.b * ao, gloss.value);
      }
      const flip = matrix.determinant() < 0;
      for (let j = 0; j < (ix?.count ?? position.count); j += 3) {
        const a = ix ? ix.getX(j) : j,
          b = ix ? ix.getX(j + 1) : j + 1,
          c = ix ? ix.getX(j + 2) : j + 2;
        indices.push(offset + a, offset + (flip ? c : b), offset + (flip ? b : c));
      }
      body.remove(part);
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    g.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
    g.setAttribute("finish", new T.Float32BufferAttribute(finishes, 4));
    g.setIndex(indices);
    body.add(new T.Mesh(g, coating));
  }
  return { toy };
}
export function open(kind, getState, feedPet, form) {
  if (document.getElementById("toy-room")) return;
  const room = document.createElement("dialog");
  room.id = "toy-room";
  room.setAttribute("aria-labelledby", "toy-name");
  room.addEventListener("click", (e) => {
    if (e.target.closest("#badge-pop a")) room.close();
    e.stopPropagation();
  });
  room.addEventListener("keydown", (e) => e.stopPropagation());
  room.innerHTML = `<div class="toy-top"><div><small>★ &nbsp; GOALBOOK &nbsp; / &nbsp; PLAYROOM</small><h2 id="toy-name"></h2></div><button aria-label="Close playroom" class="toy-close">×</button></div>
    <div class="toy-stage"><canvas tabindex="0" aria-label="Drag or use arrow keys to rotate. Pinch or use plus and minus to zoom. Tap or press Enter to bounce."></canvas><div class="toy-response" role="status"></div>
    <div class="toy-camera"><button aria-label="Zoom out">−</button><button aria-label="Reset view">↺</button><button aria-label="Zoom in">+</button></div></div>
    <div class="toy-care" hidden><div></div><button type="button"></button></div>
    <p class="toy-help">Drag to turn · Pinch to zoom · Tap to bounce</p>
    <div class="toy-actions"><button>Bounce</button><button>Wobble</button><button>Spin</button><button>Play ball</button></div>
    <div class="toy-tabs">${Object.keys(Pet.KINDS)
      .map((k) => `<button data-kind="${k}"><img alt="" src="${Pet.portrait(k)}">${Pet.KINDS[k].label}</button>`)
      .join("")}</div>`;
  document.body.append(room);
  const q = (s) => room.querySelector(s),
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
    yaw = 0.18;
    pitch = 0.17;
    zoom = 1;
    eyeX = eyeY = 0;
  };
  const rigs = new Map();
  function dispose(obj) {
    obj.traverse((m) => {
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
    q("#toy-name").textContent = (adopted && s.pet.name) || Pet.KINDS[selected].names[0];
    care.hidden = !adopted;
    q(".toy-help").textContent = adopted
      ? "Drag to turn · Pinch to zoom · Tap to bounce"
      : s?.pet?.kind
        ? `Preview only · ${s.pet.name} is still your saved companion.`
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
    // Reflect the preview in the form. Only Adopt or Save changes the plan.
    if (form?.isConnected) {
      form.elements.namedItem("pet-kind").value = k;
      form.querySelector("#pet-name").placeholder = "Name, e.g. " + Pet.KINDS[k].names[0];
    }
    room.refreshPet();
    room.querySelectorAll("[data-kind]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.kind === k));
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
      wave: "Wobble!",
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
  room.querySelectorAll("[data-kind]").forEach((b) => (b.onclick = () => select(b.dataset.kind)));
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
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, e);
    moved = fingers.size > 1;
  };
  canvas.onpointermove = (e) => {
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
  canvas.onpointercancel = (e) => {
    fingers.delete(e.pointerId);
    moved = true;
  };
  canvas.onpointerup = (e) => {
    fingers.delete(e.pointerId);
    if (moved) return;
    const rect = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2);
    ray.setFromCamera(pointer, camera);
    play(ray.intersectObject(rig.toy, true).length ? "pet" : "ball");
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    magnify(Math.exp(-e.deltaY * 0.0015));
  };
  canvas.onkeydown = (e) => {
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
    if (!active && last && last > lastInput) return;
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
    const { toy } = rig;
    const u = clamp((now - start) / 1450, 0, 1);
    if (reduce && action && now - start > 350) {
      message.textContent = "";
      action = "";
    }
    if (u >= 1 && action) {
      action = "";
      message.textContent = "";
    }
    const phase = sin(u * pi);
    const spin = action === "spin" && !reduce,
      wave = action === "wave" && !reduce,
      rub = action === "pet",
      catchBall = action === "ball" && !reduce;
    const eating = action === "eat",
      chew = eating ? phase * Math.abs(sin(4 * pi * u)) : 0;
    const lift = catchBall ? Math.max(0, 1 - Math.pow((u - 0.52) * 3.4, 2)) : 0;
    toy.rotation.y = yaw + (spin && !reduce ? 2 * pi * u * u * (3 - 2 * u) : 0);
    const bounce = rub && !reduce ? Math.abs(sin(3 * pi * u)) * (1 - u) ** 2 : 0;
    toy.position.y = 0.49 * lift + (spin ? 0.205 * phase : 0) + 0.51 * bounce;
    const squash = reduce ? 0 : 0.11 * chew + 0.12 * bounce;
    toy.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
    toy.rotation.z = wave ? 0.21 * sin(6 * pi * u) * phase : 0;
    toy.rotation.y += eyeX * 0.16;
    toy.rotation.x = eyeY * 0.1;
    shadow.material.opacity = 0.88 - 0.72 * lift - 0.52 * bounce;
    ball.visible = bounceShadow.visible = catchBall;
    if (catchBall) {
      const x = (0.5 - u) * 2.52;
      bounceShadow.position.set(x, 0.014, 0.855);
      bounceShadow.scale.setScalar(0.172 + 0.09 * phase);
      bounceShadow.material.opacity = 0.84 - 0.63 * phase;
      ball.position.set(x, 0.175 + 1.662 * (1 - 4 * (u - 0.5) ** 2), 0.855 + 0.28 * phase);
      ball.rotation.set(1, u * 9, 0.7);
    }
    const d = Math.max(7.22, 6.68 / camera.aspect) / zoom + 0.66 * lift;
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
