---
name: pdf-tools
description: Extract text and tables from PDF files. Use when working with PDFs.
---

# PDF tools

Extract text with:

```bash
python3 scripts/extract_text.py input.pdf > output.txt
```

See [REFERENCE.md](references/REFERENCE.md) for table extraction. The script fails
silently if a page has no text layer, so check the output length.
