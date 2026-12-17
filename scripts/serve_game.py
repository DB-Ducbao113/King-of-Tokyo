#!/usr/bin/env python3
"""Loopback-only, read-only static game server.

This protects private workspace files when testing locally. It is not an
authentication or anti-cheat service: game rules still execute in the browser.
"""

from __future__ import annotations

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parent.parent
PUBLIC_EXTENSIONS = frozenset({
    ".html", ".css", ".js", ".mjs", ".json", ".svg", ".ico",
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif",
    ".woff", ".woff2", ".ttf", ".wasm", ".bin", ".glb", ".gltf",
    ".obj", ".mtl", ".hdr", ".ktx2", ".basis", ".pdf",
    ".mp3", ".ogg", ".wav", ".mp4", ".webm",
})
PRIVATE_PARTS = frozenset({
    "test", "tests", "scripts", "evidence", "security", "node_modules",
    "__pycache__", "venv", ".venv", ".git", ".github", ".idea",
    "release", "release-staging", "archive", "docs", "server", "desktop", "private",
    "package.json", "package-lock.json", "npm-shrinkwrap.json",
})


def public_path(raw_path: str, directory: Path = ROOT) -> Path | None:
    """Resolve a URL to an allowed public file without directory traversal."""
    url_path = urlsplit(raw_path).path
    if len(url_path) > 2048 or "\\" in url_path or "\x00" in url_path:
        return None
    decoded = unquote(url_path)
    if "\\" in decoded or "\x00" in decoded:
        return None
    parts = decoded.split("/")
    if any(part in (".", "..") or part.startswith(".") or part in PRIVATE_PARTS
           for part in parts if part):
        return None
    if not decoded.endswith("/") and Path(decoded).suffix.lower() not in PUBLIC_EXTENSIONS:
        return None
    root = directory.resolve()
    candidate = root.joinpath(decoded.lstrip("/"))
    try:
        resolved = candidate.resolve()
        resolved.relative_to(root)
    except (ValueError, OSError):
        return None
    if resolved.is_dir():
        return resolved / "index.html" if (resolved / "index.html").is_file() else None
    return resolved if resolved.is_file() else None


class SecureGameHandler(SimpleHTTPRequestHandler):
    server_version = "KaijuLocal/1.0"
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".mjs": "text/javascript",
        ".js": "text/javascript",
        ".wasm": "application/wasm",
        ".glb": "model/gltf-binary",
        ".gltf": "model/gltf+json",
        ".webp": "image/webp",
    }

    def send_head(self):
        self._approved_file = public_path(self.path, Path(self.directory))
        if self._approved_file is None:
            self.send_error(403, "File not public")
            return None
        return super().send_head()

    def translate_path(self, path):
        # send_head has already checked the canonical file and its extension.
        return str(self._approved_file)

    def list_directory(self, path):
        self.send_error(403, "Directory listing disabled")
        return None

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        # Landing and Cinematic bootstrap scripts are external files. Other
        # legacy prototype routes still use inline scripts and need a separate
        # migration before a strict site-wide CSP is possible.
        document_path = urlsplit(self.path).path.rstrip("/")
        strict_scripts = document_path in ("", "/index.html", "/research/s7/cinematic/index.html")
        script_policy = "script-src 'self'; " if strict_scripts else "script-src 'self' 'unsafe-inline'; "
        self.send_header("Content-Security-Policy", (
            "default-src 'self'; base-uri 'self'; object-src 'none'; "
            "frame-ancestors 'none'; form-action 'self'; connect-src 'self'; "
            +script_policy+
            "style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data: blob:; font-src 'self' data:; "
            "media-src 'self' blob:; worker-src 'self' blob:"
        ))
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        super().end_headers()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=4173)
    args = parser.parse_args()
    handler = partial(SecureGameHandler, directory=str(ROOT))
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        print(f"Game: http://127.0.0.1:{server.server_port}/", flush=True)
        print("Serving local public game files only; no LAN access.", flush=True)
        try:
            server.serve_forever(poll_interval=0.2)
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
