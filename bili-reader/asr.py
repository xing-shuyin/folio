#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
asr.py —— 把一条 B站视频（或本地音视频文件）通过 yt-dlp + faster-whisper 转成带时间戳的文字。
"""
import argparse
import glob
import os
import re
import sys
import tempfile

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

_HOME = os.path.dirname(os.path.abspath(__file__))
_TMP = os.path.join(_HOME, ".tmp-asr")
os.makedirs(_TMP, exist_ok=True)
tempfile.tempdir = _TMP

os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")
os.environ.setdefault("HF_HOME", os.path.join(_HOME, ".hf-cache"))
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")


def fmt_time(sec: float) -> str:
    total = max(0, int(sec))
    h = total // 3600
    m = (total % 3600) // 60
    s = total % 60
    if h > 0:
        return f"{h:02d}:{m:02d}:{s:02d}"
    return f"{m:02d}:{s:02d}"


def to_url(target: str, page: int = 1) -> str:
    t = target.strip()
    if t.upper().startswith("BV") and len(t) <= 20:
        return f"https://www.bilibili.com/video/{t}/?p={page}"
    return t


def fetch_audio(url: str, tmp: str, tag: str) -> str:
    from yt_dlp import YoutubeDL

    opts = {
        "format": "bestaudio/best",
        "outtmpl": os.path.join(tmp, tag + ".%(ext)s"),
        "paths": {"home": tmp, "temp": tmp},
        "cachedir": False,
        "nopart": True,
        "noprogress": True,
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "http_headers": {
            "Referer": "https://www.bilibili.com",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
        },
    }
    with YoutubeDL(opts) as ydl:
        info = ydl.extract_info(url, download=True)
        return ydl.prepare_filename(info)


def main() -> int:
    ap = argparse.ArgumentParser(description="将 B站视频转成带时间戳的文字")
    ap.add_argument("target", help="BV 号 / B站链接 / 本地音视频文件")
    ap.add_argument("--page", type=int, default=1, help="分P序号（默认 1）")
    ap.add_argument("-o", "--out", help="输出文件路径")
    ap.add_argument("--model", default=os.environ.get("BILI_ASR_MODEL", "small"), help="Whisper 模型：tiny / base / small / medium")
    ap.add_argument("--lang", default="zh", help="语言（默认 zh，自动检测传 auto）")
    args = ap.parse_args()

    src = args.target
    tag = os.path.basename(src).rsplit(".", 1)[0] or "clip"
    tag = re.sub(r"[^0-9A-Za-z_-]", "_", tag)[:40] or "clip"
    lines = []

    try:
        if src.lower().startswith("http") or src.upper().startswith("BV"):
            print(f"[asr] 正在下载音频 ({src} P{args.page})...", file=sys.stderr)
            src = fetch_audio(to_url(src, args.page), _TMP, tag)
        if not os.path.exists(src):
            print(f"[asr] 找不到音频文件: {src}", file=sys.stderr)
            return 2

        from faster_whisper import WhisperModel

        print(f"[asr] 加载 Whisper 模型 ({args.model})...", file=sys.stderr)
        model = WhisperModel(args.model, device="cpu", compute_type="int8")
        print("[asr] 正在语音转文字...", file=sys.stderr)
        segments, _info = model.transcribe(
            src,
            language=None if args.lang == "auto" else args.lang,
            vad_filter=True,
        )
        for seg in segments:
            txt = seg.text.strip()
            if txt:
                lines.append(f"[{fmt_time(seg.start)}] {txt}")
    finally:
        for f in glob.glob(os.path.join(_TMP, tag + ".*")):
            try:
                os.remove(f)
            except Exception:
                pass

    output = "\n".join(lines)
    if args.out:
        with open(args.out, "w", encoding="utf-8") as f:
            f.write(output)
        print(f"[asr] 已写入: {args.out}", file=sys.stderr)
    else:
        print(output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
