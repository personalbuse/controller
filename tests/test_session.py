import base64
import os
import tempfile
import time
import unittest
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from server import create_app

ORIGIN = {"origin": "http://localhost:8080"}

class Keyboard:
    def __init__(self):
        self.events = []
        self.timed_events = []
    def emit(self, events):
        self.events.extend(events)
        self.timed_events.extend((key, down, time.monotonic()) for key, down in events)
    def close(self):
        pass

class Gamepads(Keyboard):
    def emit(self, slot, events):
        self.events.extend((slot, key, down) for key, down in events)

class SessionTest(unittest.TestCase):
    def setUp(self):
        self.stack = self.enterContext(ExitStack())
        folder = self.stack.enter_context(tempfile.TemporaryDirectory())
        self.path = Path(folder) / "profiles.json"
        self.keyboard = Keyboard()
        self.gamepads = Gamepads()
        self.stack.enter_context(patch.dict(os.environ, MANDOS_IP="192.168.1.9"))
        self.client = self.stack.enter_context(TestClient(
            create_app(self.path, lambda: self.keyboard, lambda: self.gamepads), base_url="http://localhost:8080",
            client=("127.0.0.1", 9000)))
        self.codes = self.client.get("/api/host").json()["codes"]
        # Existing tests assert the exact unfiltered sequence.
        self.command("hold_ms", 0)

    def connect(self, idx, stack=None):
        socket = (stack or self.stack).enter_context(self.client.websocket_connect(
            "ws://localhost:8080/ws", headers=ORIGIN))
        socket.send_json({"code": self.codes[idx]})
        return socket, socket.receive_json()["rev"]

    def command(self, action, value, **extra):
        result = self.client.post("/api/host", headers=ORIGIN,
                                  json=dict(action=action, value=value, **extra))
        self.assertEqual(result.status_code, 200, result.text)

    def message(self, peer, kind, **payload):
        socket, rev = peer
        socket.send_json(dict(type=kind, rev=rev, **payload))
        return socket.receive_json()

    def press(self, peer, *controls):
        result = self.message(peer, "input", controls=controls, id=77)
        self.assertEqual(result, {"type":"ack", "id":77})

    def test_text_editor_sequence(self):
        peers = [self.connect(i) for i in range(2)]
        for _ in range(10):
            for peer in peers:
                self.press(peer, "A")
                self.press(peer)
        self.assertEqual(self.keyboard.events,
                         [("KeyA", True),("KeyA", False),("KeyB", True),("KeyB", False)]*10)

    def test_rapid_taps_and_direction_switch(self):
        self.command("hold_ms", 35)
        self.command("count", 4)
        peers = [self.connect(i) for i in range(4)]
        self.press(peers[0], "up")
        self.press(peers[0], "down")
        self.assertEqual(self.keyboard.events[:3], [
            ("ArrowUp", True), ("ArrowUp", False), ("ArrowDown", True)])
        for _ in range(3):
            for peer in peers:
                socket, rev = peer
                socket.send_json(dict(type="input", rev=rev, controls=["A"], id=1))
                socket.send_json(dict(type="input", rev=rev, controls=[], id=2))
            for socket, _ in peers:
                self.assertEqual(socket.receive_json()["id"], 1)
                self.assertEqual(socket.receive_json()["id"], 2)
        time.sleep(.35)
        for key in ("KeyA", "KeyB", "Digit5", "KeyC"):
            self.assertEqual([down for k, down in self.keyboard.events if k == key],
                             [True, False] * 3)
            times = [at for k, _, at in self.keyboard.timed_events if k == key]
            self.assertTrue(all(b - a >= .030 for a, b in zip(times, times[1:])))

    def test_independent_gamepads_and_cancel_queued_taps(self):
        self.command("output", "gamepad")
        self.command("hold_ms", 50)
        p1, p2 = self.connect(0), self.connect(1)
        self.press(p1, "up", "right", "A")
        self.press(p2, "A")
        self.press(p2)
        self.press(p2, "A")
        p2[0].send_json(dict(type="release", rev=p2[1]))
        self.message(p2, "sync")
        time.sleep(.15)
        self.assertEqual(self.gamepads.events, [
            (0, "A", True), (0, "right", True), (0, "up", True),
            (1, "A", True), (1, "A", False)])
        self.command("pause", True)
        self.assertEqual(self.gamepads.events[-3:], [
            (0, "A", False), (0, "right", False), (0, "up", False)])
        self.assertEqual(self.client.get("/api/host").json()["output"], "gamepad")
        self.assertEqual(self.keyboard.events, [])

    def test_diagonal_and_disconnect_with_shared_key(self):
        self.command("count", 4)
        self.command("bind", "KeyA", slot=1, control="A", profile="Prueba de texto")
        p2,p3,p4 = [self.connect(i) for i in range(1,4)]
        with ExitStack() as phone:
            p1 = self.connect(0, phone)
            self.press(p1, "up","A")
            self.press(p1, "up","right","A")
            self.press(p2, "A")
            for peer in (p3,p4):
                self.press(peer, "A")
                self.press(peer)
        self.assertEqual(self.keyboard.events, [
            ("ArrowUp",True),("KeyA",True),("ArrowRight",True),
            ("Digit5",True),("Digit5",False),("KeyC",True),("KeyC",False),
            ("ArrowRight",False),("ArrowUp",False)])
        self.press(p2)
        self.assertEqual(self.keyboard.events[-1],("KeyA",False))

    def test_pause_edit_and_persistent_profiles(self):
        peer = self.connect(0)
        self.press(peer,"A")
        self.command("pause",True)
        self.assertEqual(self.keyboard.events[-1],("KeyA",False))
        self.assertTrue(self.message(peer,"input", controls=["A"])["paused"])
        self.command("pause",False)
        self.command("create","Carreras")
        self.command("bind","KeyG",slot=0,control="A",profile="Carreras")
        peer=(peer[0],self.message(peer,"sync")["rev"])
        self.press(peer,"A")
        editing=self.message(peer,"edit")
        self.assertEqual(self.keyboard.events[-1],("KeyG",False))
        peer=(peer[0],editing["rev"])
        self.assertTrue(self.message(peer,"input",controls=["A"])["editing"])
        layout={"pad":[20,51,36],"A":[85,55,24]}
        self.assertEqual(self.message(peer,"save",layout=layout)["layout"],layout)
        self.command("profile","Prueba de texto")
        self.assertEqual(self.message(peer,"sync")["layout"],{})
        self.command("profile","Carreras")
        with TestClient(create_app(self.path,Keyboard),base_url="http://localhost:8080",client=("127.0.0.1",9001)) as restarted:
            slot=restarted.get("/api/host").json()["slots"][0]
            self.assertEqual(slot["keys"]["A"],"KeyG")
            self.assertEqual(slot["layout"],layout)

    def test_state_keys_and_direct_layout_preset(self):
        peer = self.connect(0)
        self.assertEqual(self.message(peer, "sync")["keys"]["A"], "KeyA")
        layout = {"pad": [20, 55, 42], "A": [88, 55, 15]}
        reply = self.message(peer, "layout", layout=layout)
        self.assertEqual(reply["layout"], layout)
        with TestClient(create_app(self.path, Keyboard), base_url="http://localhost:8080", client=("127.0.0.1", 9003)) as restarted:
            self.assertEqual(restarted.get("/api/host").json()["slots"][0]["layout"], layout)

    def test_silent_phone_times_out_and_releases_keys(self):
        peer = self.connect(0)
        self.press(peer,"A")
        with self.assertRaises(WebSocketDisconnect):
            peer[0].receive_json()
        self.assertEqual(self.keyboard.events,[("KeyA", True), ("KeyA", False)])
        self.press(self.connect(1), "A")

    def test_invite_race_join_full_and_disconnect(self):
        p1, p2 = self.connect(0), self.connect(1)
        self.press(p2, "up", "right", "A")
        for socket, rev in (p1, p2):
            socket.send_json(dict(type="invite", rev=rev, slot=3, enable=True))
        first, second = (peer[0].receive_json() for peer in (p1, p2))
        self.assertEqual(first["invitation"], second["invitation"])
        self.assertEqual(first["free"], [3])
        self.assertEqual(self.client.get("/api/host").json()["count"], 3)
        invite = first["invitation"]
        self.assertEqual(invite["address"], "http://192.168.1.9:8080/play")
        self.assertEqual(invite["code"], self.codes[2])
        svg = base64.b64decode(invite["qr"].split(",")[1])
        self.assertEqual(svg, self.client.get("/api/qr/3").content)
        self.assertIn(b'fill="white"', svg)
        self.assertIn(b'fill="#000000"', svg)
        self.assertEqual(len(self.keyboard.events), 3)
        p3 = self.connect(2)
        for peer in (p1, p2):
            reply = self.message(peer, "invite", slot=3, enable=True)
            self.assertNotIn("invitation", reply)
            self.assertEqual(reply["free"], [])
            self.assertEqual(reply["count"], 3)
        with self.assertRaises(WebSocketDisconnect) as denied:
            self.connect(2)
        self.assertEqual(denied.exception.reason, "Puesto ocupado")
        fourth = self.message(p3, "invite", slot=4, enable=True)
        self.assertEqual(fourth["invitation"]["code"], self.codes[3])
        with ExitStack() as phone:
            self.connect(3, phone)
            full = self.message(p3, "sync")
            self.assertEqual((full["count"], full["free"]), (4, []))
        self.assertEqual(self.message(p1, "sync")["free"], [4])
        self.press(p2)
        self.assertEqual(len(self.keyboard.events), 6)

    def test_invitation_only_for_free_enabled_seats(self):
        peer = self.connect(0)
        for slot in (1, 3, 4):
            reply = self.message(peer, "invite", slot=slot, enable=True)
            self.assertEqual(reply["free"], [2])
            self.assertNotIn("invitation", reply)
        self.connect(1)
        for slot, enable in ((3, False), (4, True)):
            reply = self.message(peer, "invite", slot=slot, enable=enable)
            self.assertEqual(reply["count"], 2)
            self.assertNotIn("invitation", reply)
        self.command("count", 4)
        reply = self.message(peer, "invite", slot=4)
        self.assertEqual(reply["free"], [3, 4])
        self.assertEqual(reply["invitation"]["code"], self.codes[3])
        self.command("count", 2)
        self.assertNotIn("invitation", self.message(peer, "invite", slot=4))
        with self.assertRaises(WebSocketDisconnect) as denied:
            self.connect(3)
        self.assertIn("puesto desactivado", denied.exception.reason)

    def test_unavailable_keyboard(self):
        def unavailable():
            raise PermissionError("/dev/uinput")
        with TestClient(create_app(self.path,unavailable),base_url="http://localhost:8080",client=("127.0.0.1",9002)) as client:
            self.assertIn("/dev/uinput",client.get("/api/host").json()["problem"])

    def test_host_and_local_assets(self):
        self.assertEqual(self.client.get("/api/host",headers={"host":"192.168.1.9:8080"}).status_code,403)
        self.assertEqual(self.client.post("/api/host",json={"action":"count","value":4}).status_code,403)
        self.assertIn("<svg",self.client.get("/api/qr/1").text)
        for path in ("/","/play"):
            self.assertIn('type="module"',self.client.get(path).text)
