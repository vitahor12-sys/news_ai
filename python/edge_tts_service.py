#!/usr/bin/env python3
"""
NewsSlide AI Studio — Python Edge TTS Synthesis Worker
======================================================
Synthesizes Khmer, English, Thai, or Vietnamese broadcast narration using
Microsoft Edge Neural TTS (`edge-tts`) when installed in Python environments.

Usage:
    python3 python/edge_tts_service.py --voice km-KH-SreymomNeural --text "..." --output out.mp3
"""

import argparse
import asyncio
import sys


async def synthesize(text: str, voice: str, rate: str, output_path: str) -> None:
    try:
        import edge_tts  # type: ignore
    except ImportError as exc:
        raise RuntimeError(
            "Python package 'edge-tts' is not installed. Run: pip install -r python/requirements.txt"
        ) from exc

    communicator = edge_tts.Communicate(text=text, voice=voice, rate=rate)
    await communicator.save(output_path)


def main() -> int:
    parser = argparse.ArgumentParser(description="Synthesize Edge TTS narration audio.")
    parser.add_argument("--text", required=True, help="Narration text to synthesize")
    parser.add_argument("--voice", default="km-KH-SreymomNeural", help="Microsoft Edge Neural voice ID")
    parser.add_argument("--rate", default="+0%", help="Speech rate offset e.g. +0%, +10%, -10%")
    parser.add_argument("--output", required=True, help="Destination MP3 file path")
    args = parser.parse_args()

    asyncio.run(synthesize(args.text, args.voice, args.rate, args.output))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        sys.stderr.write(f"ERROR: {exc}\n")
        sys.exit(1)
