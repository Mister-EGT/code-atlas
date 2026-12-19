#!/usr/bin/env python3
"""Read committed blobs directly. No checkout, filters, repository hooks or project commands."""

from __future__ import annotations

import argparse
import fnmatch
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
from zipfile import ZipFile, ZIP_DEFLATED


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), "--no-pager", *args])


def create(repo: Path, ref: str, dest: Path):
    sha = (
        git(repo, "rev-parse", "--verify", "--end-of-options", ref + "^{commit}")
        .decode()
        .strip()
    )
    if not re.fullmatch(r"[a-f0-9]{40,64}", sha):
        raise ValueError("Keine eindeutige Revision")
    clean = re.sub(r"[^\w.-]", "_", ref)[:50]
    output = dest / (repo.name + "-" + clean + "-" + sha[:10] + ".zip")
    entries = []
    for row in git(repo, "ls-tree", "-r", "-z", "-l", "--full-tree", sha).split(b"\0"):
        if not row:
            continue
        meta, rawpath = row.split(b"\t", 1)
        mode, kind, oid, size = meta.split()
        if kind != b"blob" or mode not in [b"100644", b"100755"]:
            continue
        name = rawpath.decode("utf-8", errors="replace")
        path = PurePosixPath(name)
        if (
            path.is_absolute()
            or ".." in path.parts
            or "\\" in name
            or name == ".code-atlas-ref.json"
        ):
            continue
        if any(
            p in path.parts
            for p in (
                ".git",
                "node_modules",
                ".next",
                "build",
                "dist",
                ".venv",
                "__pycache__",
            )
        ):
            continue
        if any(
            fnmatch.fnmatch(path.name.lower(), p)
            for p in (".env*", "*.key", "*.pem", "*.p12", "*.pfx", "*.der", "*.map")
        ):
            continue
        if int(size) > 16 * 1024 * 1024:
            print("Übersprungen (>16 MiB)", name)
            continue
        entries.append((oid, name))
    dest.mkdir(parents=True, exist_ok=True)
    total = 0
    with ZipFile(output, "x", compression=ZIP_DEFLATED) as out:
        out.writestr(
            ".code-atlas-ref.json",
            json.dumps({"repo": repo.name, "ref": ref, "sha": sha}),
        )
        with subprocess.Popen(
            ["git", "-C", str(repo), "cat-file", "--batch"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
        ) as p:
            try:
                for oid, name in entries:
                    p.stdin.write(oid + b"\n")
                    p.stdin.flush()
                    head = p.stdout.readline().split()
                    if head[:2] != [oid, b"blob"]:
                        raise ValueError("Blob fehlt: " + name)
                    data = p.stdout.read(int(head[2]))
                    if p.stdout.read(1) != b"\n":
                        raise ValueError("Lesefehler: " + name)
                    if b"\x00" in data:
                        continue
                    total += len(data)
                    out.writestr(name, data)
            finally:
                p.stdin.close()
                if p.wait() != 0:
                    raise RuntimeError("git cat-file fehlgeschlagen")
    print(output, total, "Bytes Text vor Importregeln")
    return output


if __name__ == "__main__":
    cli = argparse.ArgumentParser(
        description="Lokale Git-Revisionen für Code Atlas exportieren."
    )
    cli.add_argument("repo", type=Path)
    cli.add_argument(
        "revision", nargs="*", help="Commits, Branches oder Tags. Standard HEAD."
    )
    cli.add_argument(
        "--list",
        action="store_true",
        help="Lokale Referenzen und letzte 30 Commits anzeigen",
    )
    cli.add_argument("--out", type=Path, default=Path.cwd())
    args = cli.parse_args()
    repo = args.repo.resolve()
    if args.list:
        print(
            git(
                repo,
                "for-each-ref",
                "--format=%(refname:short) %(objectname:short)",
                "refs/heads",
                "refs/tags",
            ).decode()
        )
        print(
            git(repo, "log", "--no-color", "--oneline", "-30").decode(errors="replace")
        )
    else:
        for ref in args.revision or ["HEAD"]:
            create(repo, ref, args.out)
