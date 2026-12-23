import asyncio
import base64
import io
import ipaddress
import json
import logging
import os
import secrets
import subprocess
from contextlib import asynccontextmanager
from functools import lru_cache
from pathlib import Path

import qrcode
import qrcode.image.svg
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.websockets import WebSocketState

from game import CONTROLS, KEYS, Inputs, LinuxGamepads, LinuxKeyboard, Store, profile, valid_layout

ROOT = Path(__file__).resolve().parent
LOCAL = {"localhost", "127.0.0.1", "::1"}

def lan_address():
    if supplied := os.getenv("MANDOS_IP"):
        return str(ipaddress.IPv4Address(supplied))
    try:
        interfaces = json.loads(subprocess.check_output(
            ["ip", "-j", "-4", "addr", "show", "up", "scope", "global"], text=True))
        return next(addr["local"] for iface in interfaces for addr in iface["addr_info"])
    except (OSError, subprocess.SubprocessError, ValueError, StopIteration):
        logging.warning("Dirección Wi-Fi no disponible. Configura MANDOS_IP.")
        return "127.0.0.1"

def host_only(req):
    if not req.client or req.client.host not in LOCAL or req.url.hostname not in LOCAL:
        raise HTTPException(403, "Abre el panel desde localhost en el PC.")
    if req.method == "POST" and req.headers.get("origin") != str(req.base_url).rstrip("/"):
        raise HTTPException(403, "Origen incorrecto.")

def create_app(path=None, keyboard_factory=LinuxKeyboard, gamepad_factory=LinuxGamepads):
    def open_device(output):
        return gamepad_factory() if output == "gamepad" else keyboard_factory()

    @asynccontextmanager
    async def lifespan(app):
        nonlocal store, inputs, problem, address
        store = Store(path or Path(os.getenv("XDG_CONFIG_HOME", Path.home() / ".config")) / "sobremesa/profiles.json")
        address = lan_address()
        try:
            device = open_device(store.output)
        except (ImportError, OSError) as exc:
            device = None
            problem = "Entrada virtual inactiva. Comprueba python-evdev y el acceso a /dev/uinput."
            logging.warning("%s %s", problem, exc)
        inputs = Inputs(device, store.output, store.hold_ms)
        url = f"http://{address}:{os.getenv('PORT', '8080')}/play"
        print(
            f"\nJugador 1 (J1) · Código: {codes[0]}\n"
            f"Dirección: {url}\n"
            f"Conexión directa: {url}#{codes[0]}\n",
            flush=True,
        )
        try:
            yield
        finally:
            inputs.close()

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None)
    store = inputs = None
    problem, address, paused = "", "", False
    codes = [secrets.token_hex(5).upper() for _ in range(4)]
    peers = {}
    editing = set()
    revisions = [0] * 4

    def invalidate(slots):
        for i in slots:
            inputs.release(i)
            revisions[i] += 1
            editing.discard(i)

    def free_slots():
        return [i+1 for i in range(store.data["count"]) if i not in peers]

    def state(i):
        return dict(type="state", slot=i+1, profile=store.data["active"], layout=store.slots[i]["layout"],
                    keys=dict(store.slots[i]["keys"]), count=store.data["count"], free=free_slots(),
                    output=store.output, hold_ms=store.hold_ms,
                    rev=revisions[i], editing=i in editing, paused=paused, problem=problem)

    def link(req):
        return f"http://{address}:{req.url.port or 80}"

    @lru_cache(maxsize=4)
    def qr_svg(url):
        img = qrcode.make(url, image_factory=qrcode.image.svg.SvgPathFillImage)
        out = io.BytesIO()
        img.save(out)
        return out.getvalue()

    def invite(sock, i, msg):
        slot = msg.get("slot")
        if type(slot) is not int or not 1 <= slot <= 4:
            raise ValueError()
        # Check the requested number and persist before yielding to another phone.
        if msg.get("enable") is True and slot == store.data["count"] + 1 and not free_slots():
            store.change(lambda d: d.update(count=slot))
        reply = state(i)
        if slot in reply["free"]:
            address = link(sock) + "/play"
            code = codes[slot-1]
            svg = qr_svg(f"{address}#{code}")
            reply["invitation"] = dict(slot=slot, address=address, code=code,
                                       qr="data:image/svg+xml;base64," + base64.b64encode(svg).decode())
        return reply

    @app.get("/api/host")
    async def host(req: Request):
        host_only(req)
        return dict(active=store.data["active"], profiles=list(store.data["profiles"]), count=store.data["count"],
                    slots=store.slots, connected=[i in peers for i in range(4)], codes=codes,
                    address=link(req), paused=paused, problem=problem,
                    output=store.output, hold_ms=store.hold_ms)

    @app.get("/api/qr/{slot}")
    async def qr(slot: int, req: Request):
        host_only(req)
        if not 1 <= slot <= store.data["count"]:
            raise HTTPException(404)
        svg = qr_svg(f"{link(req)}/play#{codes[slot-1]}")
        return Response(svg, media_type="image/svg+xml", headers={"Cache-Control": "no-store"})

    @app.post("/api/host")
    async def change(req: Request, cmd: dict):
        nonlocal paused, inputs, problem
        host_only(req)
        action, value = cmd.get("action"), cmd.get("value")
        if action == "pause" and type(value) is bool:
            paused = value
            invalidate(range(4))
        elif action == "hold_ms" and type(value) is int and 0 <= value <= 80:
            store.change(lambda d: d.update(hold_ms=value))
            invalidate(range(4))
            inputs.hold_ms = value
        elif action == "output" and value in ("keyboard", "gamepad"):
            if value != store.output or not inputs.device:
                try:
                    device = open_device(value)
                except (ImportError, OSError) as exc:
                    raise HTTPException(503, f"No se pudo activar la entrada virtual: {exc}") from exc
                try:
                    store.change(lambda d: d.update(output=value))
                except OSError:
                    device.close()
                    raise
                invalidate(range(4))
                inputs.close()
                inputs = Inputs(device, value, store.hold_ms)
                problem = ""
        elif action == "count" and type(value) is int and 1 <= value <= 4:
            store.change(lambda d: d.update(count=value))
            invalidate(range(value, 4))
            for i, peer in list(peers.items()):
                if i >= value and peer.application_state == WebSocketState.CONNECTED:
                    await peer.close(1008, "Puesto desactivado")
        elif action in ("profile", "create") and isinstance(value, str) and 0 < len(value.strip()) <= 48:
            value = value.strip()
            if (value in store.data["profiles"]) != (action == "profile"):
                raise HTTPException(409, "Comprueba el nombre del perfil.")
            def select(data):
                if action == "create":
                    data["profiles"][value] = profile()
                data["active"] = value
            store.change(select)
            invalidate(range(4))
        elif action == "bind":
            i, control = cmd.get("slot"), cmd.get("control")
            if type(i) is not int or not 0 <= i < 4 or control not in CONTROLS or not isinstance(value,str) or value not in KEYS:
                raise HTTPException(400, "Tecla no disponible.")
            if cmd.get("profile") != store.data["active"]:
                raise HTTPException(409, "Ha cambiado el perfil.")
            store.change(lambda d: d["profiles"][d["active"]][i]["keys"].update({control: value}))
            invalidate([i])
        else:
            raise HTTPException(400, "Acción desconocida.")
        return {"ok": True}

    @app.websocket("/ws")
    async def ws(sock: WebSocket):
        if sock.headers.get("origin") != "http://" + sock.headers.get("host", ""):
            await sock.close(1008)
            return
        await sock.accept()
        i = None
        try:
            hello = await asyncio.wait_for(sock.receive_json(), 5)
            code = hello.get("code") if isinstance(hello, dict) else None
            if code not in codes[:store.data["count"]]:
                await sock.close(1008, "Código incorrecto o puesto desactivado")
                return
            idx = codes.index(code)
            if idx in peers:
                await sock.close(1008, "Puesto ocupado")
                return
            i = idx
            peers[i] = sock
            await sock.send_json(state(i))
            while True:
                async with asyncio.timeout(5):
                    msg = await sock.receive_json()
                if not isinstance(msg, dict):
                    raise ValueError()
                kind = msg.get("type")
                if i >= store.data["count"]:
                    break
                if kind == "sync" or msg.get("rev") != revisions[i]:
                    await sock.send_json(state(i))
                elif kind == "invite":
                    await sock.send_json(invite(sock, i, msg))
                elif kind == "release":
                    inputs.release(i)
                elif kind == "input":
                    controls = msg.get("controls")
                    if not isinstance(controls, list) or len(controls)>14 or any(k not in CONTROLS for k in controls):
                        raise ValueError()
                    if not paused and i not in editing and inputs.device:
                        if inputs.output == "gamepad":
                            inputs.set(i, set(controls), CONTROLS[:4])
                        else:
                            keys = store.slots[i]["keys"]
                            inputs.set(i, {keys[k] for k in controls}, {keys[k] for k in CONTROLS[:4]})
                        if "id" in msg:
                            await sock.send_json({"type":"ack", "id":msg["id"]})
                    else:
                        await sock.send_json(state(i))
                elif kind in ("edit", "cancel", "save", "layout"):
                    if kind == "layout":
                        layout = msg.get("layout")
                        if not valid_layout(layout):
                            raise ValueError()
                        store.change(lambda d: d["profiles"][d["active"]][i].update(layout=layout))
                    elif kind == "save":
                        layout = msg.get("layout")
                        if i not in editing or not valid_layout(layout):
                            raise ValueError()
                        store.change(lambda d: d["profiles"][d["active"]][i].update(layout=layout))
                    invalidate([i])
                    if kind == "edit":
                        editing.add(i)
                    await sock.send_json(state(i))
                else:
                    raise ValueError()
        except WebSocketDisconnect:
            pass
        except (TimeoutError, ValueError, KeyError):
            if sock.application_state == WebSocketState.CONNECTED:
                await sock.close(1008, "Sesión vencida o mensaje incorrecto")
        finally:
            if i is not None:
                peers.pop(i, None)
                invalidate([i])

    @app.get("/play")
    async def play():
        return FileResponse(ROOT / "dist/index.html")

    app.mount("/", StaticFiles(directory=ROOT / "dist", html=True, check_dir=False))
    return app

app = create_app()
if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "8080")),
                proxy_headers=False, ws_max_size=4096, ws_per_message_deflate=False)
