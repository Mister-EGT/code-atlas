"""Static loopback host for Code Atlas. Python 3.9+ standard library."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import argparse
from pathlib import Path
import webbrowser

root = Path(__file__).resolve().parent
if (root / "dist" / "index.html").is_file():
    root = root / "dist"
if not (root / "index.html").is_file() or not (root / "sw.js").is_file():
    raise SystemExit("Produktionsbuild fehlt. Bitte zuerst npm run build ausführen.")


class Files(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".wasm": "application/wasm",
        ".js": "text/javascript",
        ".css": "text/css",
        ".webmanifest": "application/manifest+json",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()

    def log_message(self, fmt, *args):
        if not args or str(args[1:2]) not in ["('200',)", "('304',)"]:
            super().log_message(fmt, *args)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=4180)
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    with ThreadingHTTPServer(
        ("127.0.0.1", args.port), partial(Files, directory=str(root))
    ) as srv:
        url = "http://127.0.0.1:%d/" % srv.server_port
        print("Code Atlas  " + url + "  |  Strg+C beendet den Server.", flush=True)
        if args.open:
            webbrowser.open(url)
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            pass
