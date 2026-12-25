#!/usr/bin/env python3
"""The licences of everything that is linked into the app, as one text: for whoever hands out a built one.

    python3 tools/notices.py [target ...] > THIRD-PARTY-NOTICES.txt

Without a target it goes by both kinds of Mac. It asks cargo which crates are linked and takes the licence files each of
them came with. The same text of several crates is there once. A crate that came without the text is named with its
authors, and the text of its licence stands below or with another crate. Only the Python that comes with macOS is needed."""
import collections, json, pathlib, subprocess, sys

APP = pathlib.Path(__file__).resolve().parent.parent / "app"
OURS = {"purrlord", "purrlord-watch"}
NAMES = ("LICENSE", "LICENCE", "COPYING", "NOTICE", "UNLICENSE", "COPYRIGHT")


def linked(target):
    """The crates that end up in the app for one target: what it needs, and what that needs, but not what only builds it."""
    said = subprocess.run(["cargo", "metadata", "--format-version", "1", "--locked", "--filter-platform", target], cwd=APP, capture_output=True, text=True)
    if said.returncode:
        sys.exit(said.stderr)
    all_ = json.loads(said.stdout)
    crates = {crate["id"]: crate for crate in all_["packages"]}
    needs = {node["id"]: [dep["pkg"] for dep in node["deps"] if any(kind["kind"] is None for kind in dep["dep_kinds"])] for node in all_["resolve"]["nodes"]}
    found, left = {}, [id for id, crate in crates.items() if crate["name"] in OURS]
    while left:
        id = left.pop()
        if id not in found and not any(kind == "proc-macro" for target in crates[id]["targets"] for kind in target["kind"]):
            found[id] = crates[id]
            left += needs[id]
    return found


def mit():
    """The words of the MIT licence, which are the same for everybody: our own without the line that says whose it is."""
    said = (APP.parent / "LICENSE").read_text(encoding="utf-8")
    return said[said.index("Permission is hereby granted"):].strip()


def main():
    crates = {}
    for target in sys.argv[1:] or ["aarch64-apple-darwin", "x86_64-apple-darwin"]:
        crates.update(linked(target))
    texts, bare, shown = collections.defaultdict(list), [], set()
    for crate in sorted(crates.values(), key=lambda crate: (crate["name"], crate["version"])):
        if crate["name"] in OURS:
            continue
        name = f"{crate['name']} {crate['version']} ({crate['license'] or 'see its text'})"
        files = [file for file in sorted(pathlib.Path(crate["manifest_path"]).parent.iterdir()) if file.is_file() and file.name.upper().startswith(NAMES)]
        for file in files:
            texts[file.read_text(encoding="utf-8", errors="replace").strip()].append(name)
            shown.add(crate["license"])
        if not files:
            bare.append((crate["license"] or "", f"{name}, {', '.join(crate['authors']) or 'no author named'}, {crate['repository'] or 'no address given'}"))
    lost = sorted({licence for licence, _ in bare if "MIT" not in licence and licence not in shown})
    if lost:
        sys.exit(f"no text for: {', '.join(lost)}")
    print("Purrlord is linked with the crates below. Each is under the licence that stands with it. The source of every one of")
    print("them, unchanged, is at https://crates.io/crates/NAME/VERSION, with its name and version put in.\n")
    for text, names in sorted(texts.items(), key=lambda pair: pair[1][0].lower()):
        print("=" * 80, *dict.fromkeys(names), "=" * 80, text, "", sep="\n")
    if bare:
        print("=" * 80, "These came without the text of their licence, and name it only. Where MIT is among the choices, that is the one", sep="\n")
        print("taken, and its text is below. The text of any other stands above, with another crate under the same licence.\n")
        print(*(line for _, line in bare), "=" * 80, mit(), sep="\n")


main()
