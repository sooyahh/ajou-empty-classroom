"""브랜드 이미지(PWA 아이콘, OG 이미지)를 public/ 아래 PNG로 렌더링합니다.

원본은 public/icon.svg 와 design/brand/og-image.html 입니다.
Edge 또는 Chrome 헤드리스로 스크린샷을 찍으므로 둘 중 하나가 설치돼 있어야 합니다.

    python design/brand/render.py
"""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "public"
BRAND = Path(__file__).resolve().parent

BROWSER_CANDIDATES = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    "msedge",
    "google-chrome",
    "chromium",
]

ICON_SVG = (PUBLIC / "icon.svg").read_text(encoding="utf-8")


def find_browser() -> str:
    for c in BROWSER_CANDIDATES:
        if os.path.isfile(c) or shutil.which(c):
            return c
    raise SystemExit("Edge/Chrome을 찾을 수 없습니다.")


def screenshot(browser: str, html_path: Path, out: Path, w: int, h: int, transparent: bool) -> None:
    args = [
        browser,
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        "--force-device-scale-factor=1",
        f"--window-size={w},{h}",
        "--virtual-time-budget=4000",
        f"--screenshot={out}",
    ]
    if transparent:
        args.append("--default-background-color=00000000")
    args.append(html_path.as_uri())
    subprocess.run(args, check=True, capture_output=True, timeout=60)
    print(f"  {out.relative_to(ROOT)} ({w}x{h})")


def icon_page(size: int, full_bleed: bool, content_scale: float = 1.0) -> str:
    """full_bleed: 모서리 둥글림 없이 꽉 찬 사각형(iOS·maskable용)."""
    svg = ICON_SVG
    if full_bleed:
        svg = svg.replace('rx="14" fill="#0072CE"', 'fill="#0072CE"')
    if content_scale != 1.0:
        # 바탕은 그대로 두고 2×2 칸만 중앙 기준으로 줄인다 (maskable 안전 영역)
        head, _, rest = svg.partition('<rect x="13"')
        cells = '<rect x="13"' + rest.replace("</svg>", "")
        svg = (
            f'{head}<g transform="translate(32 32) scale({content_scale}) translate(-32 -32)">'
            f"{cells}</g></svg>"
        )
    return (
        "<!doctype html><html><head><style>html,body{margin:0;background:transparent}"
        f"svg{{display:block;width:{size}px;height:{size}px}}</style></head>"
        f"<body>{svg}</body></html>"
    )


def main() -> None:
    browser = find_browser()
    print("브라우저:", browser)
    targets = [
        ("favicon-32.png", 32, False, 1.0),
        ("apple-touch-icon.png", 180, True, 1.0),
        ("icon-192.png", 192, False, 1.0),
        ("icon-512.png", 512, False, 1.0),
        ("icon-maskable-512.png", 512, True, 0.8),
    ]
    with tempfile.TemporaryDirectory() as tmp:
        for name, size, full, scale in targets:
            page = Path(tmp) / f"{name}.html"
            page.write_text(icon_page(size, full, scale), encoding="utf-8")
            screenshot(browser, page, PUBLIC / name, size, size, transparent=not full)
    screenshot(browser, BRAND / "og-image.html", PUBLIC / "og-image.png", 1200, 630, False)


if __name__ == "__main__":
    main()
