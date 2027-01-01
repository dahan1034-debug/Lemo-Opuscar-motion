#!/usr/bin/env python3
"""Generate one image for the styles that draw with an image generator.

The library has no image model of its own. This script drives the image generator the user provides. It picks the
first one that is set up (or the one named by LEMO_IMAGE_PROVIDER):

  pollinations  POLLINATIONS_API_KEY set: Pollinations API (gen.pollinations.ai), free models, supports --ref/--edit
  gemini        GEMINI_API_KEY (or GOOGLE_API_KEY) set: Google Gemini image model, supports --ref/--edit
  openai        OPENAI_API_KEY set: OpenAI images API (or any OpenAI-compatible base URL), supports --ref/--edit
  codex         the Codex CLI installed and signed in, with its built-in image_gen (the original path)
  classic       no key, no sign-in: keyless Pollinations Classic (image.pollinations.ai). Limits: 1 image per 45 s
                per IP, 768x768 max area, no --ref/--edit, wordmark burned in.

  gen_image.py --check
      Is an image generator set up? Exit 0 if so, 4 if not. A film that needs images starts only after this passes
      or the user has said which other tool they will use. The first real image confirms the account can generate.
  gen_image.py "<prompt>" [--aspect 16:9] [--ref <image> ...] [--edit] [--out <dir>] [--name <base>]
               [--reasoning low] [--retries 1] [--timeout 480]
      Saves <out>/<name>_<date-time>.png and prints its path.

What it does:
- API backends send the prompt to the provider over HTTPS and save the returned image bytes (converted to PNG with
  Pillow when the provider returns JPEG/WebP); --ref images are attached as references, --edit edits the first one.
- The codex backend sends the prompt to `codex exec` on stdin (read-only sandbox), with every --ref image attached
  (-i), and an instruction to call image_gen once and do nothing else; it takes the image from Codex's own records
  under $CODEX_HOME/generated_images/ or $CODEX_HOME/sessions/; Codex is stopped once the image is there;
- refuses a result that is a byte-for-byte copy of a reference, or smaller than 8 KB;
- with --aspect, puts the width:height at the top of the prompt and checks the result (5 % tolerance); a wrong ratio
  is retried, and if it is still wrong the image is kept as <name>_<date-time>_wrongaspect.png.

References:
- --ref adds a reference image (repeatable): a character or product sheet the new drawing must match. Composition is
  described in the prompt, never taken from a reference.
- --edit changes an existing image: the first --ref is the image to edit, the others are references.

Exit codes: 0 ok · 2 no image · 3 wrong aspect after the retries · 4 setup problem (no generator, bad argument).
"""
import argparse
import base64
import glob
import hashlib
import io
import json
import math
import mimetypes
import os
import signal
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from shutil import which

ONCE = ("Call image_gen exactly once. When it succeeds, reply DONE. When it fails, print the tool's error verbatim "
        "and stop. Do not run shell commands, do not look for or save files, do not print the image, do not retry.\n")
PREAMBLE = ("Use your built-in image generation tool (image_gen) to create one image.\n" + ONCE +
            "Any image attached with -i is a reference: match what the prompt says it is for (a character, a product, a "
            "drawing style); never copy its composition.\n\n")
EDIT_PREAMBLE = ("Use your built-in image generation tool (image_gen) to create one image.\n" + ONCE +
                 "The first attached image is the image to edit: change it as described below and keep everything "
                 "not mentioned exactly as it is. Any further attached images are references for the change (a "
                 "character or product sheet); never copy their layout.\n\n")
REF_NOTE = ("Attached images are references: match what the prompt says they are for (a character, a product, a "
            "drawing style); never copy their composition.\n\n")
EDIT_NOTE = ("The first attached image is the image to edit: change it as described below and keep everything not "
             "mentioned exactly as it is. Any further attached images are references for the change (a character or "
             "product sheet); never copy their layout.\n\n")
ASPECT_LINE = ("Required aspect ratio: {aspect} (width:height). Pick the landscape, portrait or square size that "
               "matches it, and fill the whole frame: no black or white borders, no frame, no letterboxing.\n\n")

MIN_BYTES = 8 * 1024
POLL_SEC = 2
ASPECT_TOL = 0.05
MAX_ATTEMPTS_WAIT = 60
OTHER_TOOL = ("Or the user makes the images with another image tool they have (an image API or app, or their own "
              "drawings), from the same prompts and under the same file names (core/README.md, \"Image generation\"). "
              "Without any image generator, a film in a style marked ✦ cannot start.")
NO_CODEX = ("✗ codex not found: the Codex CLI is not installed here (or not on PATH).")
NOT_SIGNED_IN = "✗ {ver} is installed but not signed in. The user runs `codex login`."
NO_GENERATOR = ("✗ no image generator is set up. Set one of POLLINATIONS_API_KEY (free key: "
                "https://enter.pollinations.ai/keys), GEMINI_API_KEY, OPENAI_API_KEY, or install and sign in to the "
                "Codex CLI (`codex login`), then run `gen_image.py --check` again. Keyless fallback: Pollinations "
                "Classic (no key, 1 image per 45 s, 768x768 max, no reference images, wordmark). " + OTHER_TOOL)
NOTES = {
    "pollinations": ("Pollinations API (gen.pollinations.ai). Models: tongyi-mai/z-image-turbo for a new image, "
                     "black-forest-labs/flux.2-klein-4b with --ref/--edit (override with POLLINATIONS_IMAGE_MODEL). "
                     "The first real image confirms the key and its balance."),
    "gemini": ("Google Gemini image model (GEMINI_IMAGE_MODEL, default gemini-2.5-flash-image). "
               "The first real image confirms the key."),
    "openai": ("OpenAI images API (OPENAI_BASE_URL, OPENAI_IMAGE_MODEL, default gpt-image-1). "
               "The first real image confirms the key."),
    "classic": ("keyless Pollinations Classic (image.pollinations.ai): 1 image per 45 s per IP, 768x768 max area, "
                "sana model, wordmark burned in, no --ref/--edit. Set a key above for full quality."),
}


class ProviderError(Exception):
    """This backend could not make the image; the message says why."""


class Parser(argparse.ArgumentParser):
    """A bad argument is a setup problem: exit 4, as documented (argparse's own 2 means "no image" here)."""

    def error(self, message):
        self.print_usage(sys.stderr)
        print(f"{self.prog}: error: {message}", file=sys.stderr)
        sys.exit(4)


def codex_home():
    return os.environ.get("CODEX_HOME", os.path.expanduser("~/.codex"))


def env(*names):
    for n in names:
        v = os.environ.get(n, "").strip()
        if v:
            return v
    return ""


def provider_order():
    forced = os.environ.get("LEMO_IMAGE_PROVIDER", "").strip().lower()
    if forced:
        if forced not in BACKENDS:
            print(f"LEMO_IMAGE_PROVIDER must be one of: {', '.join(BACKENDS)}; got {forced}", file=sys.stderr)
            sys.exit(4)
        return [forced]
    return ["pollinations", "gemini", "openai", "codex", "classic"]


def configured(p):
    if p == "pollinations":
        return bool(env("POLLINATIONS_API_KEY", "POLLINATIONS_KEY"))
    if p == "gemini":
        return bool(env("GEMINI_API_KEY", "GOOGLE_API_KEY"))
    if p == "openai":
        return bool(env("OPENAI_API_KEY"))
    if p == "codex":
        return which("codex") is not None
    if p == "classic":
        return True
    return False


def classic_reachable():
    try:
        socket.getaddrinfo("image.pollinations.ai", 443)
        return True, ""
    except OSError as e:
        return False, f"image.pollinations.ai is not reachable ({e})"


def check():
    notes = []
    for p in provider_order():
        if p == "classic":
            ok, msg = classic_reachable()
            if ok:
                print(f"✓ {p}: {NOTES[p]}")
                return 0
            notes.append(f"✗ {p}: {msg}")
            continue
        if not configured(p):
            notes.append({"pollinations": "✗ pollinations: POLLINATIONS_API_KEY is not set",
                          "gemini": "✗ gemini: GEMINI_API_KEY is not set",
                          "openai": "✗ openai: OPENAI_API_KEY is not set",
                          "codex": NO_CODEX}[p])
            continue
        if p == "codex":
            ver = subprocess.run(["codex", "--version"], capture_output=True, text=True).stdout.strip()
            st = subprocess.run(["codex", "login", "status"], capture_output=True, text=True)
            if st.returncode != 0:
                notes.append(f"✗ codex: {NOT_SIGNED_IN.format(ver=ver or 'codex')}")
                continue
            print(f"✓ codex: {ver}, signed in. The first image confirms the account can generate images.")
            return 0
        print(f"✓ {p}: {NOTES[p]}")
        return 0
    print("\n".join(notes), file=sys.stderr)
    print(NO_GENERATOR, file=sys.stderr)
    return 4


def md5(path):
    h = hashlib.md5()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def parse_aspect(s):
    try:
        w, h = s.split(":")
        v = float(w) / float(h)
        if v > 0:
            return v
    except (ValueError, ZeroDivisionError):
        pass
    print(f"--aspect is width:height, e.g. 16:9, 2.35:1, 1:1; got {s}", file=sys.stderr)
    sys.exit(4)


def px_size(want, max_area=1048576):
    """A pixel size for an aspect ratio, about max_area pixels, as multiples of 16."""
    if not want:
        want = 1.0
    w = math.sqrt(max_area * want)
    h = w / want
    return max(16, int(round(w / 16)) * 16), max(16, int(round(h / 16)) * 16)


def image_size(path):
    """(width, height) from the file header (PNG, JPEG, WebP), no Pillow needed; None if unreadable."""
    import struct
    with open(path, "rb") as f:
        head = f.read(64)
        if head[:8] == b"\x89PNG\r\n\x1a\n":
            return struct.unpack(">II", head[16:24])
        if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
            kind = head[12:16]
            if kind == b"VP8 ":
                w, h = struct.unpack("<HH", head[26:30])
                return w & 0x3FFF, h & 0x3FFF
            if kind == b"VP8L":
                b = head[21:25]
                return 1 + (((b[1] & 0x3F) << 8) | b[0]), 1 + (((b[3] & 0xF) << 10) | (b[2] << 2) | ((b[1] & 0xC0) >> 6))
            if kind == b"VP8X":
                return 1 + int.from_bytes(head[24:27], "little"), 1 + int.from_bytes(head[27:30], "little")
        if head[:2] == b"\xff\xd8":
            f.seek(2)
            while True:
                m = f.read(4)
                if len(m) < 4 or m[0] != 0xFF:
                    return None
                seg = struct.unpack(">H", m[2:4])[0]
                if m[1] in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                    h, w = struct.unpack(">HH", f.read(5)[1:5])
                    return w, h
                f.seek(seg - 2, 1)
    return None


def aspect_of(path):
    size = image_size(path)
    return size[0] / size[1] if size and size[1] else None


def sniff(data):
    """The image bytes if data is a PNG, JPEG or WebP image; else a ProviderError with what came back instead."""
    if data[:8] == b"\x89PNG\r\n\x1a\n" or data[:2] == b"\xff\xd8" or (data[:4] == b"RIFF" and data[8:12] == b"WEBP"):
        return data
    raise ProviderError("the provider did not return an image: " + data[:300].decode("utf-8", "replace").strip())


def to_png(data):
    """PNG bytes: the provider's PNG kept, anything else (JPEG, WebP) converted with Pillow."""
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return data
    try:
        from PIL import Image
    except ImportError:
        raise ProviderError("the provider returned a non-PNG image and Pillow is not installed here; run this "
                            "script with the library's .venv/bin/python")
    im = Image.open(io.BytesIO(data))
    out = io.BytesIO()
    im.save(out, "PNG")
    return out.getvalue()


def http_get(url, headers, timeout):
    req = urllib.request.Request(url, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read(), r.headers
    except urllib.error.HTTPError as e:
        raise ProviderError(f"HTTP {e.code}: {e.read()[:300].decode('utf-8', 'replace')}")
    except (urllib.error.URLError, OSError) as e:
        raise ProviderError(f"network error: {getattr(e, 'reason', e)}")


def http_post(url, headers, body, ctype, timeout):
    req = urllib.request.Request(url, data=body, headers={"Content-Type": ctype, **(headers or {})}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        raise ProviderError(f"HTTP {e.code}: {e.read()[:300].decode('utf-8', 'replace')}")
    except (urllib.error.URLError, OSError) as e:
        raise ProviderError(f"network error: {getattr(e, 'reason', e)}")


def http_post_json(url, headers, payload, timeout):
    return http_post(url, headers, json.dumps(payload).encode(), "application/json", timeout)


def http_post_multipart(url, headers, fields, files, timeout):
    """files: [(field name, path)]; fields: {name: value}"""
    boundary = "----lemo" + uuid.uuid4().hex
    body = b""
    for k, v in fields.items():
        body += (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n").encode()
    for k, path in files:
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        with open(path, "rb") as f:
            content = f.read()
        body += (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"; "
                 f"filename=\"{os.path.basename(path)}\"\r\nContent-Type: {ctype}\r\n\r\n").encode()
        body += content + b"\r\n"
    body += f"--{boundary}--\r\n".encode()
    return http_post(url, headers, body, f"multipart/form-data; boundary={boundary}", timeout)


def image_from_json(data):
    """The image inside an OpenAI-style response ({data: [{b64_json} | {url}]})."""
    try:
        j = json.loads(data)
    except ValueError:
        return sniff(data)
    if isinstance(j.get("error"), dict):
        raise ProviderError(j["error"].get("message", str(j["error"])))
    items = j.get("data") or []
    if not items:
        raise ProviderError("the provider returned no image: " + json.dumps(j)[:300])
    it = items[0]
    if it.get("b64_json"):
        return sniff(base64.b64decode(it["b64_json"]))
    if it.get("url"):
        got, _ = http_get(it["url"], {}, 300)
        return sniff(got)
    raise ProviderError("the provider returned no image data: " + json.dumps(j)[:300])


def file_list(refs):
    """Refs as multipart files: 'image' for one, 'image[]' for several (OpenAI edits)."""
    return [("image" if len(refs) == 1 else "image[]", r) for r in refs]


def gen_pollinations(text, want, refs, edit, timeout):
    key = env("POLLINATIONS_API_KEY", "POLLINATIONS_KEY")
    if not key:
        raise ProviderError("POLLINATIONS_API_KEY is not set")
    model = env("POLLINATIONS_IMAGE_MODEL") or ("black-forest-labs/flux.2-klein-4b" if refs else "tongyi-mai/z-image-turbo")
    if refs:
        fields = {"model": model, "prompt": text}
        if want:
            w, h = px_size(want)
            fields["size"] = f"{w}x{h}"
        data = http_post_multipart("https://gen.pollinations.ai/v1/images/edits",
                                   {"Authorization": "Bearer " + key}, fields, file_list(refs), timeout)
        return image_from_json(data)
    q = {"model": model, "seed": str(int(time.time() * 1000) % 100000000), "nologo": "true"}
    if want:
        w, h = px_size(want)
        q["width"], q["height"] = str(w), str(h)
    url = "https://gen.pollinations.ai/image/" + urllib.parse.quote(text, safe="") + "?" + urllib.parse.urlencode(q)
    data, _ = http_get(url, {"Authorization": "Bearer " + key}, timeout)
    return sniff(data)


def gen_gemini(text, want, refs, edit, timeout):
    key = env("GEMINI_API_KEY", "GOOGLE_API_KEY")
    if not key:
        raise ProviderError("GEMINI_API_KEY is not set")
    model = env("GEMINI_IMAGE_MODEL") or "gemini-2.5-flash-image"
    parts = [{"text": text}]
    for r in refs:
        mime = mimetypes.guess_type(r)[0] or "image/png"
        with open(r, "rb") as f:
            parts.append({"inline_data": {"mime_type": mime, "data": base64.b64encode(f.read()).decode()}})
    body = {"contents": [{"role": "user", "parts": parts}],
            "generationConfig": {"responseModalities": ["IMAGE"]}}
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{urllib.parse.quote(model, safe='')}:generateContent"
    data = http_post_json(url, {"x-goog-api-key": key}, body, timeout)
    try:
        j = json.loads(data)
    except ValueError:
        return sniff(data)
    for cand in j.get("candidates", []):
        for p in cand.get("content", {}).get("parts", []):
            inline = p.get("inlineData") or p.get("inline_data")
            if inline and inline.get("data"):
                return sniff(base64.b64decode(inline["data"]))
    raise ProviderError("Gemini returned no image: " + json.dumps(j)[:300])


def gen_openai(text, want, refs, edit, timeout):
    key = env("OPENAI_API_KEY")
    if not key:
        raise ProviderError("OPENAI_API_KEY is not set")
    base = (env("OPENAI_BASE_URL") or "https://api.openai.com/v1").rstrip("/")
    model = env("OPENAI_IMAGE_MODEL") or "gpt-image-1"
    size = None
    if want:
        w, h = px_size(want)
        size = f"{w}x{h}"
    if refs:
        fields = {"model": model, "prompt": text}
        if size:
            fields["size"] = size
        data = http_post_multipart(base + "/images/edits", {"Authorization": "Bearer " + key}, fields,
                                   file_list(refs), timeout)
    else:
        body = {"model": model, "prompt": text, "n": 1}
        if size:
            body["size"] = size
        data = http_post_json(base + "/images/generations", {"Authorization": "Bearer " + key}, body, timeout)
    return image_from_json(data)


def gen_classic(text, want, refs, edit, timeout):
    if refs:
        raise ProviderError("the keyless Pollinations Classic provider cannot use reference images (--ref/--edit)")
    w, h = px_size(want, max_area=768 * 768)
    q = {"width": str(w), "height": str(h), "seed": str(int(time.time() * 1000) % 100000000)}
    url = "https://image.pollinations.ai/prompt/" + urllib.parse.quote(text, safe="") + "?" + urllib.parse.urlencode(q)
    for i in range(2):
        try:
            data, _ = http_get(url, {}, timeout)
            return sniff(data)
        except ProviderError as e:
            if i == 0 and ("HTTP 402" in str(e) or "HTTP 429" in str(e)):
                time.sleep(5 + random_wait())
                continue
            if "FREE_LIMIT" in str(e) or "HTTP 402" in str(e):
                raise ProviderError(str(e) + " (the keyless route allows one image per 45 s per IP)")
            raise
    raise ProviderError("no image from the keyless Pollinations Classic route")


def random_wait():
    return int(time.time()) % 8


BACKENDS = {
    "pollinations": gen_pollinations,
    "gemini": gen_gemini,
    "openai": gen_openai,
    "classic": gen_classic,
}


def find_result(start_ts, token):
    """The image this run produced (its session log carries the token), or None."""
    root = os.path.join(codex_home(), "sessions")
    found = None
    for f in sorted(glob.glob(os.path.join(root, "*", "*", "*", "rollout-*.jsonl")), key=os.path.getmtime):
        if os.path.getmtime(f) < start_ts - 5:
            continue
        try:
            with open(f, errors="ignore") as fh:
                text = fh.read()
        except OSError:
            continue
        if token not in text:
            continue
        for line in text.splitlines():
            if "image_gen" not in line and "image_generation_call" not in line:
                continue
            try:
                ev = json.loads(line).get("payload", {})
            except json.JSONDecodeError:
                continue
            item = ev.get("item", {})
            if item.get("status") == "completed":          # written to generated_images/<thread>/<item>.png
                png = os.path.join(codex_home(), "generated_images", ev.get("thread_id", ""), item.get("id", "") + ".png")
                if os.path.isfile(png):
                    with open(png, "rb") as src:
                        found = src.read()
            if ev.get("type") == "image_generation_call" and ev.get("status") == "completed" and ev.get("result"):
                try:
                    found = base64.b64decode(ev["result"])  # embedded in the session log
                except (ValueError, TypeError):
                    pass
    return found


def run_once(cmd, prompt, token, logpath, timeout):
    """One codex run; returns (image bytes or None, the end of Codex's output)."""
    start = time.time()
    with open(logpath, "w") as log:
        p = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=log, stderr=log, text=True, start_new_session=True)
        try:
            p.stdin.write(prompt)
            p.stdin.close()
        except BrokenPipeError:
            pass
        data = None
        while time.time() - start < timeout:
            data = find_result(start, token)
            if data or p.poll() is not None:
                break
            time.sleep(POLL_SEC)
        if p.poll() is None:
            try:
                os.killpg(os.getpgid(p.pid), signal.SIGKILL)
            except (ProcessLookupError, PermissionError):
                p.kill()
    data = data or find_result(start, token)
    try:
        with open(logpath) as f:
            tail = f.read().strip()[-800:]
        os.remove(logpath)
    except OSError:
        tail = ""
    return data, tail


def main():
    ap = Parser(description="Generate one image with the image generator the user provides (see the docstring).")
    ap.add_argument("prompt", nargs="?")
    ap.add_argument("--check", action="store_true", help="is an image generator set up?")
    ap.add_argument("--aspect", help="width:height, e.g. 16:9, 2.35:1, 1:1; stated in the prompt and checked")
    ap.add_argument("--ref", action="append", default=[], help="reference image (repeatable)")
    ap.add_argument("--edit", action="store_true", help="edit the first --ref; the others are references")
    ap.add_argument("--out", default=".")
    ap.add_argument("--name", default="image", help="file name base, e.g. char_ref")
    ap.add_argument("--reasoning", default="low", help="Codex reasoning effort (low is enough; medium for complex layouts)")
    ap.add_argument("--retries", type=int, default=1)
    ap.add_argument("--timeout", type=int, default=480, help="seconds per attempt")
    a = ap.parse_args()

    if a.check:
        return check()
    if not a.prompt:
        ap.error("a prompt is needed (or --check)")
    want = parse_aspect(a.aspect) if a.aspect else None
    refs = [os.path.abspath(r) for r in a.ref]
    for r in refs:
        if not os.path.isfile(r):
            print(f"reference not found: {r}", file=sys.stderr)
            return 4
    if a.edit and not refs:
        print("--edit needs the image to edit as the first --ref", file=sys.stderr)
        return 4

    pname = next((p for p in provider_order() if configured(p)), None)
    if pname is None:
        print(NO_GENERATOR, file=sys.stderr)
        return 4
    if pname == "classic" and refs:
        print("the keyless Pollinations Classic provider cannot use reference images (--ref/--edit). Set "
              "POLLINATIONS_API_KEY, GEMINI_API_KEY or OPENAI_API_KEY, or use the Codex CLI. "
              "See core/README.md, \"Image generation\".", file=sys.stderr)
        return 4
    if pname == "codex":
        st = subprocess.run(["codex", "login", "status"], capture_output=True, text=True)
        if st.returncode != 0:
            ver = subprocess.run(["codex", "--version"], capture_output=True, text=True).stdout.strip()
            print(NOT_SIGNED_IN.format(ver=ver or "codex") + " " + OTHER_TOOL, file=sys.stderr)
            return 4

    os.makedirs(a.out, exist_ok=True)
    target = os.path.abspath(os.path.join(a.out, f"{a.name}_{time.strftime('%Y%m%d-%H%M%S')}.png"))
    aspect_line = ASPECT_LINE.format(aspect=a.aspect) if a.aspect else ""
    if pname == "codex":
        head = (EDIT_PREAMBLE if a.edit else PREAMBLE) + aspect_line
        cmd = ["codex", "exec", "--skip-git-repo-check", "--sandbox", "read-only", "-c", f"model_reasoning_effort={a.reasoning}"]
        for r in refs:
            cmd += ["-i", r]   # the prompt goes on stdin: -i takes several values and would swallow a prompt after it
    else:
        head = (EDIT_NOTE if a.edit else REF_NOTE) + aspect_line
        backend = BACKENDS[pname]
    ref_sums = {md5(r) for r in refs}

    last, wrong = "", None
    for attempt in range(a.retries + 1):
        tail = ""
        try:
            if pname == "codex":
                token = f"RUN-{os.getpid()}-{int(time.time() * 1000)}"
                prompt = head + a.prompt + f"\n\n(job {token}; ignore this line)"
                raw, tail = run_once(cmd, prompt, token, target + ".log", a.timeout)
            else:
                raw = backend(head + a.prompt, want, refs, a.edit, a.timeout)
            data = to_png(raw) if raw else None
            if raw and not data:
                tail += "\nempty image"
        except ProviderError as e:
            data, tail = None, f"{pname}: {e}"
        except Exception as e:  # a provider bug must still end as "no image", not a traceback
            data, tail = None, f"{pname}: {type(e).__name__}: {e}"
        if data and len(data) >= MIN_BYTES:
            with open(target, "wb") as f:
                f.write(data)
            if md5(target) in ref_sums:
                tail += "\nthe result is a copy of a reference; retrying"
                os.remove(target)
            elif want is not None and (got := aspect_of(target)) is not None and abs(got / want - 1) > ASPECT_TOL:
                wrong = target.replace(".png", "_wrongaspect.png")
                os.replace(target, wrong)
                tail += f"\naspect {got:.3f} is not {a.aspect} ({want:.3f} ± 5 %); kept as {wrong}"
            else:
                print(target)
                return 0
        elif data:
            tail += f"\nthe result is too small ({len(data)} bytes) to be an image"
        last = tail.strip()[-800:]
        if attempt < a.retries:
            time.sleep(4 * (attempt + 1))

    if wrong and os.path.isfile(wrong):
        print(f"still the wrong aspect after the retries; the image is kept at {wrong} (crop it, or change the prompt).\n"
              f"End of the provider's output:\n{last}", file=sys.stderr)
        return 3
    print(f"no image from {pname}:\n{last}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
