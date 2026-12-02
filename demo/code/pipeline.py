"""Build a reading list from a folder tree.

Run: python pipeline.py ./docs
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass, field
from pathlib import Path

READABLE = {'.md', '.markdown', '.txt'}
SKIP = {'node_modules', '.git', 'dist', 'build'}


@dataclass
class Node:
    name: str
    path: Path
    children: list["Node"] = field(default_factory=list)

    @property
    def is_file(self) -> bool:
        return not self.children and self.path.is_file()


def scan(folder: Path, depth: int = 0) -> Node:
    node = Node(folder.name, folder)
    if depth > 6:
        return node
    for entry in sorted(folder.iterdir(), key=lambda p: (p.is_file(), p.name.lower())):
        if entry.name in SKIP:
            continue
        if entry.is_dir():
            node.children.append(scan(entry, depth + 1))
        elif entry.suffix.lower() in READABLE:
            node.children.append(Node(entry.name, entry))
    return node


def walk(node: Node, prefix: str = "") -> None:
    marker = "▸" if node.children else "·"
    print(f"{prefix}{marker} {node.name}")
    for child in node.children:
        walk(child, prefix + "  ")


def main() -> None:
    parser = argparse.ArgumentParser(description="List readable files")
    parser.add_argument("folder", nargs="?", default=".", type=Path)
    args = parser.parse_args()
    tree = scan(args.folder.resolve())
    walk(tree)


if __name__ == "__main__":
    main()
