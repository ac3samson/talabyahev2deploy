"""Convert TalaByahe_User_Manual.md into a formatted Word document (.docx)."""
import re
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor, Inches

HERE = Path(__file__).parent
SRC = HERE / "TalaByahe_User_Manual.md"
OUT = HERE / "TalaByahe_User_Manual.docx"

MAROON = RGBColor(0x9B, 0x1C, 0x1C)

doc = Document()
for section in doc.sections:
    section.left_margin = section.right_margin = Inches(1)
    section.top_margin = section.bottom_margin = Inches(1)

base = doc.styles["Normal"]
base.font.name = "Times New Roman"
base.font.size = Pt(12)
base.element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")

for name, size in (("Heading 1", 16), ("Heading 2", 14), ("Heading 3", 12)):
    st = doc.styles[name]
    st.font.name = "Times New Roman"
    st.font.size = Pt(size)
    st.font.bold = True
    st.font.color.rgb = RGBColor(0, 0, 0)
    st.element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")


def add_runs(par, text, size=None):
    """Handle **bold**, *italic* and `code` inline markup."""
    pattern = re.compile(r"(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)")
    for part in pattern.split(text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            run = par.add_run(part[2:-2])
            run.bold = True
        elif part.startswith("`") and part.endswith("`"):
            run = par.add_run(part[1:-1])
            run.font.name = "Consolas"
            run.font.size = Pt(10 if size is None else size - 1)
            continue
        elif part.startswith("*") and part.endswith("*") and len(part) > 2:
            run = par.add_run(part[1:-1])
            run.italic = True
        else:
            run = par.add_run(part)
        if size:
            run.font.size = Pt(size)


def shade(cell, color_hex):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), color_hex)
    tc_pr.append(shd)


def add_table(rows):
    header, body = rows[0], rows[1:]
    ncols = len(header)
    table = doc.add_table(rows=1, cols=ncols)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, text in enumerate(header):
        cell = table.rows[0].cells[i]
        cell.text = ""
        par = cell.paragraphs[0]
        add_runs(par, f"**{text.strip('*')}**", size=10)
        shade(cell, "E8E8E8")
    for row in body:
        cells = table.add_row().cells
        for i in range(ncols):
            text = row[i] if i < len(row) else ""
            cells[i].text = ""
            add_runs(cells[i].paragraphs[0], text, size=10)
    doc.add_paragraph()


def split_row(line):
    line = line.strip()
    if line.startswith("|"):
        line = line[1:]
    if line.endswith("|"):
        line = line[:-1]
    return [c.strip() for c in line.split("|")]


def cover_page():
    for _ in range(6):
        doc.add_paragraph()
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("APPENDIX")
    r.bold = True
    r.font.size = Pt(16)
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("USER MANUAL")
    r.bold = True
    r.font.size = Pt(26)
    r.font.color.rgb = MAROON
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("TalaByahe")
    r.bold = True
    r.font.size = Pt(22)
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("A Provincial Bus Ticketing and Fare Management System")
    r.italic = True
    r.font.size = Pt(14)
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(
        "Admin Web Portal, Conductor / Inspector / Remittance Mobile Application, and Cloud Server"
    )
    r.font.size = Pt(12)
    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)


def main():
    lines = SRC.read_text(encoding="utf-8").splitlines()
    cover_page()
    # Skip the document title block (first heading, subtitle, and rule).
    i = 0
    while i < len(lines) and not lines[i].startswith("## "):
        i += 1

    in_code = False
    table_buf = []
    first_h2 = True

    def flush_table():
        nonlocal table_buf
        if table_buf:
            rows = [split_row(r) for r in table_buf if not re.match(r"^\|?\s*-{2,}", r.replace(" ", "").replace(":", ""))]
            add_table(rows)
            table_buf = []

    while i < len(lines):
        line = lines[i]
        i += 1

        if line.strip().startswith("```"):
            flush_table()
            in_code = not in_code
            continue
        if in_code:
            p = doc.add_paragraph()
            run = p.add_run(line)
            run.font.name = "Consolas"
            run.font.size = Pt(9)
            continue

        if line.strip().startswith("|"):
            table_buf.append(line)
            continue
        flush_table()

        stripped = line.strip()
        if not stripped or stripped == "---":
            continue

        if stripped.startswith("## "):
            if not first_h2:
                doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
            first_h2 = False
            doc.add_heading(stripped[3:], level=1)
        elif stripped.startswith("### "):
            doc.add_heading(stripped[4:], level=2)
        elif stripped.startswith("#### "):
            doc.add_heading(stripped[5:], level=3)
        elif re.match(r"^\*\[Insert Figure .*\]\*$", stripped):
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            r = p.add_run(stripped.strip("*"))
            r.italic = True
            r.font.color.rgb = RGBColor(0x80, 0x80, 0x80)
        elif stripped.startswith("> "):
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Inches(0.5)
            add_runs(p, stripped[2:])
        elif re.match(r"^\d+\.\s", stripped):
            # Numbers are written as text so each list restarts at 1.
            num = re.match(r"^(\d+)\.\s", stripped).group(1)
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Inches(0.5)
            p.paragraph_format.first_line_indent = Inches(-0.3)
            p.add_run(f"{num}.  ")
            add_runs(p, re.sub(r"^\d+\.\s", "", stripped))
        elif re.match(r"^\s*[-*]\s", line):
            indent = len(line) - len(line.lstrip())
            p = doc.add_paragraph(style="List Bullet 2" if indent >= 2 else "List Bullet")
            add_runs(p, re.sub(r"^\s*[-*]\s", "", line))
        else:
            p = doc.add_paragraph()
            add_runs(p, stripped)

    flush_table()
    doc.save(OUT)
    print("Wrote", OUT)


if __name__ == "__main__":
    main()
