import { app, $, element, button, theme, controls, names } from "./shared";
type Host = {
  active: string;
  profiles: string[];
  count: number;
  slots: { keys: Record<string, string> }[];
  connected: boolean[];
  codes: string[];
  address: string;
  paused: boolean;
  problem: string;
};
const short = (key: string) =>
  key
    .replace(/^Key|^Digit/, "")
    .replace("ArrowUp", "↑")
    .replace("ArrowDown", "↓")
    .replace("ArrowLeft", "←")
    .replace("ArrowRight", "→");
export function host() {
  app.innerHTML = `<header><div class="brand"><b class="logo" aria-hidden="true">✥</b> Sobremesa</div><div class="headtools"><span class="local">● &nbsp; Red local</span><span id="theme"></span></div></header>
  <main><div class="heading"><div><small>Panel del anfitrión</small><h1>Sala de juego</h1></div><button id="pause" class="primary">Pausar mandos</button></div>
  <p id="warning" role="status" hidden></p><div class="settings"><label>Perfil de juego <select id="profiles"></select></label><button id="new">+ Nuevo perfil</button><label>Puestos activos <select id="count"></select></label></div>
  <h2>Puestos</h2><div id="seats"></div><section class="station"><div class="pair"><small id="tag"></small><h2>Conectar mando</h2><img id="qr" width="144" height="144" alt="QR de conexión"><div id="address"></div><strong id="code"></strong></div>
  <div class="mapping"><h2>Asignar teclas</h2><p id="hint">Elige un control y pulsa una tecla física.</p><div id="bindings"></div></div></section>
  <h2>Mapa de teclas</h2><p id="dupes"></p><div class="tablewrap"><table id="table"></table></div></main>`;
  $("theme").append(theme());
  let data: Host,
    selected = 0,
    target = "",
    last = "",
    busy = false;
  const count = $<HTMLSelectElement>("count"),
    profiles = $<HTMLSelectElement>("profiles");
  for (let n = 1; n <= 4; n++) count.add(new Option(String(n)));
  function error(msg: string) {
    $("warning").textContent = msg;
    $("warning").hidden = false;
  }
  async function refresh() {
    const response = await fetch("/api/host", { cache: "no-store" });
    if (!response.ok) throw Error("No se pudo abrir el panel local.");
    const next = (await response.json()) as Host;
    const snapshot = JSON.stringify(next);
    if (last === snapshot) return;
    if (data && (next.active !== data.active || selected >= next.count))
      target = "";
    data = next;
    last = snapshot;
    selected = Math.min(selected, data.count - 1);
    render();
  }
  async function change(action: string, value: unknown, extra = {}) {
    busy = true;
    try {
      const res = await fetch("/api/host", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, value, ...extra }),
      });
      if (!res.ok) throw Error((await res.json()).detail);
      last = "";
      await refresh();
    } catch (e) {
      error(String(e));
    } finally {
      busy = false;
    }
  }
  function render() {
    $("warning").hidden = !data.problem;
    $("warning").textContent = data.problem;
    profiles.replaceChildren(...data.profiles.map((p) => new Option(p, p)));
    profiles.value = data.active;
    count.value = String(data.count);
    $("pause").textContent = data.paused
      ? "▶  Reanudar mandos"
      : "Ⅱ  Pausar mandos";
    $("seats").replaceChildren(
      ...data.slots.map((_, i) => {
        const b = button(
          "",
          () => {
            selected = i;
            target = "";
            render();
          },
          i === selected ? "chosen" : "",
        );
        b.disabled = i >= data.count;
        b.setAttribute("aria-pressed", String(i === selected));
        b.append(
          element("strong", "J" + (i + 1)),
          element(
            "span",
            b.disabled
              ? "Desactivado"
              : data.connected[i]
                ? "● Conectado"
                : "○ Libre",
          ),
        );
        return b;
      }),
    );
    $("tag").textContent = "Jugador " + (selected + 1);
    const qr = "/api/qr/" + (selected + 1);
    const qrImage = $<HTMLImageElement>("qr");
    if (qrImage.dataset.code !== data.codes[selected]) {
      qrImage.src = qr;
      qrImage.dataset.code = data.codes[selected];
    }
    $("address").textContent = data.address + "/play";
    $("code").textContent = data.codes[selected];
    $("hint").textContent = target
      ? "Pulsa la tecla para " +
        (names[target] || target) +
        " · Esc para cancelar."
      : "Elige un control y pulsa una tecla física.";
    $("bindings").replaceChildren(
      ...controls.map((c) => {
        const b = button(
          "",
          () => {
            target = c;
            render();
          },
          target === c ? "chosen" : "",
        );
        b.append(
          element("span", names[c] || c),
          element("kbd", short(data.slots[selected].keys[c])),
        );
        return b;
      }),
    );
    const slots = data.slots.slice(0, data.count);
    const owners = new Map<string, Set<number>>();
    slots.forEach((s, i) =>
      Object.values(s.keys).forEach((k) => {
        if (!owners.has(k)) owners.set(k, new Set());
        owners.get(k)!.add(i);
      }),
    );
    const duplicate = (k: string) => owners.get(k)!.size > 1;
    const duplicates = [...owners.keys()].filter(duplicate);
    $("dupes").textContent = duplicates.length
      ? "Teclas compartidas entre puestos · " + duplicates.map(short).join(", ")
      : "Sin teclas compartidas entre puestos.";
    const table = $<HTMLTableElement>("table");
    table.replaceChildren();
    const head = table.createTHead().insertRow();
    ["Control", ...slots.map((_, i) => "J" + (i + 1))].forEach((v) =>
      head.append(element("th", v)),
    );
    const body = table.createTBody();
    controls.forEach((c) => {
      const row = body.insertRow();
      row.append(element("th", names[c] || c));
      slots.forEach((s) => {
        const k = s.keys[c];
        row.insertCell().textContent = short(k) + (duplicate(k) ? " *" : "");
      });
    });
  }
  document.addEventListener("keydown", (e) => {
    if (!target || e.repeat) return;
    e.preventDefault();
    const control = target;
    target = "";
    render();
    if (e.code !== "Escape")
      void change("bind", e.code, {
        slot: selected,
        control,
        profile: data.active,
      });
  });
  profiles.onchange = () => void change("profile", profiles.value);
  count.onchange = () => void change("count", Number(count.value));
  $("new").onclick = () => {
    const p = prompt("Nombre del nuevo perfil");
    if (p?.trim()) void change("create", p.trim());
  };
  $("pause").onclick = () => {
    if (data) void change("pause", !data.paused);
  };
  async function poll() {
    try {
      if (!busy) await refresh();
    } catch (e) {
      last = "";
      error(String(e));
    }
    setTimeout(poll, 1000);
  }
  void poll();
}
