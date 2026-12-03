import logging
import os

from PyPDF2 import PdfReader

log = logging.getLogger(__name__)

SUPPORTED_FILE_TYPES = ('.pdf', '.docx', '.pptx')


class ExtractionError(Exception):
    """Raised when we can't get usable text out of a source. The message is shown to the user."""


# ── PDF ───────────────────────────────────────────────────────────────────────
def extract_text_from_pdf(filepath):
    reader = PdfReader(filepath)
    if reader.is_encrypted:
        raise ExtractionError("This PDF is password-protected. Remove the password and try again.")
    text = ""
    for page in reader.pages:
        page_text = page.extract_text()
        if page_text:
            text += page_text + "\n"
    return text


# ── DOCX ──────────────────────────────────────────────────────────────────────
def extract_text_from_docx(filepath):
    """Paragraphs and tables, in the order they appear in the document."""
    from docx import Document as DocxDocument
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    doc = DocxDocument(filepath)
    parts = []
    for child in doc.element.body.iterchildren():
        tag = child.tag.rsplit('}', 1)[-1]
        if tag == 'p':
            text = Paragraph(child, doc).text.strip()
            if text:
                parts.append(text)
        elif tag == 'tbl':
            for row in Table(child, doc).rows:
                cells = []
                for cell in row.cells:
                    value = cell.text.strip().replace('\n', ' ')
                    # merged cells repeat the same text; keep it once
                    if value and (not cells or cells[-1] != value):
                        cells.append(value)
                if cells:
                    parts.append(' | '.join(cells))
    return '\n'.join(parts)


# ── PPTX ──────────────────────────────────────────────────────────────────────
def _collect_shape_text(shape, out):
    from pptx.enum.shapes import MSO_SHAPE_TYPE

    if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
        for sub in shape.shapes:
            _collect_shape_text(sub, out)
        return
    if getattr(shape, 'has_text_frame', False) and shape.has_text_frame:
        for paragraph in shape.text_frame.paragraphs:
            text = ''.join(run.text for run in paragraph.runs).strip()
            if text:
                out.append(text)
    if getattr(shape, 'has_table', False) and shape.has_table:
        for row in shape.table.rows:
            cells = [c.text.strip().replace('\n', ' ') for c in row.cells if c.text.strip()]
            if cells:
                out.append(' | '.join(cells))


def extract_text_from_pptx(filepath):
    """Text from every slide (titles, bodies, tables) plus speaker notes, labelled by slide."""
    from pptx import Presentation

    prs = Presentation(filepath)
    parts = []
    for number, slide in enumerate(prs.slides, start=1):
        lines = []
        for shape in slide.shapes:
            _collect_shape_text(shape, lines)
        if slide.has_notes_slide:
            notes = slide.notes_slide.notes_text_frame.text.strip()
            if notes:
                lines.append(f"Speaker notes: {notes}")
        if lines:
            parts.append(f"Slide {number}:\n" + '\n'.join(lines))
    return '\n\n'.join(parts)


# ── dispatcher ────────────────────────────────────────────────────────────────
def extract_text(filepath, ext=None):
    ext = (ext or os.path.splitext(filepath)[1]).lower()
    extractors = {
        '.pdf': extract_text_from_pdf,
        '.docx': extract_text_from_docx,
        '.pptx': extract_text_from_pptx,
    }
    if ext not in extractors:
        raise ExtractionError("Unsupported file type. Please upload a PDF, DOCX or PPTX file.")

    try:
        return extractors[ext](filepath)
    except ExtractionError:
        raise
    except Exception as exc:
        log.exception("Failed to extract text from %s", filepath)
        raise ExtractionError(
            f"Couldn't read that {ext[1:].upper()} file. It may be corrupted or in an unsupported format."
        ) from exc
