# /// script
# requires-python = ">=3.10"
# dependencies = []
# ///
"""Serve a built viewer on localhost until interrupted."""
import argparse
import functools
import http.server
import os
from pathlib import Path
import socketserver
import urllib.parse
import webbrowser

parser = argparse.ArgumentParser(description="Run a built DICOM viewer locally")
parser.add_argument("directory", nargs="?", default=".")
parser.add_argument("--port", type=int, default=int(os.environ.get("DICOM_VIEWER_PORT", "8765")))
parser.add_argument("--no-browser", action="store_true", help="Start the server without opening a browser")
args = parser.parse_args()
root = Path(args.directory).resolve(strict=True)
if not root.is_dir() or not (root / "index.html").is_file() or (root / "package.json").exists():
    parser.error("Select a built application or private package directory containing index.html")
if not 1 <= args.port <= 65535:
    parser.error("Port must be between 1 and 65535")

class Handler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        parsed = urllib.parse.urlsplit(path)
        parts = Path(urllib.parse.unquote(parsed.path).lstrip("/")).parts
        allowed = not parts or parts[0] in ("index.html", "favicon.ico", "assets", "dataset")
        if not allowed or any(part in ("..", ".") for part in parts):
            return str(root / "__invalid_path__")
        target = root.joinpath(*parts).resolve()
        if not target.is_relative_to(root):
            return str(root / "__invalid_path__")
        return str(target)

    def send_head(self):
        if self.headers.get("Host") != f"127.0.0.1:{args.port}":
            self.send_error(403, "Access denied")
            return None
        target = Path(self.translate_path(self.path))
        if target.is_dir():
            for name in ("index.html", "index.htm"):
                index = target / name
                if index.exists() and not index.resolve().is_relative_to(root):
                    self.send_error(403, "Access denied")
                    return None
        return super().send_head()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def list_directory(self, path):
        self.send_error(403, "Directory listing disabled")
        return None

    def log_message(self, format, *args):
        pass

class Server(socketserver.TCPServer):
    allow_reuse_address = True

try:
    server = Server(("127.0.0.1", args.port), functools.partial(Handler, directory=str(root)))
except OSError as error:
    parser.exit(1, f"Cannot start localhost server on port {args.port}: {error}. Set DICOM_VIEWER_PORT to another port.\n")
with server:
    suffix = "?dataset=1" if (root / "dataset" / "manifest.json").is_file() else ""
    url = f"http://127.0.0.1:{args.port}/{suffix}"
    print(f"Viewer: {url}\nStop with Ctrl+C.", flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
