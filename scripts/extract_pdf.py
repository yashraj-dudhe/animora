"""Extract markdown + figure assets from a research-paper PDF.

Usage: python scripts/extract_pdf.py INPUT.pdf OUTDIR
Writes OUTDIR/paper.md and OUTDIR/manifest.json, prints the manifest JSON on stdout.
"""

import json
import pathlib
import sys

try:
    import pymupdf as fitz  # pymupdf >= 2.x
except ImportError:  # older releases
    import fitz  # type: ignore[no-redef]
import pymupdf4llm

MIN_FIGURE_PX = 200


def extract_assets(doc: fitz.Document, outdir: pathlib.Path) -> list[dict]:
    assets: list[dict] = []
    seen: set[int] = set()
    for page in doc:
        for img in page.get_images(full=True):
            xref = img[0]
            if xref in seen:
                continue
            seen.add(xref)
            try:
                info = doc.extract_image(xref)
            except Exception:
                continue
            if info["width"] < MIN_FIGURE_PX or info["height"] < MIN_FIGURE_PX:
                continue  # skip rules, logos and inline glyphs
            asset_id = f"fig-{len(assets) + 1:02d}"
            path = outdir / f"{asset_id}.{info['ext']}"
            path.write_bytes(info["image"])
            assets.append(
                {
                    "id": asset_id,
                    "path": str(path.resolve()),
                    "page": page.number + 1,
                    "width": info["width"],
                    "height": info["height"],
                }
            )
    return assets


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit("usage: extract_pdf.py INPUT.pdf OUTDIR")
    src = pathlib.Path(sys.argv[1])
    outdir = pathlib.Path(sys.argv[2])
    outdir.mkdir(parents=True, exist_ok=True)

    md_path = outdir / "paper.md"
    md_path.write_text(pymupdf4llm.to_markdown(src), encoding="utf-8")

    doc = fitz.open(src)
    assets = extract_assets(doc, outdir)
    manifest = {
        "markdown": str(md_path.resolve()),
        "assets": assets,
        "pages": doc.page_count,
        "title": (doc.metadata or {}).get("title") or "",
    }
    (outdir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest))


if __name__ == "__main__":
    main()
