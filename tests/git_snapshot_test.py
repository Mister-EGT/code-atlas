from pathlib import Path
import tempfile
import subprocess
import json
from zipfile import ZipFile

tool = Path(__file__).resolve().parents[1] / "scripts" / "git_snapshot.py"
with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    repo = root / "sample"
    repo.mkdir()

    def git(*args):
        return (
            subprocess.check_output(
                [
                    "git",
                    "-C",
                    str(repo),
                    "-c",
                    "user.name=Code Atlas Tests",
                    "-c",
                    "user.email=tests@example.invalid",
                    *args,
                ]
            )
            .decode()
            .strip()
        )

    git("init", "-b", "main")
    (repo / "src").mkdir()
    (repo / "src" / "demo.ts").write_text("export const v=1")
    (repo / ".env").write_text("example")
    git("add", ".")
    git("commit", "-m", "first")
    first = git("rev-parse", "HEAD")
    git("tag", "v1")
    (repo / "src" / "demo.ts").write_text("export const v=2")
    git("commit", "-am", "second")
    (repo / "src" / "demo.ts").write_text("export const v=3")
    subprocess.run(
        ["python3", str(tool), str(repo), "v1", "main", first, "--out", temp],
        check=True,
    )
    zips = list(root.glob("*.zip"))
    assert len(zips) == 3
    for result in zips:
        with ZipFile(result) as f:
            assert ".env" not in f.namelist()
            m = json.loads(f.read(".code-atlas-ref.json"))
            assert m["repo"] == "sample"
            assert f.read("src/demo.ts") == (
                b"export const v=2" if m["ref"] == "main" else b"export const v=1"
            )
    assert (repo / "src" / "demo.ts").read_text() == "export const v=3"
    print("PASS  local Git tag, branch and commit. Uncommitted changes unchanged.")
