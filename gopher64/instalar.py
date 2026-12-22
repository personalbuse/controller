"""Instala los cuatro perfiles de Sobremesa con Gopher64 cerrado."""
import argparse
import json
from pathlib import Path
from tempfile import NamedTemporaryFile

FLATPAK = Path.home() / ".var/app/io.github.gopher64.gopher64/config/gopher64/config.json"


def instalar(destino):
    original = destino.read_bytes()
    config = json.loads(original)
    entrada = config["input"]
    perfiles = json.loads(Path(__file__).with_name("perfiles.json").read_text())
    if len(entrada["input_profiles"]["default"].get("inputs", [])) != 19:
        raise ValueError("Se necesita el formato de perfiles de Gopher64 v1.2.6.")
    entrada["input_profiles"].update(perfiles)
    entrada["input_profile_binding"] = list(perfiles)
    entrada["controller_enabled"] = [True] * 4
    entrada["controller_assignment"] = [None] * 4
    entrada["emulate_vru"] = False
    if config == json.loads(original):
        print("Los cuatro perfiles ya están activos.")
        return
    with NamedTemporaryFile(dir=destino.parent, prefix="config-antes-de-sobremesa-",
                            suffix=".json", delete=False) as copia:
        copia.write(original)
    print("Copia de seguridad:", copia.name)
    with NamedTemporaryFile(dir=destino.parent, mode="w", encoding="utf-8",
                            delete=False) as temporal:
        json.dump(config, temporal, ensure_ascii=False, indent=2)
        temporal.write("\n")
    Path(temporal.name).replace(destino)
    print("Puertos 1–4 activos:", ", ".join(perfiles))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, default=FLATPAK)
    try:
        instalar(parser.parse_args().config)
    except (ValueError, KeyError, OSError) as exc:
        parser.exit(1, f"No se pudieron instalar los perfiles: {exc}\n")
