export const app = document.querySelector<HTMLDivElement>("#app")!;
export const controls = [
  "up",
  "down",
  "left",
  "right",
  "A",
  "B",
  "X",
  "Y",
  "L1",
  "L2",
  "R1",
  "R2",
  "Start",
  "Select",
];
export const names: Record<string, string> = {
  up: "Arriba",
  down: "Abajo",
  left: "Izquierda",
  right: "Derecha",
};
export const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export function shortKey(key: string) {
  if (key === "ShiftLeft" || key === "ShiftRight") return "⇧";
  return key
    .replace(/^Key|^Digit/, "")
    .replace("ArrowUp", "↑")
    .replace("ArrowDown", "↓")
    .replace("ArrowLeft", "←")
    .replace("ArrowRight", "→")
    .replace("Space", "␣")
    .replace("Enter", "↵")
    .replace("Backspace", "⌫")
    .replace("Tab", "⇥")
    .replace("Escape", "Esc");
}
export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  cls = "",
) {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = cls;
  return e;
}
export function button(text: string, run: () => void, cls = "") {
  const e = element("button", text, cls);
  e.onclick = run;
  return e;
}
export function theme() {
  const select = element("select");
  select.setAttribute("aria-label", "Tema del dispositivo");
  for (const label of ["Sistema", "Día", "Noche"])
    select.add(new Option(label, label));
  select.value = localStorage.getItem("tema") || "Sistema";
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    document.documentElement.dataset.theme =
      select.value === "Sistema"
        ? system.matches
          ? "Noche"
          : "Día"
        : select.value;
  };
  system.addEventListener("change", apply);
  apply();
  select.onchange = () => {
    localStorage.setItem("tema", select.value);
    apply();
  };
  return select;
}
export type Box = [number, number, number];
export type Layout = Record<string, Box>;
