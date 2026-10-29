from html import escape
from pathlib import Path

from docx import Document
from docx.table import Table
from docx.text.paragraph import Paragraph
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import PageBreak, Paragraph as PdfParagraph, SimpleDocTemplate, Spacer, Table as PdfTable, TableStyle


ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / "docs" / "lab3" / "ai-exercise" / "HawkeryEatWhere-Lab3-AI-Exercise-Report.docx"
TARGET = ROOT / "docs" / "lab3" / "ai-exercise" / "HawkeryEatWhere-Lab3-AI-Exercise-Report.pdf"


def blocks(document):
    body = document.element.body
    for child in body.iterchildren():
        if child.tag.endswith("}p"):
            yield Paragraph(child, document)
        elif child.tag.endswith("}tbl"):
            yield Table(child, document)


def text_with_breaks(paragraph):
    parts = []
    for run in paragraph.runs:
        text = escape(run.text).replace("\n", "<br/>")
        if run.bold:
            text = f"<b>{text}</b>"
        parts.append(text)
    return "".join(parts)


def footer(canvas, document):
    canvas.saveState()
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(colors.HexColor("#5A5A5A"))
    canvas.drawCentredString(A4[0] / 2, 12 * mm, f"HawkeryEatWhere AI Exercise Report    {document.page}")
    canvas.restoreState()


def main():
    source = Document(SOURCE)
    styles = getSampleStyleSheet()
    body = ParagraphStyle("Body", parent=styles["BodyText"], fontName="Helvetica", fontSize=9.6, leading=13, spaceAfter=6)
    title = ParagraphStyle("TitleBlack", parent=styles["Title"], fontName="Helvetica-Bold", fontSize=22, leading=27, alignment=TA_CENTER, textColor=colors.black, spaceAfter=12)
    subtitle = ParagraphStyle("Subtitle", parent=body, fontName="Helvetica-Bold", fontSize=11, leading=15, alignment=TA_CENTER, spaceAfter=18)
    h1 = ParagraphStyle("H1", parent=styles["Heading1"], fontName="Helvetica-Bold", fontSize=15, leading=19, textColor=colors.black, spaceBefore=10, spaceAfter=7, keepWithNext=True)
    h2 = ParagraphStyle("H2", parent=styles["Heading2"], fontName="Helvetica-Bold", fontSize=11.5, leading=15, textColor=colors.black, spaceBefore=8, spaceAfter=5, keepWithNext=True)
    bullet = ParagraphStyle("Bullet", parent=body, leftIndent=14, firstLineIndent=-8, bulletIndent=3)
    code = ParagraphStyle("Code", parent=body, fontName="Courier", fontSize=7.8, leading=10.5, spaceAfter=0)

    story = []
    for block in blocks(source):
        if isinstance(block, Paragraph):
            if block._p.xpath(".//w:br[@w:type='page']"):
                story.append(PageBreak())
                continue
            if not block.text.strip():
                story.append(Spacer(1, 3 * mm))
                continue
            style_name = block.style.name if block.style else "Normal"
            style = body
            if style_name == "Title":
                style = title
            elif style_name == "Heading 1":
                style = h1
            elif style_name == "Heading 2":
                style = h2
            elif style_name == "List Bullet":
                story.append(PdfParagraph(text_with_breaks(block), bullet, bulletText="•"))
                continue
            elif block.alignment == 1:
                style = subtitle
            story.append(PdfParagraph(text_with_breaks(block), style))
        else:
            rows = [[cell.text for cell in row.cells] for row in block.rows]
            if len(rows) == 1 and len(rows[0]) == 1:
                value = escape(rows[0][0]).replace("\n", "<br/>")
                pdf_table = PdfTable([[PdfParagraph(value, code)]], colWidths=[166 * mm])
                pdf_table.setStyle(TableStyle([
                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F3F5F7")),
                    ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#D9D9D9")),
                    ("LEFTPADDING", (0, 0), (-1, -1), 7),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                    ("TOPPADDING", (0, 0), (-1, -1), 7),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                ]))
            else:
                formatted = []
                for row_index, row in enumerate(rows):
                    row_style = ParagraphStyle("TableCell", parent=body, fontSize=8, leading=10)
                    if row_index == 0:
                        row_style = ParagraphStyle("TableHeader", parent=row_style, fontName="Helvetica-Bold", textColor=colors.white)
                    formatted.append([PdfParagraph(escape(value), row_style) for value in row])
                pdf_table = PdfTable(formatted, colWidths=[28 * mm, 47 * mm, 91 * mm], repeatRows=1)
                commands = [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#2F5597")),
                    ("GRID", (0, 0), (-1, -1), 0.45, colors.HexColor("#D9D9D9")),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 5),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
                for row_index in range(2, len(rows), 2):
                    commands.append(("BACKGROUND", (0, row_index), (-1, row_index), colors.HexColor("#F2F6FC")))
                pdf_table.setStyle(TableStyle(commands))
            story.extend([pdf_table, Spacer(1, 3 * mm)])

    pdf = SimpleDocTemplate(
        str(TARGET),
        pagesize=A4,
        leftMargin=22 * mm,
        rightMargin=22 * mm,
        topMargin=19 * mm,
        bottomMargin=20 * mm,
        title="HawkeryEatWhere Lab 3 AI Exercise Report",
        author="HawkeryEatWhere Team",
    )
    pdf.build(story, onFirstPage=footer, onLaterPages=footer)
    print(TARGET)


if __name__ == "__main__":
    main()
