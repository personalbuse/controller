"""Persistent profiles and shared Linux keyboard ownership."""
import json
import math
import os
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

class Inputs:
    def __init__(self, keyboard):
        self.keyboard = keyboard
        self.held = [set() for _ in range(4)]

    def set(self, slot, keys):
        others = set().union(*(v for i, v in enumerate(self.held) if i != slot))
        old = self.held[slot]
        events = [(k, False) for k in sorted(old - keys - others)]
        events += [(k, True) for k in sorted(keys - old - others)]
        if events and self.keyboard:
            self.keyboard.emit(events)
        self.held[slot] = keys
