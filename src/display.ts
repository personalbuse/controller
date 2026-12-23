import { $, button } from "./shared";

const styles = [
  "Glaciar",
  "Arcade",
  "Jardín",
  "Duna",
  "Malva",
  "Minimalista",
  "Neón",
  "Contraste",
  "OLED",
];

export function display(onResize: () => void) {
  const choices = styles.map((name) => {
    const choice = button("", () => {
      localStorage.setItem("estilo", name);
      apply(name);
    });
    choice.dataset.style = name;
    choice.innerHTML = `<span class="preview" aria-hidden="true">
      <span class="pad"><span class="stick-thumb"></span></span>
      <span class="face">B</span><span class="face">A</span>
    </span>${name}`;
    return choice;
  });
  function apply(name: string) {
    $("game").dataset.style = name;
    for (const choice of choices)
      choice.setAttribute(
        "aria-pressed",
        String(choice.dataset.style === name),
      );
  }
  $("styles").append(...choices);
  const saved = localStorage.getItem("estilo");
  apply(saved && styles.includes(saved) ? saved : styles[0]);

  const toggle = $("fullscreen");
  const warning = $("fullscreen-warning");
  function refresh() {
    toggle.textContent = document.fullscreenElement
      ? "Salir de pantalla completa"
      : "Entrar en pantalla completa";
    warning.textContent = "";
  }
  function unavailable() {
    warning.textContent = "Pantalla completa no disponible en este navegador.";
  }
  toggle.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (
        document.fullscreenEnabled &&
        document.documentElement.requestFullscreen
      )
        await document.documentElement.requestFullscreen();
      else unavailable();
    } catch {
      unavailable();
    }
  };
  document.addEventListener("fullscreenerror", unavailable);
  document.addEventListener("fullscreenchange", () => {
    refresh();
    if (document.fullscreenElement) $("options").hidden = true;
    onResize();
  });
  return refresh;
}
