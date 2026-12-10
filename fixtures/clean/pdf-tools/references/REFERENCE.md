# Table extraction

Use `pdfplumber` for tables:

```python
import pdfplumber

with pdfplumber.open("report.pdf") as pdf:
    for table in pdf.pages[0].extract_tables():
        print(table)
```

<!-- TODO: add screenshots -->
