import "./controller.css";
import { app, $, element, theme, Box, Layout } from "./shared";
import { display } from "./display";
import { invitations, Room } from "./invitations";
type State = Room & {
  type: "state";
  slot: number;
  profile: string;
  rev: number;
  paused: boolean;
  editing: boolean;
  layout: Layout;
  problem: string;
};
const initial: Layout = {
  pad: [21, 58, 52],
  A: [89, 56, 18],
  B: [79, 77, 18],
  X: [69, 56, 18],
  Y: [79, 35, 18],
  L1: [10, 13, 18],
  L2: [23, 13, 18],
  R2: [77, 13, 18],
  R1: [90, 13, 18],
  Select: [44, 74, 14],
  Start: [55, 74, 14],
};
export function phone() {
  app.innerHTML = `<div id="join"><div class="brand"><b class="logo">✥</b> Sobremesa</div><h1>Conectar mando</h1><form><label>Código del puesto<input id="entry" maxlength="10" autocapitalize="characters" autocomplete="off" required></label><button class="primary">Conectar</button></form><p role="status" id="message"></p><div id="jointheme"></div></div>
  <div id="game" hidden><div id="board"></div><button id="menu" aria-label="Opciones del mando">☰</button><div id="notice"></div>
  <section id="options" hidden>
    <div class="option-heading"><button id="previous" aria-label="Volver a opciones">←</button>
      <h2 id="title"></h2><button id="back">Volver al mando</button></div>
    <div id="actions">
      <button id="invite">Invitar jugador</button><button id="screen">Pantalla</button>
      <button id="edit">Editar distribución</button><button id="measure">Medir latencia · 1 min</button>
      <output id="latency"></output>
    </div>
    <div id="invitations" aria-live="polite" hidden></div>
    <div id="display" hidden>
      <div class="screen-tools"><label id="theme">Tema </label><button id="fullscreen"></button></div>
      <output id="fullscreen-warning"></output>
      <strong>Estilo</strong><div id="styles"></div>
    </div>
  </section>
  <div id="editbar" hidden><button id="save">Guardar</button><button id="cancel">Cancelar</button><button id="restore">Restaurar distribución</button></div></div>`;
  const picker = theme(),
    board = $("board"),
    entry = $<HTMLInputElement>("entry");
  $("jointheme").append(picker);
  let ws: WebSocket | undefined,
    state: State | undefined,
    layout: Layout = {},
    id = 0,
    last = "",
    busy = false,
    retry = 0;
  let code = location.hash.slice(1) || sessionStorage.getItem("puesto") || "";
  if (location.hash) history.replaceState(null, "", location.pathname);
  let start = 0,
    samples: number[] = [],
    sent = 0;
  const pending = new Map<number, number>();
  const touches = new Map<number, string[]>();
  const drags = new Map<
    number,
    { key: string; x: number; y: number; box: Box; resize: boolean }
  >();
  const pieces = new Map<string, HTMLElement>();
  const thumb = element("span", "", "stick-thumb");
  let stickPointer: number | undefined;

  function centerStick() {
    stickPointer = undefined;
    thumb.classList.remove("engaged");
    thumb.style.transform = "";
  }
  function send(data: object) {
    if (ws?.readyState === WebSocket.OPEN)
      ws.send(JSON.stringify({ rev: state?.rev, ...data }));
  }
  function active() {
    return (
      !!state &&
      !state.paused &&
      !state.problem &&
      !state.editing &&
      !busy &&
      $("options").hidden
    );
  }
  function input() {
    const held = [...new Set([...touches.values()].flat())].sort();
    for (const el of board.querySelectorAll<HTMLElement>("[data-control]"))
      el.classList.toggle("pressed", held.includes(el.dataset.control!));
    const sig = held.join(",");
    if (last === sig) return;
    last = sig;
    const seq = ++id;
    if (start && performance.now() - start < 60000) {
      pending.set(seq, performance.now());
      sent++;
    }
    send({ type: "input", controls: held, id: seq });
  }
  function clear() {
    centerStick();
    touches.clear();
    drags.clear();
    input();
  }
  function position(key: string) {
    const b = layout[key] || initial[key],
      el = pieces.get(key)!;
    const { width: w, height: h } = board.getBoundingClientRect();
    const size = (Math.min(w, h) * b[2]) / 100;
    const wide = ["Select", "Start", "L1", "L2", "R1", "R2"].includes(key);
    const width = Math.min(w, wide ? size * 1.3 : size),
      height = Math.min(h, wide ? size * 0.64 : size);
    Object.assign(el.style, {
      width: width + "px",
      height: height + "px",
      left:
        Math.max(0, Math.min(w - width, (w * b[0]) / 100 - width / 2)) + "px",
      top:
        Math.max(0, Math.min(h - height, (h * b[1]) / 100 - height / 2)) + "px",
    });
  }
  function draw() {
    for (const key of pieces.keys()) position(key);
  }
  const refreshDisplay = display(() => {
    clear();
    draw();
  });
  const refreshInvitations = invitations(send);
  function moveStick(e: PointerEvent, base: HTMLElement) {
    const r = base.getBoundingClientRect();
    const dx = e.clientX - r.left - r.width / 2;
    const dy = e.clientY - r.top - r.height / 2;
    const distance = Math.hypot(dx, dy);
    const radius = Math.min(r.width, r.height) / 2;
    // A captured finger can travel beyond the base while the thumb stays inside.
    const scale = distance ? Math.min(1, (radius * 0.53) / distance) : 1;
    thumb.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
    if (distance <= radius * 0.18) return [];
    const keys = [];
    if (Math.abs(dx) > 0.42 * Math.abs(dy))
      keys.push(dx < 0 ? "left" : "right");
    if (Math.abs(dy) > 0.42 * Math.abs(dx)) keys.push(dy < 0 ? "up" : "down");
    return keys;
  }
  for (const key of Object.keys(initial)) {
    const el = element(
      "div",
      "",
      "piece " +
        (key === "pad"
          ? "pad"
          : ["A", "B", "X", "Y"].includes(key)
            ? "face"
            : "pill"),
    );
    pieces.set(key, el);
    board.append(el);
    if (key === "pad") {
      el.setAttribute("role", "group");
      el.setAttribute("aria-label", "Joystick de movimiento");
      el.append(thumb);
    } else {
      el.dataset.control = key;
      el.append(element("span", key));
    }
    const handle = element("i", "↘", "resize");
    el.append(handle);
    el.onpointerdown = (e) => {
      e.preventDefault();
      if (busy) return;
      el.setPointerCapture(e.pointerId);
      if (state?.editing) {
        drags.set(e.pointerId, {
          key,
          x: e.clientX,
          y: e.clientY,
          box: [...(layout[key] || initial[key])],
          resize: e.target === handle,
        });
      } else if (active()) {
        if (key === "pad") {
          if (stickPointer !== undefined) return;
          stickPointer = e.pointerId;
          thumb.classList.add("engaged");
          touches.set(e.pointerId, moveStick(e, el));
        } else {
          touches.set(e.pointerId, [key]);
        }
        input();
      }
    };
    el.onpointermove = (e) => {
      const d = drags.get(e.pointerId);
      if (d) {
        const dx = e.clientX - d.x,
          dy = e.clientY - d.y;
        const w = board.clientWidth,
          h = board.clientHeight;
        layout[key] = d.resize
          ? [
              d.box[0],
              d.box[1],
              Math.max(
                8,
                Math.min(58, d.box[2] + ((dx + dy) * 100) / Math.min(w, h)),
              ),
            ]
          : [
              Math.max(0, Math.min(100, d.box[0] + (dx * 100) / w)),
              Math.max(0, Math.min(100, d.box[1] + (dy * 100) / h)),
              d.box[2],
            ];
        position(key);
      } else if (key === "pad" && stickPointer === e.pointerId) {
        touches.set(e.pointerId, moveStick(e, el));
        input();
      }
    };
    const release = (e: PointerEvent) => {
      if (stickPointer === e.pointerId) centerStick();
      drags.delete(e.pointerId);
      if (touches.delete(e.pointerId)) input();
    };
    el.onpointerup = el.onpointercancel = el.onlostpointercapture = release;
  }
  function accept(s: State) {
    const changed = !state || s.rev !== state.rev;
    state = s;
    if (changed) {
      clear();
      busy = false;
      layout = structuredCopy(s.layout);
      $("options").hidden = true;
    }
    $("join").hidden = true;
    $("game").hidden = false;
    if (picker.parentElement !== $("theme")) $("theme").append(picker);
    if (!$("options").hidden && !$("invitations").hidden) refreshInvitations(s);
    $("editbar").hidden = !s.editing;
    $("menu").hidden = s.editing;
    board.classList.toggle("editing", s.editing);
    $("notice").textContent = s.editing
      ? "Arrastra para mover · ↘ para redimensionar"
      : s.paused
        ? "Mandos en pausa"
        : s.problem;
    if (changed) draw();
  }
  function structuredCopy(v: Layout): Layout {
    return JSON.parse(JSON.stringify(v));
  }
  function connect() {
    clearTimeout(retry);
    const old = ws;
    if (old) {
      old.onclose = null;
      old.onmessage = null;
      old.close();
    }
    state = undefined;
    busy = false;
    last = "";
    clear();
    entry.value = code;
    $("message").textContent = "Conectando…";
    const socket = new WebSocket("ws://" + location.host + "/ws");
    ws = socket;
    socket.onopen = () => send({ code });
    socket.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.type === "state") {
        accept(msg);
        sessionStorage.setItem("puesto", code);
      }
      if (msg.type === "ack" && pending.has(msg.id)) {
        samples.push(performance.now() - pending.get(msg.id)!);
        pending.delete(msg.id);
      }
    };
    socket.onclose = (e) => {
      state = undefined;
      clear();
      $("game").hidden = true;
      $("join").hidden = false;
      $("jointheme").append(picker);
      $("message").textContent = e.reason || "Conexión perdida. Reconectando…";
      if (e.code !== 1008) retry = window.setTimeout(connect, 1500);
    };
  }
  app.querySelector("form")!.onsubmit = (e) => {
    e.preventDefault();
    code = entry.value.trim().toUpperCase();
    connect();
  };
  if (code) connect();
  setInterval(() => send({ type: "sync" }), 1000);
  function editAction(type: string) {
    clear();
    busy = true;
    send({ type, ...(type === "save" ? { layout } : {}) });
  }
  function show(view: "actions" | "invitations" | "display") {
    if (!state) return;
    clear();
    $("options").hidden = false;
    $("options").scrollTop = 0;
    $("actions").hidden = view !== "actions";
    $("previous").hidden = view === "actions";
    $("invitations").hidden = view !== "invitations";
    $("display").hidden = view !== "display";
    $("title").textContent =
      view === "actions"
        ? `J${state.slot} · ${state.profile}`
        : view === "display"
          ? "Pantalla"
          : "Invitar jugador";
    if (view === "invitations") refreshInvitations(state, true);
    if (view === "display") refreshDisplay();
  }
  const menu = $("menu");
  menu.onpointerdown = (e) => {
    // Additional fingers may never produce a click while controls are held.
    if (e.pointerType === "touch" && touches.size) show("actions");
  };
  menu.onclick = () => show("actions");
  $("previous").onclick = () => show("actions");
  $("invite").onclick = () => show("invitations");
  $("screen").onclick = () => show("display");
  $("back").onclick = () => {
    $("options").hidden = true;
  };
  $("edit").onclick = () => editAction("edit");
  $("save").onclick = () => editAction("save");
  $("cancel").onclick = () => editAction("cancel");
  $("restore").onclick = () => {
    layout = {};
    draw();
  };
  $("measure").onclick = () => {
    start = performance.now();
    samples = [];
    sent = 0;
    pending.clear();
    $("measure").setAttribute("disabled", "");
    $("options").hidden = true;
    $("latency").textContent = "Medición en curso. Juega durante un minuto.";
    setTimeout(() => {
      samples.sort((a, b) => a - b);
      const p = samples[Math.ceil(samples.length * 0.95) - 1];
      $("latency").textContent = sent
        ? `p95: ${p === undefined ? "—" : p.toFixed(1) + " ms"} · ${samples.length}/${sent} confirmaciones · ${((100 * samples.filter((v) => v < 50).length) / sent).toFixed(1)} % en <50 ms`
        : "Sin eventos. Repite la medición mientras juegas.";
      start = 0;
      pending.clear();
      $("measure").removeAttribute("disabled");
    }, 61000);
  };
  new ResizeObserver(draw).observe(board);
  window.addEventListener("blur", clear);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clear();
  });
  window.addEventListener("pagehide", () => {
    clear();
    ws?.close();
  });
  document.addEventListener("contextmenu", (e) => e.preventDefault());
}
