"""Persistent profiles and Linux input devices."""
import asyncio
import json
import math
import os
from collections import deque
from pathlib import Path
from copy import deepcopy

CONTROLS = "up down left right A B X Y L1 L2 R1 R2 Start Select".split()
PIECES = ["pad", *CONTROLS[4:]]
KEYS = {f"Key{k}": k for k in "ABCDEFGHIJKLMNOPQRSTUVWXYZ"}
KEYS.update({f"Digit{i}": str(i) for i in range(10)})
KEYS.update({f"Arrow{d}": d.upper() for d in ["Up", "Down", "Left", "Right"]})
KEYS.update(dict(Space="SPACE", Enter="ENTER", Backspace="BACKSPACE", Tab="TAB",
                 Comma="COMMA", Period="DOT", Slash="SLASH", Minus="MINUS",
                 Equal="EQUAL", Semicolon="SEMICOLON", Quote="APOSTROPHE",
                 BracketLeft="LEFTBRACE", BracketRight="RIGHTBRACE", Backslash="BACKSLASH",
                 ShiftLeft="LEFTSHIFT", ShiftRight="RIGHTSHIFT", Escape="ESC",
                 Home="HOME", End="END", PageUp="PAGEUP", PageDown="PAGEDOWN",
                 Insert="INSERT", Delete="DELETE", Backquote="GRAVE"))
KEYS.update({f"F{i}": f"F{i}" for i in range(1, 13)})
KEYS.update({f"Numpad{i}": f"KP{i}" for i in range(10)})
KEYS.update(dict(ControlLeft="LEFTCTRL", ControlRight="RIGHTCTRL",
                 AltLeft="LEFTALT", AltRight="RIGHTALT",
                 NumpadAdd="KPPLUS", NumpadSubtract="KPMINUS",
                 NumpadMultiply="KPASTERISK", NumpadDivide="KPSLASH",
                 NumpadDecimal="KPDOT", NumpadEnter="KPENTER"))

DEFAULT_HOLD_MS = 25
DEFAULT_KEYS = [
    "ArrowUp ArrowDown ArrowLeft ArrowRight KeyA KeyS KeyD KeyF KeyQ KeyW KeyE KeyR Enter Space",
    "KeyI KeyK KeyJ KeyL KeyB KeyN KeyM Comma KeyU KeyO KeyP BracketLeft Period Slash",
    "Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace Tab",
    "KeyT KeyG KeyV KeyH KeyC KeyX KeyZ KeyY Semicolon Quote BracketRight Backslash Home End",
]

def profile():
    return [{"keys": dict(zip(CONTROLS, row.split(), strict=True)), "layout": {}} for row in DEFAULT_KEYS]

def valid_layout(layout):
    return isinstance(layout, dict) and layout.keys() <= set(PIECES) and all(
        isinstance(box, list) and len(box) == 3 and
        all(type(n) in (int, float) and math.isfinite(n) for n in box) and
        0 <= box[0] <= 100 and 0 <= box[1] <= 100 and 8 <= box[2] <= 58
        for box in layout.values())

class Store:
    def __init__(self, path: Path):
        self.path = path
        self.data = json.loads(path.read_text()) if path.exists() else {
            "active": "Prueba de texto", "count": 2, "profiles": {"Prueba de texto": profile()}}

    def change(self, edit):
        data = deepcopy(self.data)
        edit(data)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False))
        os.replace(tmp, self.path)
        self.data = data

    @property
    def slots(self):
        return self.data["profiles"][self.data["active"]]

    @property
    def output(self):
        return self.data.get("output", "keyboard")

    @property
    def hold_ms(self):
        return self.data.get("hold_ms", DEFAULT_HOLD_MS)

class LinuxKeyboard:
    def __init__(self):
        from evdev import UInput, ecodes
        from evdev.uinput import UInputError
        self.codes = {k: getattr(ecodes, "KEY_" + v) for k, v in KEYS.items()}
        try:
            self.ui = UInput({ecodes.EV_KEY: list(self.codes.values())}, name="Sobremesa")
        except UInputError as exc:
            raise OSError(str(exc)) from exc
        self.ev_key = ecodes.EV_KEY

    def emit(self, events):
        for key, down in events:
            self.ui.write(self.ev_key, self.codes[key], int(down))
        self.ui.syn()

    def close(self):
        self.ui.close()

class LinuxGamepads:
    """Four separate evdev devices, each with a stick and ten buttons."""
    def __init__(self):
        from evdev import AbsInfo, UInput, ecodes
        from evdev.uinput import UInputError
        self.ev_key, self.ev_abs = ecodes.EV_KEY, ecodes.EV_ABS
        self.x, self.y = ecodes.ABS_X, ecodes.ABS_Y
        self.buttons = dict(zip(CONTROLS[4:], [
            ecodes.BTN_SOUTH, ecodes.BTN_EAST, ecodes.BTN_WEST, ecodes.BTN_NORTH,
            ecodes.BTN_TL, ecodes.BTN_TL2, ecodes.BTN_TR, ecodes.BTN_TR2,
            ecodes.BTN_START, ecodes.BTN_SELECT], strict=True))
        axes = [(axis, AbsInfo(0, -32767, 32767, 0, 0, 0)) for axis in (self.x, self.y)]
        self.devices = []
        self.held = [set() for _ in range(4)]
        try:
            for i in range(4):
                self.devices.append(UInput(
                    {self.ev_key: list(self.buttons.values()), self.ev_abs: axes},
                    name=f"Sobremesa J{i+1}", vendor=0x1209, product=0x534F,
                    phys=f"sobremesa/j{i+1}"))
        except (OSError, UInputError) as exc:
            self.close()
            raise OSError(str(exc)) from exc

    def emit(self, slot, events):
        device = self.devices[slot]
        held = self.held[slot]
        axes = False
        for key, down in events:
            if down:
                held.add(key)
            else:
                held.discard(key)
            if key in self.buttons:
                device.write(self.ev_key, self.buttons[key], int(down))
            else:
                axes = True
        if axes:
            device.write(self.ev_abs, self.x, 32767 * (("right" in held) - ("left" in held)))
            device.write(self.ev_abs, self.y, 32767 * (("down" in held) - ("up" in held)))
        device.syn()

    def close(self):
        for device in self.devices:
            device.close()

class Inputs:
    def __init__(self, device, output="keyboard", hold_ms=DEFAULT_HOLD_MS):
        self.device = device
        self.output = output
        self.hold_ms = hold_ms
        self.held = [set() for _ in range(4)]
        self.emitted = [set() for _ in range(4)]
        self.pending = [{} for _ in range(4)]
        self.timers = [{} for _ in range(4)]
        self.changed = [{} for _ in range(4)]
        self.immediate = [set() for _ in range(4)]

    def set(self, slot, keys, immediate=()):
        self.immediate[slot] = set(immediate)
        old = self.held[slot]
        self.held[slot] = keys
        events = []
        for key, down in [(k, False) for k in sorted(old - keys)] + [(k, True) for k in sorted(keys - old)]:
            self.pending[slot].setdefault(key, deque()).append(down)
            if key not in self.timers[slot]:
                self.advance(slot, key, events)
        self.emit(slot, events)

    def advance(self, slot, key, events):
        # A press starts immediately. Only a too-short press/release is extended.
        loop = asyncio.get_running_loop()
        queue = self.pending[slot][key]
        while queue:
            down = queue[0]
            duration = self.hold_ms
            # Movement must stop/change direction immediately.
            if key in self.immediate[slot]:
                duration = 0
            now = loop.time()
            deadline = self.changed[slot].get(key, 0) + duration / 1000
            if deadline > now:
                self.timers[slot][key] = loop.call_at(deadline, self.resume, slot, key)
                return
            queue.popleft()
            self.changed[slot][key] = now
            events.append((key, down))
        self.pending[slot].pop(key)

    def resume(self, slot, key):
        self.timers[slot].pop(key, None)
        events = []
        self.advance(slot, key, events)
        self.emit(slot, events)

    def emit(self, slot, events):
        if not events:
            return
        others = set().union(*(v for i, v in enumerate(self.emitted) if i != slot))
        actual = []
        for key, down in events:
            if down:
                self.emitted[slot].add(key)
            else:
                self.emitted[slot].discard(key)
            if self.output == "gamepad" or key not in others:
                actual.append((key, down))
        if actual and self.device:
            if self.output == "gamepad":
                self.device.emit(slot, actual)
            else:
                self.device.emit(actual)

    def release(self, slot):
        for timer in self.timers[slot].values():
            timer.cancel()
        self.timers[slot].clear()
        self.pending[slot].clear()
        self.changed[slot].clear()
        self.held[slot].clear()
        self.emit(slot, [(key, False) for key in sorted(self.emitted[slot])])

    def close(self):
        for slot in range(4):
            self.release(slot)
        if self.device:
            self.device.close()
