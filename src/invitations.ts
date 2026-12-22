import { $, button, element } from "./shared";

export type Room = {
  count: number;
  free: number[];
  invitation?: { slot: number; code: string; address: string; qr: string };
};

export function invitations(send: (msg: object) => void) {
  const panel = $("invitations");
  let selected = 0;
  let shown: Room["invitation"];
  let room: Room;

  function request(slot: number, enable = false) {
    selected = slot;
    shown = undefined;
    panel.replaceChildren(element("p", "Preparando invitación…"));
    send({ type: "invite", slot, enable });
  }

  function render() {
    const { count, free } = room;
    if (selected > count) selected = 0;
    if (!selected && free.length) return request(free[0]);

    panel.replaceChildren();
    if (selected && !free.includes(selected)) {
      shown = undefined;
      panel.append(element("strong", `J${selected} conectado`, "joined"));
    }
    if (!free.length) {
      if (count === 4) panel.append(element("strong", "La sala está completa"));
      else
        panel.append(
          button(
            `Habilitar J${count + 1} e invitar`,
            () => request(count + 1, true),
            "primary",
          ),
        );
      return;
    }

    const seats = element("div", "", "free-seats");
    seats.append(element("span", "Puestos libres"));
    for (const slot of free) {
      const choice = button("J" + slot, () => request(slot));
      choice.setAttribute("aria-pressed", String(slot === selected));
      seats.append(choice);
    }
    const details = element("div", "", "invite-details");
    panel.append(details);
    details.append(seats);
    if (!free.includes(selected)) return;
    if (!shown) return request(selected);
    const qr = element("img");
    qr.src = shown.qr;
    qr.alt = "QR para J" + selected;
    panel.prepend(qr);
    details.prepend(element("h2", `Escanea para unirte como J${selected}`));
    details.append(
      element("span", "O introduce el código en"),
      element("code", shown.address),
      element("strong", shown.code, "manual-code"),
    );
  }

  return (next: Room, opening = false) => {
    if (opening) {
      selected = 0;
      shown = undefined;
    } else if (next.invitation?.slot === selected) {
      shown = next.invitation;
    } else if (
      room.count === next.count &&
      String(room.free) === String(next.free)
    ) {
      return;
    }
    room = next;
    render();
  };
}
