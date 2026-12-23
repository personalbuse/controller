import "./controller.css";
import { app, $, element, theme, Box, Layout, shortKey } from "./shared";
import { display } from "./display";
import { invitations, Room } from "./invitations";
import {
  Appearance,
  Comfort,
  PALETTE_KEYS,
  PaletteKey,
  applyAppearance,
  defaultAppearance,
  loadAppearance,
  loadComfort,
  saveAppearance,
  saveComfort,
  seedPaletteFromGame,
} from "./settings";
type State = Room & {
  type: "state";
  slot: number;
  profile: string;
  rev: number;
  paused: boolean;
  editing: boolean;
  layout: Layout;
  keys: Record<string, string>;
  output: "keyboard" | "gamepad";
  hold_ms: number;
  problem: string;
};
type View = "actions" | "invitations" | "display" | "design" | "feel";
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
const presets: Record<string, Layout> = {
  Clásico: initial,
  Compacto: {
    pad: [20, 55, 42],
    A: [88, 55, 15],
    B: [80, 74, 15],
    X: [72, 55, 15],
    Y: [80, 36, 15],
    L1: [12, 16, 13],
    L2: [24, 16, 13],
    R2: [76, 16, 13],
    R1: [88, 16, 13],
    Select: [45, 78, 11],
    Start: [55, 78, 11],
  },
  Pulgares: {
    pad: [18, 58, 56],
    A: [91, 62, 20],
    B: [79, 82, 20],
    X: [68, 62, 20],
    Y: [79, 42, 20],
    L1: [8, 10, 16],
    L2: [22, 10, 16],
    R2: [78, 10, 16],
    R1: [92, 10, 16],
    Select: [43, 80, 12],
    Start: [57, 80, 12],
  },
};
function mirrored(layout: Layout): Layout {
  const out: Layout = {};
  for (const [key, box] of Object.entries(layout))
    out[key] = [100 - box[0], box[1], box[2]];
  return out;
}
presets.Zurdo = mirrored(initial);

export function phone() {
  app.innerHTML = `<div id="join"><div class="brand"><b class="logo">✥</b> Sobremesa</div><h1>Conectar mando</h1><form><label>Código del puesto<input id="entry" maxlength="10" autocapitalize="characters" autocomplete="off" required></label><button class="primary">Conectar</button></form><p role="status" id="message"></p><div id="jointheme"></div></div>
  <div id="game" hidden><div id="board"></div><button id="menu" aria-label="Opciones del mando">☰</button><div id="notice"></div>
  <section id="options" hidden>
    <div class="option-heading"><button id="previous" aria-label="Volver a opciones">←</button>
      <h2 id="title"></h2><button id="back">Volver al mando</button></div>
    <div id="actions">
      <button id="invite">Invitar jugador</button><button id="screen">Pantalla</button>
      <button id="design">Diseño del mando</button><button id="feel">Ajustes de juego</button>
      <button id="edit">Editar distribución</button><button id="measure">Medir latencia · 1 min</button>
      <output id="latency"></output>
    </div>
    <div id="invitations" aria-live="polite" hidden></div>
    <div id="display" hidden>
      <div class="screen-tools"><label id="theme">Tema </label><button id="fullscreen"></button></div>
      <output id="fullscreen-warning"></output>
      <div class="toggles">
        <label class="check"><input type="checkbox" id="wake"> Mantener pantalla encendida</label>
        <output id="wake-status"></output>
        <label class="check"><input type="checkbox" id="orient"> Bloquear horizontal en pantalla completa</label>
        <output id="orient-status"></output>
      </div>
      <strong>Estilo</strong><div id="styles"></div>
    </div>
    <div id="design" hidden>
      <strong>Colores</strong>
      <label class="check"><input type="checkbox" id="palette-on"> Usar paleta personalizada</label>
      <div id="palette" class="palette-grid"></div>
      <strong>Apariencia</strong>
      <label class="row"><span>Forma</span><select id="form">
        <option value="auto">Estilo del tema</option>
        <option value="circle">Redonda</option>
        <option value="soft">Cuadrada suave</option>
        <option value="square">Cuadrada</option>
        <option value="pill">Píldora</option>
      </select></label>
      <label class="row"><span>Opacidad</span><input type="range" id="opacity" min="30" max="100" step="5"><output></output></label>
      <label class="row"><span>Grosor del borde</span><input type="range" id="border" min="1" max="8" step="1"><output></output></label>
      <label class="row"><span>Tamaño de letra</span><input type="range" id="label-size" min="70" max="160" step="5"><output></output></label>
      <label class="check"><input type="checkbox" id="show-keys"> Mostrar la tecla real asignada en cada botón</label>
      <strong>Controles visibles</strong>
      <div id="hidden-controls" class="chips"></div>
    </div>
    <div id="feel" hidden>
      <strong>Distribución</strong>
      <div id="presets"></div>
      <label class="row"><span>Escala general</span><input type="range" id="scale" min="70" max="140" step="5"><output></output></label>
      <strong>Joystick</strong>
      <label class="row"><span>Zona muerta</span><input type="range" id="deadzone" min="5" max="45" step="1"><output></output></label>
      <label class="row"><span>Diagonales</span><input type="range" id="diagonal" min="20" max="80" step="2" title="Un valor menor facilita marcar diagonales"><output></output></label>
      <label class="check"><input type="checkbox" id="fourway"> Solo 4 direcciones (sin diagonales)</label>
      <label class="check"><input type="checkbox" id="floating"> Joystick flotante al tocar una zona libre</label>
      <strong>Botones</strong>
      <label class="check"><input type="checkbox" id="wide-hit"> Área táctil ampliada</label>
      <label class="check"><input type="checkbox" id="slide-off"> Soltar al deslizar el dedo fuera</label>
      <label class="check"><input type="checkbox" id="slide-buttons"> Cambiar de botón al deslizar el dedo</label>
      <label class="check"><input type="checkbox" id="vibrate"> Vibración al pulsar</label>
      <label class="check"><input type="checkbox" id="turbo"> Turbo al mantener un botón</label>
      <label class="row"><span>Velocidad turbo</span><input type="range" id="turbo-rate" min="2" max="15" step="1"><output></output></label>
      <div id="turbo-buttons" class="chips" aria-label="Botones con turbo"></div>
    </div>
  </section>
  <div id="editbar" hidden><button id="save">Guardar</button><button id="cancel">Cancelar</button><button id="restore">Restaurar distribución</button></div></div>`;
  const picker = theme(),
    board = $("board"),
    entry = $<HTMLInputElement>("entry");
  $("jointheme").append(picker);
  const look = loadAppearance();
  const comfort = loadComfort();
  let ws: WebSocket | undefined,
    state: State | undefined,
    layout: Layout = {},
    id = 0,
    last = "",
    lastRaw = "",
    busy = false,
    keepMenu = false,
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
  let stickRect: DOMRect | undefined;
  let floatRect:
    | { left: number; top: number; width: number; height: number }
    | undefined;
  const turbo = new Map<string, { timer: number; down: boolean }>();
  let wakeLock:
    | {
        release(): Promise<void>;
        addEventListener?: (type: string, listener: () => void) => void;
      }
    | undefined;
  let wakeBlocked = false;
  const TURBO_CONTROLS = new Set([
    "A",
    "B",
    "X",
    "Y",
    "L1",
    "L2",
    "R1",
    "R2",
  ]);

  function buzz(ms = 8) {
    if (!comfort.vibrate) return;
    try {
      if (typeof navigator.vibrate === "function") navigator.vibrate(ms);
    } catch {
      /* La vibración es opcional. */
    }
  }
  function paintLabels() {
    for (const [key, el] of pieces) {
      if (key === "pad") continue;
      const span = el.querySelector<HTMLElement>("span");
      if (!span) continue;
      const mapped = state?.keys?.[key];
      const useKey = look.keysOn && state?.output !== "gamepad" && !!mapped;
      span.textContent = useKey ? shortKey(mapped!) : key;
      span.classList.toggle("key-label", useKey);
      el.setAttribute(
        "aria-label",
        useKey ? `${key} · tecla ${shortKey(mapped!)}` : key,
      );
    }
  }
  function refreshLook() {
    applyAppearance(look);
    board.dataset.hit = comfort.wideHit ? "wide" : "normal";
    paintLabels();
  }
  function rawHeld() {
    return [...new Set([...touches.values()].flat())].sort();
  }
  function stopTurbo() {
    for (const pulse of turbo.values()) window.clearInterval(pulse.timer);
    turbo.clear();
  }
  function syncTurbo(raw: string[]) {
    const enabled = comfort.turbo
      ? raw.filter((key) => comfort.turboButtons.includes(key))
      : [];
    for (const [key, pulse] of turbo) {
      if (!enabled.includes(key)) {
        window.clearInterval(pulse.timer);
        turbo.delete(key);
      }
    }
    for (const key of enabled) {
      if (turbo.has(key)) continue;
      const pulse = { timer: 0, down: true };
      pulse.timer = window.setInterval(() => {
        pulse.down = !pulse.down;
        input();
      }, Math.max(500 / comfort.turboRate, state?.hold_ms || 0));
      turbo.set(key, pulse);
    }
  }
  function centerStick() {
    stickPointer = undefined;
    stickRect = undefined;
    thumb.classList.remove("engaged");
    thumb.style.transform = "";
    if (floatRect) {
      floatRect = undefined;
      const pad = pieces.get("pad");
      if (pad) {
        pad.classList.remove("floating");
        position("pad");
      }
    }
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
  function input(release = false) {
    const raw = rawHeld();
    syncTurbo(raw);
    const held = raw.filter((key) => turbo.get(key)?.down !== false);
    const sig = held.join(",");
    if (release) {
      if (state) send({ type: "release" });
    } else if (last !== sig) {
      const message: { type: string; controls: string[]; id?: number } = { type: "input", controls: held };
      if (start && performance.now() - start < 60000) {
        message.id = ++id;
        pending.set(message.id, performance.now());
        sent++;
      }
      send(message);
    }
    if (last !== sig) {
      last = sig;
      for (const [key, el] of pieces)
        if (key !== "pad") el.classList.toggle("pressed", held.includes(key));
    }
    const rawSig = raw.join(",");
    if (rawSig !== lastRaw) {
      const prev = lastRaw ? lastRaw.split(",") : [];
      if (raw.some((k) => !prev.includes(k))) {
        const direction = raw.some(
          (k) =>
            ["up", "down", "left", "right"].includes(k) && !prev.includes(k),
        );
        buzz(direction ? 6 : 10);
      }
      lastRaw = rawSig;
    }
  }
  function clear() {
    centerStick();
    touches.clear();
    drags.clear();
    stopTurbo();
    input(true);
  }
  function position(key: string) {
    const b = layout[key] || initial[key],
      el = pieces.get(key)!;
    const { width: w, height: h } = board.getBoundingClientRect();
    const size = (Math.min(w, h) * b[2] * (comfort.scale / 100)) / 100;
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
    for (const key of pieces.keys())
      if (!(key === "pad" && floatRect)) position(key);
    if (stickPointer !== undefined && !floatRect)
      stickRect = pieces.get("pad")?.getBoundingClientRect();
  }
  function moveStickAt(
    clientX: number,
    clientY: number,
    r: { left: number; top: number; width: number; height: number },
  ) {
    const dx = clientX - r.left - r.width / 2;
    const dy = clientY - r.top - r.height / 2;
    const distance = Math.hypot(dx, dy);
    const radius = Math.min(r.width, r.height) / 2;
    // A captured finger can travel beyond the base while the thumb stays inside.
    const scale = distance ? Math.min(1, (radius * 0.53) / distance) : 1;
    thumb.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
    if (distance <= radius * (comfort.deadzone / 100)) return [];
    if (comfort.fourWay) {
      if (Math.abs(dx) >= Math.abs(dy))
        return [dx < 0 ? "left" : "right"];
      return [dy < 0 ? "up" : "down"];
    }
    const ratio = comfort.diagonal / 100;
    const keys: string[] = [];
    if (Math.abs(dx) > ratio * Math.abs(dy))
      keys.push(dx < 0 ? "left" : "right");
    if (Math.abs(dy) > ratio * Math.abs(dx)) keys.push(dy < 0 ? "up" : "down");
    return keys;
  }
  function moveStick(e: PointerEvent, base: HTMLElement) {
    stickRect ??= base.getBoundingClientRect();
    return moveStickAt(e.clientX, e.clientY, stickRect);
  }
  function startFloating(e: PointerEvent) {
    const boardRect = board.getBoundingClientRect();
    const b = layout.pad || initial.pad;
    const size =
      (Math.min(boardRect.width, boardRect.height) *
        b[2] *
        (comfort.scale / 100)) /
      100;
    const width = Math.min(boardRect.width, size);
    const height = Math.min(boardRect.height, size);
    const left = Math.max(
      boardRect.left,
      Math.min(boardRect.right - width, e.clientX - width / 2),
    );
    const top = Math.max(
      boardRect.top,
      Math.min(boardRect.bottom - height, e.clientY - height / 2),
    );
    floatRect = { left, top, width, height };
    const pad = pieces.get("pad")!;
    pad.classList.add("floating");
    Object.assign(pad.style, {
      width: width + "px",
      height: height + "px",
      left: left - boardRect.left + "px",
      top: top - boardRect.top + "px",
    });
    stickPointer = e.pointerId;
    thumb.classList.add("engaged");
    touches.set(e.pointerId, moveStickAt(e.clientX, e.clientY, floatRect));
    input();
  }
  function releaseFloating(e: PointerEvent) {
    if (!floatRect || stickPointer !== e.pointerId) return;
    touches.delete(e.pointerId);
    centerStick();
    input();
  }
  const refreshDisplay = display(() => {
    clear();
    draw();
  });
  const refreshInvitations = invitations(send);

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
    el.dataset.piece = key;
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
                Math.min(
                  58,
                  d.box[2] +
                    ((dx + dy) * 100) /
                      (Math.min(w, h) * (comfort.scale / 100)),
                ),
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
      } else if (
        key !== "pad" &&
        (comfort.slideOff || comfort.slideButtons) &&
        active() &&
        touches.has(e.pointerId)
      ) {
        if (comfort.slideButtons) {
          const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-control]");
          touches.set(e.pointerId, hit && board.contains(hit) ? [hit.dataset.control!] : []);
          input();
          return;
        }
        const r = el.getBoundingClientRect();
        const margin = comfort.wideHit ? 8 : 0;
        if (
          e.clientX < r.left - margin ||
          e.clientX > r.right + margin ||
          e.clientY < r.top - margin ||
          e.clientY > r.bottom + margin
        ) {
          touches.delete(e.pointerId);
          input();
        }
      }
    };
    const release = (e: PointerEvent) => {
      if (stickPointer === e.pointerId) centerStick();
      drags.delete(e.pointerId);
      if (touches.delete(e.pointerId)) input();
    };
    el.onpointerup = el.onpointercancel = el.onlostpointercapture = release;
  }
  board.addEventListener("pointerdown", (e) => {
    if (
      e.target !== board ||
      !comfort.floating ||
      !active() ||
      stickPointer !== undefined
    )
      return;
    e.preventDefault();
    board.setPointerCapture(e.pointerId);
    startFloating(e);
  });
  board.addEventListener("pointermove", (e) => {
    if (floatRect && stickPointer === e.pointerId) {
      touches.set(e.pointerId, moveStickAt(e.clientX, e.clientY, floatRect));
      input();
    }
  });
  board.addEventListener("pointerup", releaseFloating);
  board.addEventListener("pointercancel", releaseFloating);
  board.addEventListener("lostpointercapture", releaseFloating);

  function structuredCopy(v: Layout): Layout {
    return JSON.parse(JSON.stringify(v));
  }
  function bindRange(
    id: string,
    value: number,
    format: (v: number) => string,
    onInput: (v: number) => void,
  ) {
    const input = $<HTMLInputElement>(id);
    const out = input.parentElement!.querySelector("output")!;
    input.value = String(value);
    out.textContent = format(value);
    input.oninput = () => {
      const v = Number(input.value);
      out.textContent = format(v);
      onInput(v);
    };
  }
  function bindCheck(
    id: string,
    checked: boolean,
    onChange: (v: boolean) => void,
  ) {
    const input = $<HTMLInputElement>(id);
    input.checked = checked;
    input.onchange = () => onChange(input.checked);
  }

  function saveLook() {
    saveAppearance(look);
  }
  const paletteInputs = new Map<PaletteKey, HTMLInputElement>();
  const paletteNames: Record<PaletteKey, string> = {
    surface: "Fondo",
    legend: "Texto",
    rim: "Borde",
    base: "Joystick",
    key: "Botones",
    accent: "Acento",
  };
  for (const key of PALETTE_KEYS) {
    const label = element("label");
    label.append(element("span", paletteNames[key]));
    const input = document.createElement("input");
    input.type = "color";
    input.value = look.colors[key];
    input.oninput = () => {
      look.colors[key] = input.value;
      if (!look.paletteOn) {
        look.paletteOn = true;
        paletteOn.checked = true;
        syncPaletteDisabled();
      }
      saveLook();
      refreshLook();
    };
    label.append(input);
    $("palette").append(label);
    paletteInputs.set(key, input);
  }
  const paletteOn = $<HTMLInputElement>("palette-on");
  function syncPaletteDisabled() {
    paletteOn.checked = look.paletteOn;
    for (const input of paletteInputs.values())
      input.disabled = !look.paletteOn;
  }
  paletteOn.onchange = () => {
    look.paletteOn = paletteOn.checked;
    const untouched = PALETTE_KEYS.every(
      (key) =>
        look.colors[key].toLowerCase() ===
        defaultAppearance.colors[key].toLowerCase(),
    );
    if (look.paletteOn && untouched) {
      seedPaletteFromGame(look);
      for (const key of PALETTE_KEYS)
        paletteInputs.get(key)!.value = look.colors[key];
    }
    saveLook();
    syncPaletteDisabled();
    refreshLook();
  };
  syncPaletteDisabled();

  const formSelect = $<HTMLSelectElement>("form");
  formSelect.value = look.form;
  formSelect.onchange = () => {
    look.form = formSelect.value as Appearance["form"];
    saveLook();
    refreshLook();
  };
  bindRange("opacity", look.opacity, (v) => v + " %", (v) => {
    look.opacity = v;
    saveLook();
    refreshLook();
  });
  bindRange("border", look.border, (v) => v + " px", (v) => {
    look.border = v;
    saveLook();
    refreshLook();
  });
  bindRange("label-size", look.label, (v) => v + " %", (v) => {
    look.label = v;
    saveLook();
    refreshLook();
  });
  bindCheck("show-keys", look.keysOn, (v) => {
    look.keysOn = v;
    saveLook();
    paintLabels();
  });

  const chips = new Map<string, HTMLButtonElement>();
  const visibility: [string, string][] = [
    ["pad", "Joystick"],
    ...["A", "B", "X", "Y", "L1", "L2", "R1", "R2", "Select", "Start"].map(
      (k) => [k, k] as [string, string],
    ),
  ];
  function syncChips() {
    for (const [key, chip] of chips)
      chip.setAttribute(
        "aria-pressed",
        String(!look.hidden.includes(key)),
      );
  }
  for (const [key, text] of visibility) {
    const chip = element("button", text);
    chip.type = "button";
    chip.onclick = () => {
      if (look.hidden.includes(key))
        look.hidden = look.hidden.filter((k) => k !== key);
      else look.hidden = [...look.hidden, key];
      saveLook();
      refreshLook();
      syncChips();
      clear();
    };
    chips.set(key, chip);
    $("hidden-controls").append(chip);
  }
  syncChips();

  const presetsEl = $("presets");
  for (const name of Object.keys(presets)) {
    const preset = element("button", name);
    preset.type = "button";
    preset.onclick = () => {
      if (!state || busy) return;
      layout = structuredCopy(presets[name]);
      draw();
      keepMenu = true;
      busy = true;
      send({ type: "layout", layout });
    };
    presetsEl.append(preset);
  }
  bindRange("scale", comfort.scale, (v) => v + " %", (v) => {
    comfort.scale = v;
    saveComfort(comfort);
    draw();
  });
  bindRange("deadzone", comfort.deadzone, (v) => v + " %", (v) => {
    comfort.deadzone = v;
    saveComfort(comfort);
  });
  bindRange("diagonal", comfort.diagonal, (v) => v + " %", (v) => {
    comfort.diagonal = v;
    saveComfort(comfort);
  });
  bindRange("turbo-rate", comfort.turboRate, (v) => v + " Hz", (v) => {
    comfort.turboRate = v;
    saveComfort(comfort);
    stopTurbo();
    input();
  });
  bindCheck("fourway", comfort.fourWay, (v) => {
    comfort.fourWay = v;
    saveComfort(comfort);
  });
  bindCheck("floating", comfort.floating, (v) => {
    comfort.floating = v;
    saveComfort(comfort);
    if (!v) centerStick();
  });
  bindCheck("wide-hit", comfort.wideHit, (v) => {
    comfort.wideHit = v;
    saveComfort(comfort);
    board.dataset.hit = v ? "wide" : "normal";
  });
  bindCheck("slide-off", comfort.slideOff, (v) => {
    comfort.slideOff = v;
    saveComfort(comfort);
  });
  bindCheck("slide-buttons", comfort.slideButtons, (v) => {
    comfort.slideButtons = v;
    saveComfort(comfort);
  });
  bindCheck("vibrate", comfort.vibrate, (v) => {
    comfort.vibrate = v;
    saveComfort(comfort);
    if (v) buzz(12);
  });
  bindCheck("turbo", comfort.turbo, (v) => {
    comfort.turbo = v;
    saveComfort(comfort);
    stopTurbo();
    input();
  });
  for (const key of TURBO_CONTROLS) {
    const chip = element("button", key);
    chip.setAttribute("aria-pressed", String(comfort.turboButtons.includes(key)));
    chip.onclick = () => {
      comfort.turboButtons = comfort.turboButtons.includes(key)
        ? comfort.turboButtons.filter((button) => button !== key)
        : [...comfort.turboButtons, key];
      chip.setAttribute("aria-pressed", String(comfort.turboButtons.includes(key)));
      saveComfort(comfort);
      stopTurbo();
      input();
    };
    $("turbo-buttons").append(chip);
  }

  const wakeCheck = $<HTMLInputElement>("wake");
  const orientCheck = $<HTMLInputElement>("orient");
  const wakeStatus = $<HTMLOutputElement>("wake-status");
  const orientStatus = $<HTMLOutputElement>("orient-status");
  const orientationApi = screen.orientation as
    | (ScreenOrientation & {
        lock?: (orientation: string) => Promise<void>;
        unlock?: () => void;
      })
    | undefined;
  async function updateWakeLock() {
    const nav = navigator as Navigator & {
      wakeLock?: { request(type: "screen"): Promise<NonNullable<typeof wakeLock>> };
    };
    if (!comfort.wake) {
      wakeBlocked = false;
      const lock = wakeLock;
      wakeLock = undefined;
      if (lock) {
        try {
          await lock.release();
        } catch {
          /* Ya estaba liberado. */
        }
      }
      wakeStatus.textContent = "";
      return;
    }
    if (wakeBlocked || wakeLock) return;
    if (!nav.wakeLock) {
      wakeBlocked = true;
      wakeStatus.textContent =
        "No disponible en este navegador para mantener la pantalla encendida.";
      return;
    }
    if (document.visibilityState !== "visible") return;
    try {
      const lock = await nav.wakeLock.request("screen");
      if (!comfort.wake) {
        await lock.release();
        return;
      }
      wakeLock = lock;
      wakeStatus.textContent = "";
      lock.addEventListener?.("release", () => {
        if (wakeLock === lock) wakeLock = undefined;
      });
    } catch {
      wakeBlocked = true;
      wakeStatus.textContent =
        "Requiere HTTPS (o localhost) y la pantalla visible.";
    }
  }
  async function lockLandscape() {
    if (!comfort.orientation || !document.fullscreenElement) return;
    if (!orientationApi?.lock) {
      orientStatus.textContent =
        "El navegador no permite bloquear la orientación; gira el teléfono.";
      return;
    }
    try {
      await orientationApi.lock("landscape");
      orientStatus.textContent = "";
    } catch {
      orientStatus.textContent =
        "No se pudo bloquear la orientación; gira el teléfono.";
    }
  }
  wakeCheck.checked = comfort.wake;
  orientCheck.checked = comfort.orientation;
  wakeCheck.onchange = () => {
    comfort.wake = wakeCheck.checked;
    wakeBlocked = false;
    saveComfort(comfort);
    void updateWakeLock();
  };
  orientCheck.onchange = () => {
    comfort.orientation = orientCheck.checked;
    saveComfort(comfort);
    if (!comfort.orientation) {
      orientStatus.textContent = "";
      if (!document.fullscreenElement) return;
      try {
        orientationApi?.unlock?.();
      } catch {
        /* Sin bloqueo activo. */
      }
    } else void lockLandscape();
  };
  document.addEventListener("fullscreenchange", () => {
    if (document.fullscreenElement) void lockLandscape();
    else orientStatus.textContent = "";
  });
  refreshLook();

  function accept(s: State) {
    const changed = !state || s.rev !== state.rev;
    state = s;
    if (changed) {
      clear();
      busy = false;
      layout = structuredCopy(s.layout);
      if (!keepMenu) $("options").hidden = true;
      keepMenu = false;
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
    if (changed) {
      paintLabels();
      draw();
    }
    if (comfort.wake && !wakeLock) void updateWakeLock();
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
    keepMenu = false;
    last = "";
    lastRaw = "";
    stopTurbo();
    wakeBlocked = false;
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
      stopTurbo();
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
  function show(view: View) {
    if (!state) return;
    clear();
    $("options").hidden = false;
    $("options").scrollTop = 0;
    $("actions").hidden = view !== "actions";
    $("previous").hidden = view === "actions";
    $("invitations").hidden = view !== "invitations";
    $("display").hidden = view !== "display";
    $("design").hidden = view !== "design";
    $("feel").hidden = view !== "feel";
    $("title").textContent =
      view === "actions"
        ? `J${state.slot} · ${state.profile}`
        : view === "display"
          ? "Pantalla"
          : view === "design"
            ? "Diseño del mando"
            : view === "feel"
              ? "Ajustes de juego"
              : "Invitar jugador";
    if (view === "invitations") refreshInvitations(state, true);
    if (view === "display") refreshDisplay();
    if (view === "display" && comfort.wake && !wakeLock) void updateWakeLock();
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
  $("design").onclick = () => show("design");
  $("feel").onclick = () => show("feel");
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
    else if (comfort.wake) {
      wakeBlocked = false;
      void updateWakeLock();
    }
  });
  window.addEventListener("pagehide", () => {
    clear();
    if (wakeLock) {
      const lock = wakeLock;
      wakeLock = undefined;
      void lock.release().catch(() => {});
    }
    ws?.close();
  });
  document.addEventListener("contextmenu", (e) => e.preventDefault());
}
