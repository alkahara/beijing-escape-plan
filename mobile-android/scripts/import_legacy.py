"""Import allowlisted runtime assets from the user-provided project archive."""
from pathlib import Path
import hashlib
import json
import sys
import zipfile

project = Path(__file__).resolve().parents[1]
destination = project / "app/src/main/assets/legacy"
allowed_roots = {"dev", "v2", "data", "backend", "mcp", "知识库产出", "逐野理念原稿"}
allowed_exts = {".html", ".js", ".css", ".svg", ".png", ".jpg", ".webp", ".woff2", ".json", ".md", ".py", ".txt", ".xlsx"}
manifest = []
with zipfile.ZipFile(sys.argv[1]) as archive:
    for entry in archive.infolist():
        parts = Path(entry.filename).parts[1:]
        if not parts or ".." in parts or Path(*parts).is_absolute():
            continue
        relative = Path(*parts)
        if parts[0] not in allowed_roots or relative.suffix not in allowed_exts:
            continue
        if entry.file_size > 20_000_000 or ".env" in parts or "runtime" in parts:
            continue
        if parts[0] == "mcp" and relative.name not in {"core.py", "README.md"}:
            continue
        content = archive.read(entry)
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)
        manifest.append({"path": relative.as_posix(), "bytes": len(content), "sha256": hashlib.sha256(content).hexdigest()})
    for name in ["tests/check_bird_backend.py", "tests/check_bird_agent.py"]:
        target = project / "tests/legacy" / Path(name).name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(archive.read("逐野-代码快照/" + name))
(project / "contracts/legacy-manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"Imported {len(manifest)} files, {sum(x['bytes'] for x in manifest):,} bytes")
