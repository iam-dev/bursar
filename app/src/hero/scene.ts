// #57.3: the live Three.js hero, ported from the reviewed concept (docs/specs/57-assets/hero-concept-r3.html).
// Loaded with a dynamic import from the front page only, so the inspector never fetches `three`.
// Every value comes from the recorded agent run (mcp/evidence/agent-transcript-d65a7e4.json); the
// scene is an illustration of that recording, not a live verification.
import * as T from "three";

export interface HeroHandle {
  setPaused(paused: boolean): void;
  /** Pause and draw the frame at `t` seconds of the loop (deterministic; for checks and video). */
  renderAt(t: number): void;
  /** The scene time now (seconds), e.g. to continue a fallback video from the same moment (#21.20). */
  time(): number;
  dispose(): void;
}

export interface HeroOptions {
  /** Show the final frame without motion or parallax. */
  still: boolean;
  /** Called when WebGL fails or its context is lost; the caller shows its fallback. */
  onFail(): void;
  /** Labels change without CSS transitions, so a frame drawn by `renderAt` is complete at once. */
  instant?: boolean;
  /** Demo video and presenter (#21): fixed camera with no pointer parallax, brighter simulation and
   *  execution paths, larger packets, and room for the larger caption set by `.h3-video` CSS. */
  video?: boolean;
}

/** What the scene has allocated so far, so a failed start can release it (review P2). */
interface Owned { renderer?: T.WebGLRenderer; scene?: T.Scene; els: HTMLElement[] }

function release(own: Owned) {
  own.scene?.traverse((o) => {
    const m = o as T.Mesh;
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const x of mats) x.dispose();
  });
  own.renderer?.dispose();
  own.renderer?.forceContextLoss();
  for (const el of own.els) el.remove();
}

export const LOOP = 20;
export const HOLD = 18;
/** Caption steps (seconds). The numerical result holds until the loop restarts (D4). */
export const STEPS: readonly (readonly [number, string])[] = [
  [0, "The agent holds a role: authorized input 0.05 WETH"],
  [3, "It proposes 0.08 WETH. Bursar simulates it first"],
  [6, "Allowance exceeded: rejected in simulation. Nothing is sent."],
  [9, "It revises to 0.01 WETH: authorized in simulation"],
  [12, "The swap executes through Zodiac Roles on the local fork"],
  [15, "+15.485792 USDC to the Safe · 0.04 WETH remaining"],
];

type Anchor = "c" | "l" | "r";
interface Tag { el: HTMLDivElement; anchor: Anchor; size?: [number, number] }

const V = (x: number, y: number, z = 0) => new T.Vector3(x, y, z);
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => x * x * (3 - 2 * x);
const k = (t: number, a: number, b: number) => ease(clamp((t - a) / (b - a)));
const arc = (a: T.Vector3, b: T.Vector3, f: number, lift = 0.6) => a.clone().lerp(b, f).add(V(0, 0, Math.sin(f * Math.PI) * lift));

/** Builds one label from static strings; no markup from data. */
function label(parent: HTMLElement, cls: string, anchor: Anchor, lines: [string, string?][]): Tag {
  const el = document.createElement("div");
  el.className = `h3-tag ${cls}`;
  for (const [text, kind] of lines) {
    const span = document.createElement("span");
    span.textContent = text;
    if (kind) span.className = kind;
    el.appendChild(span);
  }
  parent.appendChild(el);
  return { el, anchor };
}

export function createHero(stage: HTMLElement, opts: HeroOptions): HeroHandle {
  const own: Owned = { els: [] };
  try {
    return build(stage, opts, own);
  } catch (e) {
    release(own);
    throw e;
  }
}

function build(stage: HTMLElement, opts: HeroOptions, own: Owned): HeroHandle {
  const canvas = document.createElement("canvas");
  own.els.push(canvas);
  stage.appendChild(canvas);
  const renderer = (own.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }));
  stage.classList.toggle("h3-instant", Boolean(opts.instant));
  stage.classList.toggle("h3-video", Boolean(opts.video));
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = (own.scene = new T.Scene());
  scene.fog = new T.Fog(0x071321, 16, 34);
  const cam = new T.PerspectiveCamera(36, 1, 0.1, 100);
  scene.add(new T.HemisphereLight(0xb8c9db, 0x071321, 0.75));
  const sun = new T.DirectionalLight(0xffffff, 0.7);
  sun.position.set(4, 8, 8);
  scene.add(sun);

  // Bursar sits beside the execution path: it simulates; Zodiac Roles enforces.
  const P = { agent: V(0, 3.3), bursar: V(-4.3, 0.9), roles: V(0, -0.6), pool: V(0, -3.5), usdc: V(3.1, -2.2) };
  const mat = (c: number, e = 0) => new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: e, roughness: 0.45, metalness: 0.25, transparent: true });
  const add = <O extends T.Object3D>(o: O, p?: T.Vector3): O => { if (p) o.position.copy(p); scene.add(o); return o; };

  const agent = add(new T.Mesh(new T.DodecahedronGeometry(0.55), mat(0x2a4563, 0.15)), P.agent);
  agent.add(new T.LineSegments(new T.EdgesGeometry(agent.geometry), new T.LineBasicMaterial({ color: 0x9db0c4 })));
  // 50 ticks, one per 0.001 WETH of authorized input.
  const ticks = new T.InstancedMesh(new T.BoxGeometry(0.05, 0.2, 0.05), new T.MeshBasicMaterial({ color: 0xffffff }), 50);
  const ON = new T.Color(0x7fb2ea), OFF = new T.Color(0x24405c), dummy = new T.Object3D();
  for (let i = 0; i < 50; i++) {
    const a = Math.PI / 2 - (i / 50) * Math.PI * 2;
    dummy.position.set(P.agent.x + Math.cos(a), P.agent.y + Math.sin(a), 0);
    dummy.rotation.z = a - Math.PI / 2;
    dummy.updateMatrix();
    ticks.setMatrixAt(i, dummy.matrix);
    ticks.setColorAt(i, ON);
  }
  scene.add(ticks);

  const shell = add(new T.LineSegments(new T.EdgesGeometry(new T.IcosahedronGeometry(1.05, 1)), new T.LineBasicMaterial({ color: 0x7fb2ea, transparent: true, opacity: 0.7 })), P.bursar);
  const core = add(new T.Mesh(new T.SphereGeometry(0.34, 32, 16), mat(0x2563a6, 0.9)), P.bursar);
  const ghostGate = add(new T.Mesh(new T.TorusGeometry(0.62, 0.025, 6, 6), new T.MeshBasicMaterial({ color: 0x9db0c4, transparent: true, opacity: 0.35 })), P.bursar);
  ghostGate.rotation.z = Math.PI / 6;
  const pulse = add(new T.Mesh(new T.RingGeometry(1.1, 1.17, 64), new T.MeshBasicMaterial({ color: 0x7fb2ea, transparent: true, opacity: 0, side: T.DoubleSide })), P.bursar);

  const rolesG = add(new T.Group(), P.roles);
  rolesG.rotation.z = Math.PI / 6;
  rolesG.add(new T.Mesh(new T.TorusGeometry(0.8, 0.07, 8, 6), mat(0x9db0c4, 0.35)));
  const pane = new T.Mesh(new T.CircleGeometry(0.76, 6), new T.MeshBasicMaterial({ color: 0x4cc79a, transparent: true, opacity: 0.08, side: T.DoubleSide }));
  rolesG.add(pane);
  const pool = add(new T.Mesh(new T.TorusGeometry(0.72, 0.17, 16, 64), mat(0xc9d6e3, 0.12)), P.pool);
  pool.rotation.x = 1.15;
  const route = (a: T.Vector3, b: T.Vector3, c = 0x4a6684) => {
    const l = new T.Line(new T.BufferGeometry().setFromPoints([a, b]), new T.LineDashedMaterial({ color: c, dashSize: 0.18, gapSize: 0.14 }));
    l.computeLineDistances();
    scene.add(l);
  };
  // Video: the simulation path (to Bursar) and the execution path (through Roles) read brighter.
  route(P.agent, P.bursar, opts.video ? 0x7fb2ea : 0x34506e);
  route(P.agent, P.roles, opts.video ? 0x9db0c4 : undefined);
  route(P.roles, P.pool, opts.video ? 0x9db0c4 : undefined);
  const grid = add(new T.GridHelper(40, 40, 0x24405c, 0x16304a));
  grid.position.y = -5.4;
  (grid.material as T.Material).transparent = true;
  (grid.material as T.Material).opacity = 0.4;

  // Wireframe packets are simulations; the solid one is the executed transaction.
  const ghost = (r: number) => add(new T.Mesh(new T.SphereGeometry(r, 16, 10), new T.MeshBasicMaterial({ color: 0xdbe6f2, wireframe: true, transparent: true })));
  const big = opts.video ? 1.25 : 1;
  const gA = ghost(0.3 * big), gB = ghost(0.15 * big);
  const tx = add(new T.Mesh(new T.SphereGeometry(0.15 * big, 24, 12), mat(0x4cc79a, 0.6)));
  const usdc = add(new T.Mesh(new T.OctahedronGeometry(0.22), mat(0x4cc79a, 0.8)));
  const shards: { m: T.Mesh<T.TetrahedronGeometry, T.MeshStandardMaterial>; v: T.Vector3 }[] = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    shards.push({ m: add(new T.Mesh(new T.TetrahedronGeometry(0.07), mat(0xf08a7e, 0.9))), v: V(Math.cos(a) * 1.6, Math.sin(a) * 1.6 + 0.6, ((i % 3) - 1) * 1.2) });
  }

  // HTML labels.
  const L = (cls: string, anchor: Anchor, lines: [string, string?][]) => { const tg = label(stage, cls, anchor, lines); own.els.push(tg.el); return tg; };
  const tags = {
    agent: L("", "c", [["Autonomous agent", "h3-strong"], ["Role allowance "], ["0.05 WETH", "h3-mono"]]),
    bursar: L("", "l", [["Bursar", "h3-strong"], ["verifies in simulation", "h3-sub"]]),
    roles: L("", "r", [["Zodiac Roles", "h3-strong"], ["enforces the role", "h3-sub"], ["", "h3-state"]]),
    pool: L("h3-pool", "r", [["Uniswap pool"]]),
    a: L("h3-chip", "c", [["0.08 WETH", "h3-mono"], [" · proposal"]]),
    b: L("h3-chip", "c", [["0.01 WETH", "h3-mono"], [" · "], ["proposal"]]),
    rej: L("h3-chip h3-bad", "c", [["Rejected in simulation", "h3-strong"], ["Roles: AllowanceExceeded", "h3-mono"]]),
    ok: L("h3-chip h3-ok", "c", [["Authorized in simulation", "h3-strong"], ["0.01 WETH", "h3-mono"]]),
    usdc: L("h3-chip h3-ok", "r", [["+15.485792 USDC", "h3-strong h3-mono"], ["to the Safe · "], ["0.04 WETH", "h3-mono"], [" remaining"]]),
  };
  const allowText = tags.agent.el.children[2] as HTMLElement;
  const rolesState = tags.roles.el.children[2] as HTMLElement;
  const bKind = tags.b.el.children[2] as HTMLElement;
  const cap = document.createElement("p");
  cap.className = "h3-cap";
  stage.appendChild(cap);
  own.els.push(cap);

  let W = 1, H = 1, mx = 0, my = 0, litNow = -1, narrow = false, capRoom = 44;
  const forget = () => { for (const tg of Object.values(tags)) tg.size = undefined; };
  const setText = (el: HTMLElement, text: string) => { if (el.textContent !== text) { el.textContent = text; forget(); } };
  // On narrow stages the chips dock top-left, one at a time, instead of crowding the scene.
  const DOCK = new Set<Tag>([tags.a, tags.b, tags.rej, tags.ok, tags.usdc]);
  const place = (tg: Tag, p: T.Vector3) => {
    const el = tg.el;
    const d = (tg.size ??= [el.offsetWidth, el.offsetHeight]);
    if (narrow && DOCK.has(tg)) { el.style.left = "10px"; el.style.top = `${10 + d[1] / 2}px`; return; }
    let anchor = tg.anchor;
    if (narrow && tg === tags.bursar) { p = P.bursar.clone().add(V(0, -1.45)); anchor = "c"; }
    const v = p.clone().project(cam), px = ((v.x + 1) / 2) * W;
    const x0 = anchor === "c" ? px - d[0] / 2 : anchor === "l" ? px - d[0] : px;
    el.style.left = `${Math.min(W - d[0] - 6, Math.max(6, x0))}px`;
    el.style.top = `${Math.min(H - d[1] / 2 - capRoom, Math.max(d[1] / 2 + 6, ((1 - v.y) / 2) * H))}px`;
  };
  const show = (tg: Tag, o: number) => { tg.el.style.opacity = String(o); };
  // A moving chip is hidden while it would cover a fixed label (it reappears once clear).
  const box = (tg: Tag) => { const s = tg.el.style; return [parseFloat(s.left), parseFloat(s.top) - tg.size![1] / 2, tg.size![0], tg.size![1]] as const; };
  const hits = (a: Tag, b: Tag) => { const [ax, ay, aw, ah] = box(a), [bx, by, bw, bh] = box(b); return ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah; };
  const clear = (tg: Tag) => narrow || ![tags.agent, tags.bursar, tags.roles].some((f) => hits(tg, f));
  const WHITE = new T.Color(0xdbe6f2), RED = new T.Color(0xf08a7e), GREEN = new T.Color(0x4cc79a);

  // frame(t) depends only on t (plus the camera), so a paused or still frame does not move.
  function frame(t: number) {
    const fade = 1 - k(t, 19.4, 19.95);
    gA.visible = t >= 3.2 && t < 6;
    gA.position.copy(t < 4.6 ? arc(P.agent, P.bursar, k(t, 3.2, 4.6)) : P.bursar);
    gA.material.color.copy(WHITE).lerp(RED, k(t, 5.2, 5.7));
    gA.rotation.y = t * 1.5;
    const st = t - 6;
    for (const s of shards) {
      s.m.visible = st > 0 && st < 1.4;
      if (s.m.visible) {
        s.m.position.copy(P.bursar).addScaledVector(s.v, st).add(V(0, -1.6 * st * st));
        s.m.rotation.set(t * 3, t * 2, 0);
        s.m.material.opacity = 1 - st / 1.4;
      }
    }
    gB.visible = t >= 9 && t < 11.6;
    gB.position.copy(t < 10.2 ? arc(P.agent, P.bursar, k(t, 9, 10.2)) : P.bursar);
    gB.material.color.copy(WHITE).lerp(GREEN, k(t, 10.6, 11));
    gB.material.opacity = 1 - k(t, 11.2, 11.6);
    gB.rotation.y = t * 1.5;
    tx.visible = t >= 12 && t < 14.3;
    tx.position.copy(t < 13.2 ? arc(P.agent, P.roles, k(t, 12, 13.2), 0.3) : arc(P.roles, P.pool, k(t, 13.2, 14.2), 0.2));
    pane.material.opacity = 0.08 + 0.45 * Math.max(0, 1 - Math.abs(t - 13.2) * 2.5);
    const sp = t >= 4.6 && t < 5.6 ? t - 4.6 : t >= 10.2 && t < 11.2 ? t - 10.2 : -1;
    pulse.visible = sp >= 0;
    if (sp >= 0) { pulse.scale.setScalar(1 + sp * 1.6); pulse.material.opacity = 0.8 * (1 - sp); }
    core.material.emissiveIntensity = 0.9 + (sp >= 0 ? 0.8 * (1 - sp) : 0);
    usdc.visible = t >= 14.3 && t < 19.95;
    usdc.position.copy(arc(P.pool, P.usdc, k(t, 14.3, 15.2), 0));
    usdc.rotation.y = t * 2;
    usdc.scale.setScalar(Math.max(fade, 0.001));
    const lit = 50 - Math.round(10 * k(t, 14.3, 15));
    if (lit !== litNow) {
      litNow = lit;
      for (let i = 0; i < 50; i++) ticks.setColorAt(i, i < lit ? ON : OFF);
      ticks.instanceColor!.needsUpdate = true;
      setText(allowText, `${(lit / 1000).toFixed(2)} WETH`);
    }
    pool.rotation.z = t * 0.5 + 6 * k(t, 13.2, 15.2);
    shell.rotation.set(t * 0.09, t * 0.24, 0);
    agent.rotation.y = t * 0.36;
    ghostGate.rotation.y = t * 0.3;
    renderer.render(scene, cam);

    // Text first, so a label whose text changes this frame is placed at its new size.
    setText(bKind, t < 12 ? "proposal" : "transaction");
    setText(rolesState, t < 12.4 ? "" : t < 14.2 ? "executing" : "executed on local fork");
    place(tags.agent, P.agent.clone().add(V(0, -1.55)));
    place(tags.bursar, P.bursar.clone().add(V(-1.35, 0)));
    place(tags.roles, P.roles.clone().add(V(1.1, 0)));
    place(tags.pool, P.pool.clone().add(V(1.25, 0)));
    place(tags.rej, P.bursar.clone().add(V(0, -1.95)));
    place(tags.ok, P.bursar.clone().add(V(0, -1.95)));
    place(tags.a, gA.position.clone().add(V(0, 0.62)));
    place(tags.b, (tx.visible ? tx.position : gB.position).clone().add(V(0, 0.48)));
    place(tags.usdc, usdc.position.clone().add(V(0.45, 0)));
    for (const tg of [tags.agent, tags.bursar, tags.roles, tags.pool]) show(tg, fade);
    show(tags.a, t >= 3.2 && t < 4.5 && clear(tags.a) ? 1 : 0);
    show(tags.b, ((t >= 9 && t < 10.1) || (!narrow && t >= 12 && t < 13)) && clear(tags.b) ? 1 : 0);
    show(tags.rej, t >= 6 && t < 9 ? 1 : 0);
    // Review P2: on narrow stages the authorization chip leaves before the USDC chip arrives.
    show(tags.ok, t >= 11 && !(narrow && t >= 14.6) ? fade : 0);
    show(tags.usdc, t >= 15 ? fade : 0);
    const step = [...STEPS].reverse().find((s) => t >= s[0])!;
    if (cap.textContent !== step[1]) cap.textContent = step[1];
    cap.style.opacity = String(fade * clamp((t - step[0]) / 0.4));
  }

  const aim = () => cam.lookAt(-0.9, 0, 0);
  let t = opts.still ? HOLD : 0, paused = opts.still, inView = false, last = 0, raf = 0, alive = true;
  function size() {
    forget();
    W = stage.clientWidth || 1;
    H = stage.clientHeight || 1;
    narrow = W < 820;
    // The front page keeps its fixed 44 px; the video caption is larger, so measure it.
    if (opts.video) capRoom = cap.offsetHeight + 2 * (parseFloat(getComputedStyle(cap).bottom) || 0) + 8;
    stage.classList.toggle("h3-narrow", narrow);
    renderer.setSize(W, H, false);
    cam.aspect = W / H;
    cam.position.set(-0.9 + mx, -my * 0.6, W / H < 1.1 ? 19 / (W / H) ** 0.6 : 15.5);
    aim();
    cam.updateProjectionMatrix();
    frame(t);
  }
  const running = () => alive && !paused && inView && !document.hidden;
  function tick(now: number) {
    raf = 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    t = (t + dt) % LOOP;
    cam.position.x += (-0.9 + mx - cam.position.x) * 0.05;
    cam.position.y += (-my * 0.6 - cam.position.y) * 0.05;
    aim();
    frame(t);
    if (running()) raf = requestAnimationFrame(tick);
  }
  function sync() {
    if (running() && !raf) { last = 0; raf = requestAnimationFrame(tick); }
    if (!running() && raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  const onPointer = (e: PointerEvent) => {
    const r = stage.getBoundingClientRect();
    mx = ((e.clientX - r.left) / r.width * 2 - 1) * 1.1;
    my = ((e.clientY - r.top) / r.height) * 2 - 1;
  };
  const onLost = (e: Event) => { e.preventDefault(); handle.dispose(); opts.onFail(); };
  const ro = new ResizeObserver(size);
  const io = new IntersectionObserver((es) => { inView = es.some((x) => x.isIntersecting); sync(); });
  ro.observe(stage);
  io.observe(stage);
  if (!opts.still && !opts.video) stage.addEventListener("pointermove", onPointer);
  document.addEventListener("visibilitychange", sync);
  canvas.addEventListener("webglcontextlost", onLost);
  // Label sizes change when web fonts arrive (review P2).
  document.fonts?.ready.then(() => { if (alive) size(); });
  size();

  const handle: HeroHandle = {
    setPaused(p) {
      paused = p;
      if (p) { mx = 0; my = 0; }
      sync();
    },
    time: () => t,
    renderAt(at) {
      paused = true;
      sync();
      t = ((at % LOOP) + LOOP) % LOOP;
      frame(t);
    },
    dispose() {
      if (!alive) return;
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      stage.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", sync);
      canvas.removeEventListener("webglcontextlost", onLost);
      stage.classList.remove("h3-instant", "h3-narrow");
      ticks.dispose();
      release(own);
    },
  };
  return handle;
}
