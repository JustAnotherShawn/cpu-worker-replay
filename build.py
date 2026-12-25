"""Assemble index.html from the local viewer and two recordings. No dependencies."""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def capture(name):
    payload = json.loads(read(f"examples/{name}.json"))
    # A literal '<' could prematurely close an embedded JSON script element.
    return json.dumps(payload, allow_nan=False, separators=(",", ":")).replace("<", r"\u003c")


def render():
    page = read("viewer/template.html")
    for token, content in (
        ("<!-- EMBED_LICENSE -->", "<!--\n" + read("LICENSE") + "-->"),
        ("/* EMBED_CSS */", read("viewer/style.css")),
        ("/* EMBED_JS */", read("viewer/validate.js") + "\n" + read("viewer/replay.js")),
        ('"CAPTURE_A"', capture("a")),
        ('"CAPTURE_B"', capture("b")),
    ):
        if page.count(token) != 1:
            raise ValueError(f"Expected one {token} placeholder")
        page = page.replace(token, content)
    return page.encode("utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Fail if index.html needs rebuilding")
    args = parser.parse_args()
    output = ROOT / "index.html"
    expected = render()
    if args.check:
        if not output.is_file() or output.read_bytes() != expected:
            parser.error("Run python3 build.py to refresh index.html")
        print("index.html is current")
    else:
        output.write_bytes(expected)
        print("Built index.html")
