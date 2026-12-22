#!/usr/bin/env python3
"""
DTB B2 Full PDF Parser (PyMuPDF / fitz)
=======================================
Analyzes and parses all 210 pages of ./raw_data/dtb_b2.pdf into structured JSON files
in ./src/data/:
  - lesen.json           (Lesen Teil 1, 2, 3, 4)
  - beschwerde.json      (Lesen und Schreiben - Beschwerde)
  - sprachbausteine.json (Sprachbausteine Teil 1 & 2)
  - schreiben.json       (Forumsbeitrag exam topics + tips)
  - hoeren.json          (Hören Teil 1, 2, 3, 4 + Hören und Schreiben Telefonnotiz)
  - sprechen.json        (Sprechen Teil 1, 2, 3)
  - redemittel.json      (Searchable B2 Redemittel extracted from PDF cheatsheets)

Supports:
  --analyze              Inspect structure across all 210 pages
  --test-pages 29 66     Test extraction on specific 1-indexed pages
  --full                 Parse entire 210-page PDF into ./src/data/*.json + print stats
"""

from __future__ import annotations

import argparse
import json
import os
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import pymupdf as fitz  # PyMuPDF


# ---------------------------------------------------------------------------
# Cyrillic homoglyph normalization for German answer letters (a-h, X)
# ---------------------------------------------------------------------------

CYRILLIC_TO_LATIN_LETTER = str.maketrans({
    "а": "a", "А": "A",
    "в": "b", "В": "B",
    "с": "c", "С": "C",
    "е": "e", "Е": "E",
    "о": "o", "О": "O",
    "р": "p", "Р": "P",
    "х": "x", "Х": "X",
})


def normalize_letter(ch: str) -> str:
    return ch.translate(CYRILLIC_TO_LATIN_LETTER).strip()


# ---------------------------------------------------------------------------
# Color classification helpers
# ---------------------------------------------------------------------------

def classify_rgb(rgb: Optional[Tuple[float, ...]]) -> Optional[str]:
    if not rgb or len(rgb) < 3:
        return None
    r, g, b = float(rgb[0]), float(rgb[1]), float(rgb[2])
    if r >= 0.88 and g >= 0.82 and b <= 0.28:
        return "yellow"
    if g >= 0.78 and r <= 0.42 and b <= 0.42:
        return "green"
    if g >= 0.78 and b >= 0.78 and r <= 0.35:
        return "cyan"
    if r <= 0.2 and g <= 0.2 and b <= 0.2:
        return "black"
    return None


@dataclass
class PageDecorations:
    yellow_rects: List[fitz.Rect] = field(default_factory=list)
    green_rects: List[fitz.Rect] = field(default_factory=list)
    cyan_rects: List[fitz.Rect] = field(default_factory=list)
    underline_rects: List[fitz.Rect] = field(default_factory=list)


def extract_page_decorations(page: fitz.Page) -> PageDecorations:
    dec = PageDecorations()
    for d in page.get_drawings():
        rect = d.get("rect")
        if rect is None:
            continue
        color_cat = classify_rgb(d.get("fill")) or classify_rgb(d.get("color"))
        if not color_cat:
            continue
        w, h = rect.width, rect.height
        if color_cat in ("yellow", "green", "cyan"):
            if 4.0 <= h <= 60.0 and w >= 4.0:
                if color_cat == "yellow":
                    dec.yellow_rects.append(rect)
                elif color_cat == "green":
                    dec.green_rects.append(rect)
                elif color_cat == "cyan":
                    dec.cyan_rects.append(rect)
        elif color_cat == "black":
            if 0.15 <= h <= 2.5 and w >= 6.0:
                dec.underline_rects.append(rect)

    for annot in (page.annots() or []):
        atype = annot.type[1] if annot.type else ""
        colors = annot.colors or {}
        color_cat = classify_rgb(colors.get("stroke") or colors.get("fill"))
        rects: List[fitz.Rect] = []
        if annot.vertices and len(annot.vertices) >= 4:
            verts = annot.vertices
            for i in range(0, len(verts) - 3, 4):
                xs = [verts[i + k][0] for k in range(4)]
                ys = [verts[i + k][1] for k in range(4)]
                rects.append(fitz.Rect(min(xs), min(ys), max(xs), max(ys)))
        else:
            rects.append(annot.rect)

        if atype == "Underline":
            dec.underline_rects.extend(rects)
        elif atype in ("Highlight", "Square", "FreeText") or color_cat in ("yellow", "green", "cyan"):
            if color_cat == "yellow":
                dec.yellow_rects.extend(rects)
            elif color_cat == "green":
                dec.green_rects.extend(rects)
            elif color_cat == "cyan":
                dec.cyan_rects.extend(rects)

    return dec


# ---------------------------------------------------------------------------
# Styled words & lines
# ---------------------------------------------------------------------------

@dataclass
class StyledWord:
    text: str
    rect: fitz.Rect
    is_yellow: bool = False
    is_green: bool = False
    is_cyan: bool = False
    is_underlined: bool = False
    is_bold: bool = False
    font_size: float = 0.0


@dataclass
class StyledLine:
    words: List[StyledWord]
    rect: fitz.Rect
    y0: float
    y1: float
    x0: float
    x1: float
    page_num: int = 0

    @property
    def text(self) -> str:
        return " ".join(w.text for w in self.words).strip()

    @property
    def is_bold(self) -> bool:
        non_empty = [w for w in self.words if re.search(r"\w", w.text)]
        return bool(non_empty) and sum(1 for w in non_empty if w.is_bold) >= len(non_empty) * 0.6

    @property
    def yellow_ratio(self) -> float:
        non_empty = [w for w in self.words if re.search(r"\w", w.text)]
        return (sum(1 for w in non_empty if w.is_yellow) / len(non_empty)) if non_empty else 0.0

    @property
    def green_ratio(self) -> float:
        non_empty = [w for w in self.words if re.search(r"\w", w.text)]
        return (sum(1 for w in non_empty if w.is_green) / len(non_empty)) if non_empty else 0.0

    @property
    def cyan_ratio(self) -> float:
        non_empty = [w for w in self.words if re.search(r"\w", w.text)]
        return (sum(1 for w in non_empty if w.is_cyan) / len(non_empty)) if non_empty else 0.0

    @property
    def has_yellow(self) -> bool:
        return any(w.is_yellow for w in self.words)

    @property
    def has_green(self) -> bool:
        return any(w.is_green for w in self.words)

    @property
    def has_cyan(self) -> bool:
        return any(w.is_cyan for w in self.words)


def _rect_overlap_ratios(word_rect: fitz.Rect, hl_rect: fitz.Rect) -> Tuple[float, float]:
    inter = word_rect & hl_rect
    if inter.is_empty or word_rect.width <= 0 or word_rect.height <= 0:
        return 0.0, 0.0
    return inter.width / word_rect.width, inter.height / word_rect.height


def _is_word_in_highlights(word_rect: fitz.Rect, hl_rects: List[fitz.Rect]) -> bool:
    cx = (word_rect.x0 + word_rect.x1) / 2.0
    cy = (word_rect.y0 + word_rect.y1) / 2.0
    for hr in hl_rects:
        if hr.x1 < word_rect.x0 or hr.x0 > word_rect.x1:
            continue
        if hr.y1 < word_rect.y0 or hr.y0 > word_rect.y1:
            continue
        xr, yr = _rect_overlap_ratios(word_rect, hr)
        if xr >= 0.42 and yr >= 0.42:
            return True
        if hr.x0 <= cx <= hr.x1 and (hr.y0 + 1.0) <= cy <= (hr.y1 - 1.0) and xr >= 0.32:
            return True
    return False


def _is_word_underlined(word_rect: fitz.Rect, underline_rects: List[fitz.Rect]) -> bool:
    for ur in underline_rects:
        if ur.x1 < word_rect.x0 or ur.x0 > word_rect.x1:
            continue
        if not (word_rect.y1 - 3.5 <= ur.y0 <= word_rect.y1 + 3.5):
            continue
        overlap_x = min(word_rect.x1, ur.x1) - max(word_rect.x0, ur.x0)
        if word_rect.width > 0 and (overlap_x / word_rect.width) >= 0.40:
            return True
    return False


def extract_styled_lines(page: fitz.Page, page_num: int) -> Tuple[List[StyledLine], PageDecorations]:
    dec = extract_page_decorations(page)
    page_h = page.rect.height
    raw_words = page.get_text("words")

    span_infos: List[Tuple[fitz.Rect, bool, float]] = []
    for block in page.get_text("dict").get("blocks", []):
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            for span in line.get("spans", []):
                if not span.get("text", "").strip():
                    continue
                srect = fitz.Rect(span["bbox"])
                font_name = span.get("font", "")
                flags = span.get("flags", 0)
                is_bold = bool(flags & 16) or ("Bold" in font_name) or ("bold" in font_name)
                span_infos.append((srect, is_bold, float(span.get("size", 12.0))))

    styled_words: List[StyledWord] = []
    for x0, y0, x1, y1, wtext, *_ in raw_words:
        wtext = wtext.strip()
        if not wtext:
            continue
        wrect = fitz.Rect(x0, y0, x1, y1)
        if y0 > page_h - 75 and wtext == str(page_num):
            continue
        cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
        is_bold = False
        fsize = 12.0
        for srect, sbold, sfsize in span_infos:
            if srect.x0 - 1 <= cx <= srect.x1 + 1 and srect.y0 - 1 <= cy <= srect.y1 + 1:
                is_bold = sbold
                fsize = sfsize
                break
        styled_words.append(
            StyledWord(
                text=wtext,
                rect=wrect,
                is_yellow=_is_word_in_highlights(wrect, dec.yellow_rects),
                is_green=_is_word_in_highlights(wrect, dec.green_rects),
                is_cyan=_is_word_in_highlights(wrect, dec.cyan_rects),
                is_underlined=_is_word_underlined(wrect, dec.underline_rects),
                is_bold=is_bold,
                font_size=fsize,
            )
        )

    styled_words.sort(key=lambda w: ((w.rect.y0 + w.rect.y1) / 2.0, w.rect.x0))
    lines: List[StyledLine] = []
    for w in styled_words:
        w_cy = (w.rect.y0 + w.rect.y1) / 2.0
        if lines and abs(w_cy - ((lines[-1].y0 + lines[-1].y1) / 2.0)) <= 4.5:
            last = lines[-1]
            last.words.append(w)
            last.y0 = min(last.y0, w.rect.y0)
            last.y1 = max(last.y1, w.rect.y1)
            last.x0 = min(last.x0, w.rect.x0)
            last.x1 = max(last.x1, w.rect.x1)
            last.rect = fitz.Rect(last.x0, last.y0, last.x1, last.y1)
        else:
            lines.append(
                StyledLine(
                    words=[w],
                    rect=fitz.Rect(w.rect),
                    y0=w.rect.y0,
                    y1=w.rect.y1,
                    x0=w.rect.x0,
                    x1=w.rect.x1,
                    page_num=page_num,
                )
            )
    for ln in lines:
        ln.words.sort(key=lambda w: w.rect.x0)
    return lines, dec


# ---------------------------------------------------------------------------
# Text cleanup & de-hyphenation
# ---------------------------------------------------------------------------

def clean_spaces(text: str) -> str:
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\s+([,.;:!?])", r"\1", text)
    return text.strip()


def join_lines_dehyphenate(line_texts: List[str]) -> str:
    if not line_texts:
        return ""
    result = line_texts[0].strip()
    for nxt_raw in line_texts[1:]:
        nxt = nxt_raw.strip()
        if not nxt:
            continue
        if result.endswith("-") and not result.endswith(" -"):
            if re.match(r"^(und|oder|bzw\.|sowie)\b", nxt):
                result = result + " " + nxt
            elif re.match(r"^[a-zäöüßа-яё]", nxt):
                result = result[:-1] + nxt
            else:
                result = result + " " + nxt
        else:
            result = result + " " + nxt
    return clean_spaces(result)


def join_paragraphs_from_lines(lines: List[StyledLine], gap_threshold: float = 16.0) -> str:
    if not lines:
        return ""
    paragraphs: List[List[str]] = [[lines[0].text]]
    for prev, curr in zip(lines, lines[1:]):
        same_page = (prev.page_num == curr.page_num)
        dy = (curr.y0 - prev.y0) if same_page else 0.0
        prev_txt = prev.text.strip()
        is_short_prev = prev.x1 < 445.0 and (
            prev_txt.endswith((".", "!", "?", ":", ",")) or len(prev_txt) < 40
        )
        if (same_page and dy > gap_threshold) or is_short_prev:
            paragraphs.append([curr.text])
        else:
            paragraphs[-1].append(curr.text)
    return "\n\n".join(join_lines_dehyphenate(p) for p in paragraphs if p)


def extract_underlined_phrases(lines: List[StyledLine]) -> List[str]:
    phrases: List[str] = []
    current_words: List[Tuple[int, str]] = []
    prev_was_underlined = False

    def flush():
        nonlocal current_words
        if not current_words:
            return
        by_line: List[str] = []
        last_li = -1
        for li, wt in current_words:
            if li != last_li:
                by_line.append(wt)
                last_li = li
            else:
                by_line[-1] += " " + wt
        phrase = join_lines_dehyphenate(by_line).strip(" ,;:")
        if phrase:
            phrases.append(phrase)
        current_words = []

    for li, ln in enumerate(lines):
        for w in ln.words:
            if w.is_underlined:
                if not prev_was_underlined:
                    flush()
                current_words.append((li, w.text))
                prev_was_underlined = True
            else:
                if prev_was_underlined:
                    flush()
                prev_was_underlined = False
    flush()
    return phrases


def _split_line_columns(ln: StyledLine, gap_x: float = 35.0) -> List[StyledLine]:
    if len(ln.words) <= 1:
        return [ln]
    groups: List[List[StyledWord]] = [[ln.words[0]]]
    for w in ln.words[1:]:
        if (w.rect.x0 - groups[-1][-1].rect.x1) > gap_x:
            groups.append([w])
        else:
            groups[-1].append(w)
    if len(groups) == 1:
        return [ln]
    out: List[StyledLine] = []
    for g in groups:
        x0 = min(w.rect.x0 for w in g)
        y0 = min(w.rect.y0 for w in g)
        x1 = max(w.rect.x1 for w in g)
        y1 = max(w.rect.y1 for w in g)
        out.append(StyledLine(words=g, rect=fitz.Rect(x0, y0, x1, y1), y0=y0, y1=y1, x0=x0, x1=x1, page_num=ln.page_num))
    return out


def _strip_confidence_tag(text: str) -> Tuple[str, Optional[str]]:
    m = re.search(r"\s*[–\-]\s*(100\s*%)\s*$", text)
    if m:
        return text[:m.start()].strip(), "100%"
    return text.strip(), None


def _extract_variant_meta(header: str, green_notes: List[str]) -> Dict[str, Any]:
    m_var = re.search(r"(?:новый\s+)?(вариант\s*№\s*\d+(?:\s*/\s*\d+)?)", header, re.IGNORECASE)
    variant_str = m_var.group(1).strip() if m_var else None
    variant_num = None
    if variant_str:
        m_n = re.search(r"(\d+)", variant_str)
        variant_num = int(m_n.group(1)) if m_n else None
    confidence = "100%" if "100%" in header else None
    all_notes = " ".join(green_notes) + " " + header
    is_new = bool(re.search(r"(нов(?:ая|ый|ые)|версия от|вариант от|другой вариант|второй вариант)", all_notes, re.IGNORECASE))
    m_date = re.search(r"(?:от\s+)(\d{2}\.\d{2}(?:\.\d{2,4})?|\d{2}\.\d{4})", all_notes, re.IGNORECASE)
    version_date = m_date.group(1) if m_date else None
    return {
        "variant": variant_str,
        "variantNumber": variant_num,
        "confidence": confidence,
        "isNewVariant": is_new,
        "versionDate": version_date,
    }


# ---------------------------------------------------------------------------
# Generic Question Parser (Richtig/Falsch & MC a/b/c with Yellow/Green)
# ---------------------------------------------------------------------------

def parse_questions_from_lines(lines: List[StyledLine]) -> List[Dict[str, Any]]:
    questions: List[Dict[str, Any]] = []
    current_q: Optional[Dict[str, Any]] = None
    pending_variant_label: Optional[str] = None
    pending_is_new: bool = False

    def flush_question():
        nonlocal current_q
        if current_q is not None:
            q_raw = join_lines_dehyphenate(current_q.pop("_q_lines"))
            q_clean, q_conf = _strip_confidence_tag(q_raw)
            current_q["question"] = q_clean
            if q_conf:
                current_q["confidence"] = q_conf
            for opt in current_q["options"]:
                if "_opt_lines" in opt:
                    raw_opt = join_lines_dehyphenate(opt.pop("_opt_lines"))
                    clean_opt, conf = _strip_confidence_tag(raw_opt)
                    opt["text"] = clean_opt
                    if conf:
                        opt["confidence"] = conf
            # Only append valid questions that have options
            if current_q["options"] or current_q["question"]:
                questions.append(current_q)
            current_q = None

    i = 0
    while i < len(lines):
        ln = lines[i]
        txt = ln.text.strip()
        if not txt:
            i += 1
            continue

        # Skip repeated section banners inside question area (e.g. "Hören Teil 3")
        if re.fullmatch(r"(Lesen|Hören)\s+Teil\s+\d+.*", txt, re.IGNORECASE) and ln.yellow_ratio >= 0.5:
            i += 1
            continue

        # Detect green-highlighted variant banner (standalone line)
        if ln.green_ratio >= 0.45 and not re.match(r"^\d{1,2}\.\s", txt) and not re.match(r"^[a-cA-Cа-с]\)", txt):
            flush_question()
            label_clean, _ = _strip_confidence_tag(txt)
            pending_variant_label = label_clean
            pending_is_new = not bool(re.search(r"стар", label_clean, re.IGNORECASE))
            i += 1
            continue

        # Detect start of a numbered question: e.g. "8. ...", "19. ...", "36. ..."
        m_q = re.match(r"^(\d{1,2})\.\s*(.+)$", txt)
        if m_q:
            q_num = int(m_q.group(1))
            if 1 <= q_num <= 60:
                flush_question()
                q_rest = m_q.group(2).strip()
                inline_green_words = [w.text for w in ln.words if w.is_green]
                q_is_new = pending_is_new
                q_vlabel = pending_variant_label
                if inline_green_words:
                    g_str = " ".join(inline_green_words).strip()
                    q_vlabel = g_str
                    q_is_new = not bool(re.search(r"стар", g_str, re.IGNORECASE))
                    q_rest = q_rest.replace(g_str, "").strip()

                current_q = {
                    "number": q_num,
                    "type": "multiple_choice",
                    "question": "",
                    "_q_lines": [q_rest],
                    "isNewVariant": q_is_new,
                    "variantLabel": q_vlabel,
                    "options": [],
                }
                i += 1
                continue

        if current_q is not None:
            # Richtig / falsch (word-level yellow check)
            if re.match(r"^Richtig\s*/\s*falsch\b", txt, re.IGNORECASE):
                current_q["type"] = "richtig_falsch"
                richtig_correct = any(
                    w.is_yellow for w in ln.words if re.fullmatch(r"richtig[.,]?", w.text, re.IGNORECASE)
                )
                falsch_correct = any(
                    w.is_yellow for w in ln.words if re.fullmatch(r"falsch[.,]?", w.text, re.IGNORECASE)
                )
                # Fallback to underline if no yellow was detected
                if not richtig_correct and not falsch_correct:
                    richtig_correct = any(
                        w.is_underlined for w in ln.words if re.fullmatch(r"richtig[.,]?", w.text, re.IGNORECASE)
                    )
                    falsch_correct = any(
                        w.is_underlined for w in ln.words if re.fullmatch(r"falsch[.,]?", w.text, re.IGNORECASE)
                    )
                current_q["options"] = [
                    {"id": "Richtig", "text": "Richtig", "isCorrect": richtig_correct},
                    {"id": "falsch", "text": "falsch", "isCorrect": falsch_correct},
                ]
                i += 1
                continue

            # Multiple choice option a) b) c) (tolerate Cyrillic а/с)
            m_opt = re.match(r"^([a-cA-CаАсС])\)\s*(.*)$", txt)
            if m_opt:
                opt_id = normalize_letter(m_opt.group(1)).lower()
                opt_text = m_opt.group(2).strip()
                non_label_words = [w for w in ln.words if not re.fullmatch(r"[a-cA-CаАсС]\)", w.text)]
                if non_label_words:
                    yellow_cnt = sum(1 for w in non_label_words if w.is_yellow)
                    is_correct = (yellow_cnt / len(non_label_words)) >= 0.40
                else:
                    is_correct = ln.has_yellow
                current_q["options"].append({
                    "id": opt_id,
                    "text": "",
                    "_opt_lines": [opt_text],
                    "isCorrect": is_correct,
                })
                i += 1
                continue

            # Continuation line of last option or question prompt
            if current_q["options"]:
                last_opt = current_q["options"][-1]
                if "_opt_lines" in last_opt:
                    last_opt["_opt_lines"].append(txt)
                    if ln.yellow_ratio >= 0.45:
                        last_opt["isCorrect"] = True
            else:
                # Ignore inline green comment line continuing question note
                if ln.green_ratio >= 0.6:
                    if current_q["variantLabel"]:
                        current_q["variantLabel"] += " " + txt
                    else:
                        current_q["variantLabel"] = txt
                else:
                    current_q["_q_lines"].append(txt)
            i += 1
            continue

        i += 1

    flush_question()
    return questions


# ---------------------------------------------------------------------------
# 1. LESEN PARSERS (Teile 1-4)
# ---------------------------------------------------------------------------

def parse_lesen_teil1_page(page: fitz.Page, page_num: int) -> Dict[str, Any]:
    """Lesen Teil 1 (pp. 8-18): 5 person profiles matched to 8 short texts a)-h)."""
    lines, _ = extract_styled_lines(page, page_num)
    header = lines[0].text if lines else f"Lesen Teil 1 (p.{page_num})"
    green_notes: List[str] = []
    for ln in lines[:3]:
        gw = [w.text for w in ln.words if w.is_green]
        if gw:
            green_notes.append(" ".join(gw))

    meta = _extract_variant_meta(header, green_notes)

    people: List[Dict[str, Any]] = []
    texts: List[Dict[str, Any]] = []
    mode = "header"
    current_text: Optional[Dict[str, Any]] = None

    for ln in lines[1:]:
        txt = ln.text.strip()
        if not txt:
            continue
        # Sub-header green line like "( тоже №140321, 140301)"
        if mode == "header" and (txt.startswith("(") or ln.green_ratio >= 0.5) and not re.match(r"^[1-5][\.\s]", txt):
            if txt not in green_notes:
                green_notes.append(txt)
            continue

        # Start of ad text a) .. h)
        m_ad = re.match(r"^([a-hA-HаАеЕсС])\)\s*(.+)$", txt)
        if m_ad and (mode in ("people", "texts") or len(people) >= 3):
            mode = "texts"
            if current_text:
                current_text["body"] = join_lines_dehyphenate(current_text.pop("_lines"))
                texts.append(current_text)
            ad_id = normalize_letter(m_ad.group(1)).lower()
            current_text = {
                "id": ad_id,
                "title": m_ad.group(2).strip(),
                "body": "",
                "_lines": [],
            }
            continue

        if mode == "texts" and current_text is not None:
            current_text["_lines"].append(txt)
            continue

        # Person question 1..5 with trailing answer letter (e.g. "1. Moutasem ... e" or "3. Anka ... с (100%)")
        m_p = re.match(r"^([1-5])\.?\s*(.+)$", txt)
        if m_p:
            mode = "people"
            p_num = int(m_p.group(1))
            rest = m_p.group(2).strip()
            # Extract trailing answer letter (optionally followed by (100%))
            ans = None
            m_ans = re.search(r"\s+([a-hA-HаАеЕсС])(?:\s*\(?\d+%\s*\)?)?\.?\s*$", rest)
            if m_ans:
                ans = normalize_letter(m_ans.group(1)).lower()
                rest = rest[:m_ans.start()].strip()
            people.append({
                "number": p_num,
                "statement": rest,
                "correctOption": ans,
            })
        elif mode == "people" and people:
            # Wrapped continuation line of person statement (may contain trailing answer letter)
            rest = txt
            m_ans = re.search(r"\s+([a-hA-HаАеЕсС])(?:\s*\(?\d+%\s*\)?)?\.?\s*$", rest)
            if m_ans and people[-1]["correctOption"] is None:
                people[-1]["correctOption"] = normalize_letter(m_ans.group(1)).lower()
                rest = rest[:m_ans.start()].strip()
            if rest:
                people[-1]["statement"] = join_lines_dehyphenate([people[-1]["statement"], rest])

    if current_text:
        current_text["body"] = join_lines_dehyphenate(current_text.pop("_lines"))
        texts.append(current_text)

    return {
        "id": f"lesen_t1_p{page_num}",
        "page": page_num,
        "part": "teil1",
        "header": header,
        **meta,
        "greenNotes": green_notes,
        "items": people,
        "options": texts,
    }


def parse_lesen_teil2_page(page: fitz.Page, page_num: int) -> Dict[str, Any]:
    """Lesen Teil 2 (pp. 19-31): Willkommensmappe text + Richtig/Falsch & MC."""
    lines, _ = extract_styled_lines(page, page_num)
    section_header = "Lesen Teil 2"
    text_part: Optional[str] = None
    variant_str: Optional[str] = None
    variant_num: Optional[int] = None
    confidence: Optional[str] = None
    green_notes: List[str] = []

    subtitle: Optional[str] = None
    title: Optional[str] = None
    body_lines: List[StyledLine] = []
    question_lines: List[StyledLine] = []

    in_questions = False
    for idx, ln in enumerate(lines):
        txt = ln.text.strip()
        if idx < 3 and re.fullmatch(r"Lesen\s+Teil\s+2", txt, re.IGNORECASE):
            section_header = txt
            continue

        if not in_questions and re.match(r"^Text\s+\d+", txt, re.IGNORECASE):
            m_part = re.search(r"(Text\s+\d+)", txt, re.IGNORECASE)
            if m_part:
                text_part = m_part.group(1)
            m_var = re.search(r"\((вариант\s*№\s*\d+)\)", txt, re.IGNORECASE)
            if m_var:
                variant_str = m_var.group(1)
                m_num = re.search(r"(\d+)", variant_str)
                variant_num = int(m_num.group(1)) if m_num else None
            if "100%" in txt:
                confidence = "100%"
            gwords = [w.text for w in ln.words if w.is_green]
            if gwords:
                green_notes.append(" ".join(gwords))
            continue

        if not in_questions and subtitle is None and "Willkommensmappe" in txt:
            subtitle = txt
            continue

        if not in_questions:
            if re.match(r"^[6-9]\.\s+", txt):
                in_questions = True
            elif ln.green_ratio >= 0.45 and body_lines:
                in_questions = True

        if in_questions:
            question_lines.append(ln)
        else:
            if title is None and ln.is_bold and len(txt) < 90 and not body_lines:
                title = txt
            else:
                body_lines.append(ln)

    questions = parse_questions_from_lines(question_lines)
    has_new_variant = any(q["isNewVariant"] for q in questions) or any(
        re.search(r"нов", g, re.IGNORECASE) for g in green_notes
    )

    return {
        "id": f"lesen_t2_p{page_num}",
        "page": page_num,
        "part": "teil2",
        "section": section_header,
        "textPart": text_part,
        "variant": variant_str,
        "variantNumber": variant_num,
        "confidence": confidence,
        "hasNewVariant": has_new_variant,
        "greenNotes": green_notes,
        "subtitle": subtitle,
        "title": title,
        "text": join_paragraphs_from_lines(body_lines),
        "questions": questions,
    }


def parse_lesen_teil3_page(page: fitz.Page, page_num: int) -> Dict[str, Any]:
    """Lesen Teil 3 (pp. 32-42): 4 forum questions (10-13) matched to 6 replies a)-f) or X."""
    lines, _ = extract_styled_lines(page, page_num)
    header = lines[0].text if lines else f"Lesen Teil 3 (p.{page_num})"
    green_notes: List[str] = []
    for ln in lines[:4]:
        gw = [w.text for w in ln.words if w.is_green]
        if gw:
            green_notes.append(" ".join(gw))
    meta = _extract_variant_meta(header, green_notes)

    posts: List[Dict[str, Any]] = []
    replies: List[Dict[str, Any]] = []
    mode = "header"
    current_post: Optional[Dict[str, Any]] = None
    current_reply: Optional[Dict[str, Any]] = None

    for ln in lines[1:]:
        txt = ln.text.strip()
        if not txt:
            continue
        if mode == "header" and not re.match(r"^1[0-3]\.\s", txt):
            if txt not in green_notes:
                green_notes.append(txt)
            continue

        # Detect forum question 10..13: "10. Gabi - d" or "11. Charlotte - X"
        m_post = re.match(r"^(1[0-3])\.\s*(.+?)\s*[-–—]\s*([a-fA-FxXаАеЕсСхХ])(?:\s*\(.*\))?\s*$", txt)
        if m_post:
            mode = "posts"
            if current_post:
                current_post["text"] = join_lines_dehyphenate(current_post.pop("_lines"))
                posts.append(current_post)
            ans_ch = normalize_letter(m_post.group(3))
            ans_ch = "X" if ans_ch.upper() == "X" else ans_ch.lower()
            current_post = {
                "number": int(m_post.group(1)),
                "author": m_post.group(2).strip(),
                "correctOption": ans_ch,
                "text": "",
                "_lines": [],
            }
            continue

        # Detect reply a) .. f)
        m_rep = re.match(r"^([a-fA-FаАеЕсС])\)\s*(.+)$", txt)
        if m_rep and mode in ("posts", "replies"):
            if current_post:
                current_post["text"] = join_lines_dehyphenate(current_post.pop("_lines"))
                posts.append(current_post)
                current_post = None
            if current_reply:
                current_reply["text"] = join_lines_dehyphenate(current_reply.pop("_lines"))
                replies.append(current_reply)
            mode = "replies"
            current_reply = {
                "id": normalize_letter(m_rep.group(1)).lower(),
                "authorHeader": m_rep.group(2).strip(),
                "text": "",
                "_lines": [],
                "alternativeNote": None,
            }
            continue

        if mode == "posts" and current_post is not None:
            current_post["_lines"].append(txt)
        elif mode == "replies" and current_reply is not None:
            if ln.has_green and re.search(r"формулиров|вариант", txt, re.IGNORECASE):
                current_reply["alternativeNote"] = txt
            else:
                current_reply["_lines"].append(txt)

    if current_post:
        current_post["text"] = join_lines_dehyphenate(current_post.pop("_lines"))
        posts.append(current_post)
    if current_reply:
        current_reply["text"] = join_lines_dehyphenate(current_reply.pop("_lines"))
        replies.append(current_reply)

    return {
        "id": f"lesen_t3_p{page_num}",
        "page": page_num,
        "part": "teil3",
        "header": header,
        **meta,
        "greenNotes": green_notes,
        "posts": posts,
        "replies": replies,
    }


def parse_lesen_teil4_pair(doc: fitz.Document, start_page: int, end_page: int) -> Dict[str, Any]:
    """Lesen Teil 4 (pp. 43-64, 2 pages per Protokoll): Protokoll text + 5 MC questions (14-18)."""
    all_lines: List[StyledLine] = []
    for pno in range(start_page, end_page + 1):
        p_lines, _ = extract_styled_lines(doc[pno - 1], pno)
        all_lines.extend(p_lines)

    header = all_lines[0].text if all_lines else f"Lesen Teil 4 (p.{start_page})"
    green_notes: List[str] = []
    for ln in all_lines[:5]:
        gw = [w.text for w in ln.words if w.is_green]
        if gw:
            green_notes.append(" ".join(gw))
    meta = _extract_variant_meta(header, green_notes)

    topic_hint: Optional[str] = None
    body_lines: List[StyledLine] = []
    question_lines: List[StyledLine] = []
    in_questions = False

    for idx, ln in enumerate(all_lines[1:], start=1):
        txt = ln.text.strip()
        if not txt:
            continue
        if idx <= 4 and not in_questions and topic_hint is None and txt.startswith("(") and not re.search(r"версия|вариант|пункт", txt, re.IGNORECASE):
            topic_hint = txt.strip("()")
            continue
        if idx <= 3 and not in_questions and ln.green_ratio >= 0.45 and not body_lines:
            if txt not in green_notes:
                green_notes.append(txt)
            continue

        if not in_questions and re.match(r"^14\.\s+", txt):
            in_questions = True

        if in_questions:
            question_lines.append(ln)
        else:
            body_lines.append(ln)

    questions = parse_questions_from_lines(question_lines)
    has_new = meta["isNewVariant"] or any(q["isNewVariant"] for q in questions)

    return {
        "id": f"lesen_t4_p{start_page}",
        "pages": [start_page, end_page],
        "part": "teil4",
        "header": header,
        "topicHint": topic_hint,
        **meta,
        "isNewVariant": has_new,
        "greenNotes": green_notes,
        "protocolText": join_paragraphs_from_lines(body_lines),
        "questions": questions,
    }


# ---------------------------------------------------------------------------
# 2. BESCHWERDE PARSER (pp. 66-77)
# ---------------------------------------------------------------------------

def _parse_email_block(lines: List[StyledLine]) -> Optional[Dict[str, Any]]:
    if not lines:
        return None
    greeting = re.sub(r"\s+,", ",", lines[0].text.strip())
    signoff_idx = None
    for idx in range(len(lines) - 1, max(0, len(lines) - 4) - 1, -1):
        t = lines[idx].text.strip()
        if re.match(
            r"^(Gruß|Viele Grüße|Herzliche Grüße|Liebe Grüße|Danke und viele Grüße|Mit freundlichen Grüßen|Freundliche Grüße)\b",
            t,
            re.IGNORECASE,
        ):
            signoff_idx = idx
            break

    sender: Optional[str] = None
    closing: Optional[str] = None
    if signoff_idx is not None:
        closing = lines[signoff_idx].text.strip()
        if signoff_idx + 1 < len(lines):
            sender = " ".join(ln.text.strip() for ln in lines[signoff_idx + 1:]).strip()
        body_lines = lines[1:signoff_idx]
    else:
        body_lines = lines[1:]

    full_parts = [greeting]
    body_text = join_paragraphs_from_lines(body_lines)
    if body_text:
        full_parts.append(body_text)
    if closing:
        full_parts.append(closing)
    if sender:
        full_parts.append(sender)

    return {
        "greeting": greeting,
        "closing": closing,
        "sender": sender,
        "text": "\n".join(full_parts),
        "underlinedKeyPoints": extract_underlined_phrases(lines),
    }


def parse_beschwerde_page(page: fitz.Page, page_num: int) -> Dict[str, Any]:
    lines, _ = extract_styled_lines(page, page_num)
    header_text: Optional[str] = None
    variant_str: Optional[str] = None
    variant_num: Optional[int] = None
    confidence: Optional[str] = None
    topic: Optional[str] = None
    green_notes: List[str] = []

    email_start_idx = len(lines)
    for idx, ln in enumerate(lines):
        t = ln.text.strip()
        if re.match(r"^(Hallo\b|Liebe[r]?\s+|Sehr geehrte[r]?\s+|Guten Tag\b)", t):
            email_start_idx = idx
            break

    top_lines = lines[:email_start_idx]
    email_lines = lines[email_start_idx:]

    question_region: List[StyledLine] = []
    in_questions = False
    for idx, ln in enumerate(top_lines):
        txt = ln.text.strip()
        if not in_questions and idx < 3 and re.search(r"Beschwerde", txt, re.IGNORECASE):
            header_text = txt
            m_var = re.search(r"\((?:новый\s+)?(вариант\s*№\s*\d+)\)", txt, re.IGNORECASE)
            if m_var:
                variant_str = m_var.group(1)
                m_num = re.search(r"(\d+)", variant_str)
                variant_num = int(m_num.group(1)) if m_num else None
            if "100%" in txt:
                confidence = "100%"
            gwords = [w.text for w in ln.words if w.is_green]
            if gwords:
                green_notes.append(" ".join(gwords))
            continue

        if not in_questions and re.match(r"^(19|20)\.\s", txt):
            in_questions = True

        if not in_questions:
            cols = _split_line_columns(ln, gap_x=40.0)
            if len(cols) == 1 and ln.green_ratio >= 0.5 and topic is None:
                green_notes.append(txt)
                continue
            if topic is None:
                topic = cols[0].text.strip()
                if len(cols) > 1 and cols[1].has_green:
                    green_notes.append(cols[1].text.strip())
                continue

        question_region.append(ln)

    # Check for 2-column question layouts (e.g. pages 67, 71, 72)
    has_two_cols = any(len(_split_line_columns(ln, gap_x=38.0)) > 1 for ln in question_region)
    if has_two_cols:
        left_lines: List[StyledLine] = []
        right_lines: List[StyledLine] = []
        mid_x = 275.0
        for ln in question_region:
            for seg in _split_line_columns(ln, gap_x=38.0):
                if seg.x0 < mid_x:
                    left_lines.append(seg)
                else:
                    right_lines.append(seg)
        questions = parse_questions_from_lines(left_lines)
        right_qs = parse_questions_from_lines(right_lines)
        alt_label = next((g for g in green_notes if re.search(r"вариант|версия", g, re.IGNORECASE)), "Другой вариант")
        for rq in right_qs:
            if not rq["variantLabel"]:
                rq["variantLabel"] = alt_label
                rq["isNewVariant"] = True
        questions.extend(right_qs)
    else:
        questions = parse_questions_from_lines(question_region)

    email_splits = [
        idx for idx, ln in enumerate(email_lines)
        if re.match(r"^(Hallo\b|Liebe[r]?\s+|Sehr geehrte[r]?\s+|Guten Tag\b)", ln.text.strip())
    ]
    email_chunks = [
        email_lines[start:(email_splits[k + 1] if k + 1 < len(email_splits) else len(email_lines))]
        for k, start in enumerate(email_splits)
    ]

    colleague_email = _parse_email_block(email_chunks[0]) if len(email_chunks) >= 1 else None
    customer_complaint = _parse_email_block(email_chunks[1]) if len(email_chunks) >= 2 else None
    sample_solution = _parse_email_block(email_chunks[2]) if len(email_chunks) >= 3 else None
    if sample_solution and not sample_solution["underlinedKeyPoints"]:
        del sample_solution["underlinedKeyPoints"]

    has_new_variant = any(q["isNewVariant"] for q in questions) or any(
        re.search(r"нов|версия|вариант", g, re.IGNORECASE) for g in green_notes
    )

    return {
        "id": f"beschwerde_p{page_num}",
        "page": page_num,
        "section": "Lesen und Schreiben (Beschwerde)",
        "header": header_text or f"Beschwerde (p.{page_num})",
        "variant": variant_str,
        "variantNumber": variant_num,
        "confidence": confidence,
        "topic": topic or f"Beschwerde p.{page_num}",
        "hasNewVariant": has_new_variant,
        "greenNotes": green_notes,
        "questions": questions,
        "colleagueEmail": colleague_email,
        "customerComplaint": customer_complaint,
        "sampleSolution": sample_solution,
    }


# ---------------------------------------------------------------------------
# 3. SPRACHBAUSTEINE PARSERS (Teil 1 pp. 80-85, Teil 2 pp. 86-96)
# ---------------------------------------------------------------------------

def _parse_sb_teil1_block(block_lines: List[StyledLine], page_num: int, sub_idx: int) -> Dict[str, Any]:
    header = block_lines[0].text.strip()
    green_notes = [" ".join(w.text for w in block_lines[0].words if w.is_green)]
    green_notes = [g for g in green_notes if g]
    meta = _extract_variant_meta(header, green_notes)

    title: Optional[str] = None
    body_lines: List[StyledLine] = []
    option_lines: List[StyledLine] = []
    in_options = False

    for ln in block_lines[1:]:
        txt = ln.text.strip()
        if not txt:
            continue
        if not in_options and re.match(r"^a\)\s+", txt):
            in_options = True
        if in_options:
            option_lines.append(ln)
        else:
            if title is None and not re.match(r"^Sehr geehrte", txt) and len(txt) < 70 and not body_lines:
                title = txt
            else:
                body_lines.append(ln)

    raw_text = join_paragraphs_from_lines(body_lines)

    # Extract inline gaps like "46 (e- sicher)" or "49 (b – Außerdem)" and replace with "{{46}}"
    gaps: List[Dict[str, Any]] = []
    gap_pattern = re.compile(r"\b(4[6-9]|5[01])\s*\(\s*([a-kA-KаАеЕсС])\s*[-–—]\s*([^)]+?)\s*\)")

    def repl_gap(m: re.Match) -> str:
        gnum = int(m.group(1))
        glet = normalize_letter(m.group(2)).lower()
        gword = clean_spaces(m.group(3))
        gaps.append({"number": gnum, "correctOption": glet, "correctWord": gword})
        return f"{{{{{gnum}}}}}"

    template_text = gap_pattern.sub(repl_gap, raw_text)

    # Parse option bank a) .. j) (may be 1 or 2 columns!)
    options_map: Dict[str, Dict[str, Any]] = {}
    for ln in option_lines:
        for seg in _split_line_columns(ln, gap_x=30.0):
            m_o = re.match(r"^([a-kA-KаАеЕсС])\)\s*(.+)$", seg.text.strip())
            if m_o:
                oid = normalize_letter(m_o.group(1)).lower()
                rest = m_o.group(2).strip()
                # Strip trailing "- 51" or "– 46" answer hint
                m_hint = re.search(r"\s*[-–—]\s*(4[6-9]|5[01])\s*$", rest)
                word_clean = rest[:m_hint.start()].strip() if m_hint else rest
                # Normalize ALL-CAPS correct word to match casing or title/lower nicely
                options_map[oid] = {"id": oid, "word": word_clean}

    # Ensure option display casing matches the natural word in gap if available
    for g in gaps:
        if g["correctOption"] in options_map:
            options_map[g["correctOption"]]["word"] = g["correctWord"]

    options_list = [options_map[k] for k in sorted(options_map.keys())]
    gaps.sort(key=lambda x: x["number"])

    return {
        "id": f"sb_t1_p{page_num}_{sub_idx}",
        "page": page_num,
        "part": "teil1",
        "header": header,
        "title": title,
        **meta,
        "greenNotes": green_notes,
        "textWithGaps": template_text,
        "gaps": gaps,
        "options": options_list,
    }


def parse_sprachbausteine_teil1(doc: fitz.Document, start_p: int = 80, end_p: int = 85) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    for pno in range(start_p, end_p + 1):
        lines, _ = extract_styled_lines(doc[pno - 1], pno)
        # Some pages (80, 82, 84, 85) contain TWO Sprachbausteine Teil 1 blocks!
        splits = [
            idx for idx, ln in enumerate(lines)
            if re.search(r"Sprachbausteine\s+Teil\s+1", ln.text, re.IGNORECASE)
        ]
        if not splits:
            splits = [0]
        for k, s in enumerate(splits):
            e = splits[k + 1] if (k + 1) < len(splits) else len(lines)
            chunk = lines[s:e]
            if len(chunk) >= 5:
                items.append(_parse_sb_teil1_block(chunk, pno, k + 1))
    return items


def parse_sprachbausteine_teil2(doc: fitz.Document, start_p: int = 86, end_p: int = 96) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    for pno in range(start_p, end_p + 1):
        lines, _ = extract_styled_lines(doc[pno - 1], pno)
        header = lines[0].text.strip()
        green_notes: List[str] = []
        for ln in lines[:4]:
            gw = [w.text for w in ln.words if w.is_green]
            if gw:
                green_notes.append(" ".join(gw))
        meta = _extract_variant_meta(header, green_notes)

        title: Optional[str] = None
        body_lines: List[StyledLine] = []
        q_lines: List[StyledLine] = []
        in_qs = False

        for idx, ln in enumerate(lines[1:], start=1):
            txt = ln.text.strip()
            if not txt:
                continue
            if not in_qs and re.match(r"^52\.\s*a\)", txt):
                in_qs = True
            if in_qs:
                q_lines.append(ln)
            else:
                if idx <= 3 and ln.green_ratio >= 0.45 and not body_lines:
                    if txt not in green_notes:
                        green_notes.append(txt)
                    continue
                if title is None and not re.match(r"^Sehr geehrte", txt) and len(txt) < 85 and not body_lines:
                    title = txt
                else:
                    body_lines.append(ln)

        raw_text = join_paragraphs_from_lines(body_lines)
        inline_answers: Dict[int, Tuple[str, str]] = {}
        gap_pattern = re.compile(r"\b(5[2-7])\s*\(\s*([a-cA-CаАсС])\s*[-–—]\s*([^)]+?)\s*\)")

        def repl_gap(m: re.Match) -> str:
            gnum = int(m.group(1))
            glet = normalize_letter(m.group(2)).lower()
            gphrase = clean_spaces(m.group(3))
            inline_answers[gnum] = (glet, gphrase)
            return f"{{{{{gnum}}}}}"

        template_text = gap_pattern.sub(repl_gap, raw_text)

        # Parse 52..57 MC options (may be 1 or 2 columns!)
        expanded_q_lines: List[StyledLine] = []
        for ln in q_lines:
            expanded_q_lines.extend(_split_line_columns(ln, gap_x=35.0))
        # Sort by left-column first if 2-column, otherwise preserve order
        gaps_mc: List[Dict[str, Any]] = []
        curr_gap: Optional[Dict[str, Any]] = None
        for ln in expanded_q_lines:
            txt = ln.text.strip()
            m_start = re.match(r"^(5[2-7])\.\s*([a-cA-CаАсС])\)\s*(.*)$", txt)
            if m_start:
                if curr_gap:
                    gaps_mc.append(curr_gap)
                gnum = int(m_start.group(1))
                oid = normalize_letter(m_start.group(2)).lower()
                otext, _ = _strip_confidence_tag(m_start.group(3).strip())
                is_corr = (bool(otext) and ln.yellow_ratio >= 0.35) or (gnum in inline_answers and inline_answers[gnum][0] == oid)
                curr_gap = {
                    "number": gnum,
                    "options": [{"id": oid, "text": otext or "(—)", "isCorrect": is_corr}],
                }
                continue
            m_opt = re.match(r"^([a-cA-CаАсС])\)\s*(.*)$", txt)
            if m_opt and curr_gap is not None:
                oid = normalize_letter(m_opt.group(1)).lower()
                otext, _ = _strip_confidence_tag(m_opt.group(2).strip())
                gnum = curr_gap["number"]
                is_corr = (bool(otext) and ln.yellow_ratio >= 0.35) or (gnum in inline_answers and inline_answers[gnum][0] == oid)
                curr_gap["options"].append({"id": oid, "text": otext or "(—)", "isCorrect": is_corr})
        if curr_gap:
            gaps_mc.append(curr_gap)

        # Ensure exact single correct option synced with inline_answers if yellow missed anything
        for g in gaps_mc:
            if not any(o["isCorrect"] for o in g["options"]) and g["number"] in inline_answers:
                ans_id = inline_answers[g["number"]][0]
                for o in g["options"]:
                    o["isCorrect"] = (o["id"] == ans_id)

        gaps_mc.sort(key=lambda x: x["number"])

        items.append({
            "id": f"sb_t2_p{pno}",
            "page": pno,
            "part": "teil2",
            "header": header,
            "title": title,
            **meta,
            "greenNotes": green_notes,
            "textWithGaps": template_text,
            "gaps": gaps_mc,
        })
    return items


# ---------------------------------------------------------------------------
# 4. SCHREIBEN (Forumsbeitrag pp. 98-106 + p. 4 example)
# ---------------------------------------------------------------------------

def parse_forumsbeitrag(doc: fitz.Document, start_p: int = 98, end_p: int = 106) -> Dict[str, Any]:
    """Extract unique Forumsbeitrag prompts from the exam tables on pp. 98-106."""
    topics_seen: Dict[str, Dict[str, Any]] = {}
    raw_entries: List[Dict[str, Any]] = []

    for pno in range(start_p, end_p + 1):
        page = doc[pno - 1]
        # Use PyMuPDF's built-in find_tables() for clean column extraction!
        tabs = page.find_tables()
        if tabs and tabs.tables:
            for tab in tabs.tables:
                for row in tab.extract():
                    if not row or len(row) < 3:
                        continue
                    exam_code = clean_spaces((row[0] or "").replace("\n", " "))
                    if re.search(r"Prüfung|№", exam_code):
                        continue
                    for col_idx in (1, 2):
                        if col_idx >= len(row) or not row[col_idx]:
                            continue
                        cell = row[col_idx].strip()
                        if not cell or len(cell) < 25 or re.fullmatch(r"[-–—\s]+", cell):
                            continue
                        # Join soft hyphenated lines inside cell
                        cell_lines = [ln.strip() for ln in cell.splitlines() if ln.strip() and not re.fullmatch(r"[-–—]{4,}", ln.strip())]
                        full_cell = join_lines_dehyphenate(cell_lines)
                        # Extract title if "Thema: '...'" is present
                        m_th = re.match(r'^Thema\s*:\s*["„]([^"“”]+)["“”]?\s*(.*)$', full_cell)
                        if m_th:
                            title = m_th.group(1).strip()
                            prompt = m_th.group(2).strip() or full_cell
                        else:
                            title = cell_lines[0][:65].strip(' :"„“')
                            prompt = full_cell
                        if len(prompt) < 25:
                            continue
                        norm_key = re.sub(r"[^a-zäöüß0-9]+", "", title.lower())[:30]
                        if norm_key not in topics_seen:
                            entry = {
                                "id": f"forum_{len(raw_entries) + 1}",
                                "page": pno,
                                "examCodes": [exam_code] if exam_code else [],
                                "title": title,
                                "prompt": prompt,
                                "pairedBeschwerde": clean_spaces((row[3] or "").replace("\n", " ")) if len(row) > 3 else None,
                            }
                            topics_seen[norm_key] = entry
                            raw_entries.append(entry)
                        else:
                            if exam_code and exam_code not in topics_seen[norm_key]["examCodes"]:
                                topics_seen[norm_key]["examCodes"].append(exam_code)
                            # Keep longer/richer prompt description
                            if len(prompt) > len(topics_seen[norm_key]["prompt"]):
                                topics_seen[norm_key]["prompt"] = prompt

    # Extract sample Forumsbeitrag from page 4
    p4_text = doc[3].get_text("text")
    m_sample = re.search(r"(Liebe Kolleginnen und Kollegen,.*?Ваше имя\.)", p4_text, re.DOTALL)
    sample_text = join_lines_dehyphenate([ln.strip() for ln in m_sample.group(1).splitlines() if ln.strip()]) if m_sample else ""

    return {
        "forumsbeitrag": raw_entries,
        "sampleForumsbeitrag": sample_text,
        "checklist": [
            {"id": "anrede", "label": "Anrede (einheitlich: Siezen ODER Duzen!)", "hint": "Liebe Kolleginnen und Kollegen, / Hallo zusammen,"},
            {"id": "einleitung", "label": "Einleitung & Thema nennen", "hint": "Ich habe gehört / gelesen, dass unsere Firma plant, ..."},
            {"id": "meinung", "label": "Eigene Meinung klar formulieren", "hint": "Meiner Meinung nach ... / Ich bin dafür / dagegen, weil ..."},
            {"id": "vorteil", "label": "Mindestens 1 Vorteil (+ eigene Erfahrung)", "hint": "Einerseits ... / Ein Vorteil ist, dass ..."},
            {"id": "nachteil", "label": "Mindestens 1 Nachteil / Gegenargument", "hint": "Andererseits ... / Dagegen spricht allerdings, dass ..."},
            {"id": "vorschlag", "label": "Konkreter Vorschlag / Kompromiss", "hint": "Deshalb schlage ich vor, dass ... / Man könnte eine Testphase einführen."},
            {"id": "schluss", "label": "Schlusssatz & Grußformel", "hint": "Was denken Sie darüber? / Mit freundlichen Grüßen"},
        ],
    }


# ---------------------------------------------------------------------------
# 5. HÖREN & HÖREN UND SCHREIBEN (Telefonnotiz pp. 107-117, Hören T1-4 pp. 119-179)
# ---------------------------------------------------------------------------

def parse_telefonnotiz(doc: fitz.Document, start_p: int = 107, end_p: int = 117) -> List[Dict[str, Any]]:
    """Parse Hören und Schreiben (Telefonnotiz) pp. 107-117 with cyan categories & green variants."""
    results: List[Dict[str, Any]] = []
    for pno in range(start_p, end_p + 1):
        lines, _ = extract_styled_lines(doc[pno - 1], pno)
        # Find main Telefonnotiz headers on page (page 115 has 2!)
        header_idxs = [
            i for i, ln in enumerate(lines)
            if re.search(r"^Telefonnotiz\s*\(", ln.text, re.IGNORECASE)
        ]
        if not header_idxs:
            header_idxs = [0]

        for hi_pos, h_idx in enumerate(header_idxs):
            end_idx = header_idxs[hi_pos + 1] if (hi_pos + 1) < len(header_idxs) else len(lines)
            chunk = lines[h_idx:end_idx]
            header = chunk[0].text.strip()
            m_topic = re.search(r"\)\s*\(([^)]+)\)", header)
            topic = m_topic.group(1).strip() if m_topic else header

            # Split into variants inside this Telefonnotiz (each variant ends with "Zu erledigen:")
            variants: List[Dict[str, Any]] = []
            curr: Dict[str, Any] = {
                "variantLabel": None,
                "isNewVariant": False,
                "audioUrl": None,
                "transcriptLines": [],
                "category": None,
                "name": "",
                "phone": "",
                "infoBullets": [],
                "todo": "",
            }
            state = "transcript"  # transcript -> note_fields

            def flush_variant():
                nonlocal curr
                if curr["transcriptLines"] or curr["name"] or curr["infoBullets"]:
                    variants.append({
                        "variantLabel": curr["variantLabel"],
                        "isNewVariant": curr["isNewVariant"],
                        "audioUrl": curr["audioUrl"],
                        "transcript": join_lines_dehyphenate(curr["transcriptLines"]),
                        "solution": {
                            "category": curr["category"] or "Sonstiges",
                            "name": curr["name"].strip(),
                            "phone": curr["phone"].strip(),
                            "weitereInformationen": curr["infoBullets"],
                            "zuErledigen": curr["todo"].strip(),
                        },
                    })
                curr = {
                    "variantLabel": None,
                    "isNewVariant": False,
                    "audioUrl": None,
                    "transcriptLines": [],
                    "category": None,
                    "name": "",
                    "phone": "",
                    "infoBullets": [],
                    "todo": "",
                }

            for ln in chunk[1:]:
                txt = ln.text.strip()
                if not txt:
                    continue
                # Audio Telegram link
                m_url = re.search(r"(https?://\S+)", txt)
                if m_url and ("Ссылка" in txt or "telegram" in txt):
                    curr["audioUrl"] = m_url.group(1)
                    continue
                if re.match(r"^\(\s*звуковая дорожка", txt, re.IGNORECASE):
                    continue

                # Green variant banner (start new variant if we already finished note_fields!)
                if ln.green_ratio >= 0.45 and not re.match(r"^(Name:|Telefonnummer:|Zu erledigen:)", txt):
                    if state == "note_fields" and (curr["name"] or curr["todo"] or curr["infoBullets"]):
                        flush_variant()
                        state = "transcript"
                    if curr["variantLabel"]:
                        curr["variantLabel"] += " / " + txt
                    else:
                        curr["variantLabel"] = txt
                    if re.search(r"нов|номер от|вариант от", txt, re.IGNORECASE):
                        curr["isNewVariant"] = True
                    continue

                # Cyan-highlighted category ("Angebot", "Beschwerde", "Buchung")
                if ln.cyan_ratio >= 0.5 or re.fullmatch(r"(Angebot|Beschwerde|Buchung|Bestellung|Anfrage)", txt, re.IGNORECASE):
                    state = "note_fields"
                    curr["category"] = txt
                    continue

                if re.match(r"^Name\s*:", txt, re.IGNORECASE):
                    state = "note_fields"
                    curr["name"] = re.sub(r"^Name\s*:\s*", "", txt, flags=re.IGNORECASE).strip()
                    continue
                if re.match(r"^Telefon(?:nummer)?\s*:", txt, re.IGNORECASE):
                    state = "note_fields"
                    curr["phone"] = re.sub(r"^Telefon(?:nummer)?\s*:\s*", "", txt, flags=re.IGNORECASE).strip()
                    continue
                if re.match(r"^Weitere[n]?\s+Informationen\s*:", txt, re.IGNORECASE):
                    state = "note_fields"
                    continue
                if re.match(r"^Zu\s+erledigen\s*:", txt, re.IGNORECASE):
                    state = "note_fields"
                    curr["todo"] = re.sub(r"^Zu\s+erledigen\s*:\s*", "", txt, flags=re.IGNORECASE).strip()
                    continue

                if state == "note_fields":
                    if curr["todo"]:
                        curr["todo"] = join_lines_dehyphenate([curr["todo"], txt])
                    elif txt.startswith(("•", "-", "–")):
                        curr["infoBullets"].append(txt.lstrip("•-– ").strip())
                    elif curr["infoBullets"]:
                        curr["infoBullets"][-1] = join_lines_dehyphenate([curr["infoBullets"][-1], txt])
                    else:
                        curr["infoBullets"].append(txt)
                else:
                    curr["transcriptLines"].append(txt)

            flush_variant()
            if variants:
                results.append({
                    "id": f"notiz_p{pno}_{hi_pos + 1}",
                    "page": pno,
                    "header": header,
                    "topic": topic,
                    "hasNewVariant": any(v["isNewVariant"] for v in variants),
                    "variants": variants,
                })
    return results


def _group_pages_by_header(doc: fitz.Document, start_p: int, end_p: int, pattern: str) -> List[Tuple[int, int]]:
    """Group consecutive pages into variants whenever a page's top lines match pattern."""
    starts: List[int] = []
    for pno in range(start_p, end_p + 1):
        lines, _ = extract_styled_lines(doc[pno - 1], pno)
        top = " ".join(ln.text for ln in lines[:3])
        if re.search(pattern, top, re.IGNORECASE):
            starts.append(pno)
    if not starts or starts[0] != start_p:
        starts.insert(0, start_p)
    ranges: List[Tuple[int, int]] = []
    for k, s in enumerate(starts):
        e = (starts[k + 1] - 1) if (k + 1) < len(starts) else end_p
        ranges.append((s, e))
    return ranges


def parse_hoeren_teil1(doc: fitz.Document, start_p: int = 119, end_p: int = 136) -> List[Dict[str, Any]]:
    """Hören Teil 1 (pp. 119-136): 3 dialogues per variant (22-23, 24-25, 26-27), each Richtig/Falsch + MC."""
    ranges = _group_pages_by_header(doc, start_p, end_p, r"Hören\s+Teil\s+1")
    variants: List[Dict[str, Any]] = []
    for sp, ep in ranges:
        all_lines: List[StyledLine] = []
        for pno in range(sp, ep + 1):
            pl, _ = extract_styled_lines(doc[pno - 1], pno)
            all_lines.extend(pl)
        header = all_lines[0].text.strip()
        green_notes = [" ".join(w.text for w in ln.words if w.is_green) for ln in all_lines[:4] if ln.has_green]
        meta = _extract_variant_meta(header, green_notes)

        # Split by "Nummer 22 und 23", "Nummer 24 und 25", "Nummer 26 und 27"
        num_idxs = [i for i, ln in enumerate(all_lines) if re.match(r"^Nummer\s+2[2-7]", ln.text, re.IGNORECASE)]
        dialogues: List[Dict[str, Any]] = []
        audio_url = None
        for ln in all_lines[:5]:
            m_u = re.search(r"(https?://\S+)", ln.text)
            if m_u:
                audio_url = m_u.group(1)

        for k, n_idx in enumerate(num_idxs):
            n_end = num_idxs[k + 1] if (k + 1) < len(num_idxs) else len(all_lines)
            chunk = all_lines[n_idx:n_end]
            d_label = chunk[0].text.strip()
            t_lines: List[StyledLine] = []
            q_lines: List[StyledLine] = []
            in_q = False
            for ln in chunk[1:]:
                txt = ln.text.strip()
                if re.search(r"https?://|звуковая дорожка", txt, re.IGNORECASE):
                    continue
                if not in_q and re.match(r"^2[2-7]\.\s+", txt):
                    in_q = True
                if in_q:
                    q_lines.append(ln)
                else:
                    t_lines.append(ln)
            dialogues.append({
                "label": d_label,
                "transcript": join_paragraphs_from_lines(t_lines, gap_threshold=14.0),
                "questions": parse_questions_from_lines(q_lines),
            })

        variants.append({
            "id": f"hoeren_t1_p{sp}",
            "pages": [sp, ep],
            "part": "teil1",
            "header": header,
            **meta,
            "audioUrl": audio_url,
            "greenNotes": green_notes,
            "dialogues": dialogues,
        })
    return variants


def parse_hoeren_teil2(doc: fitz.Document, start_p: int = 137, end_p: int = 150) -> List[Dict[str, Any]]:
    """Hören Teil 2 (pp. 137-150): 4 dialogues (Nummer 28-31) matched to statements a)-f)."""
    ranges = _group_pages_by_header(doc, start_p, end_p, r"Hören\s+Teil\s+2")
    variants: List[Dict[str, Any]] = []
    for sp, ep in ranges:
        all_lines: List[StyledLine] = []
        for pno in range(sp, ep + 1):
            pl, _ = extract_styled_lines(doc[pno - 1], pno)
            all_lines.extend(pl)
        header = all_lines[0].text.strip()
        green_notes = [" ".join(w.text for w in ln.words if w.is_green) for ln in all_lines[:4] if ln.has_green]
        meta = _extract_variant_meta(header, green_notes)
        audio_url = None
        for ln in all_lines[:5]:
            m_u = re.search(r"(https?://\S+)", ln.text)
            if m_u:
                audio_url = m_u.group(1)

        # Parse primary answer key (28..31) & statements a)..f) BEFORE "Nummer 28"
        first_num_idx = next((i for i, ln in enumerate(all_lines) if re.match(r"^Nummer\s+28\b", ln.text, re.IGNORECASE)), len(all_lines))
        answer_key: Dict[str, str] = {}
        options: List[Dict[str, Any]] = []
        for ln in all_lines[1:first_num_idx]:
            txt = ln.text.strip()
            m_k = re.match(r"^(2[89]|3[01])\s*[.\u2026\-–—]+\s*\(?([a-fA-FаАеЕсС])\)?", txt)
            if m_k:
                answer_key[m_k.group(1)] = normalize_letter(m_k.group(2)).lower()
                continue
            m_o = re.match(r"^([a-fA-FаАеЕсС])\)\s*(.+)$", txt)
            if m_o:
                oid = normalize_letter(m_o.group(1)).lower()
                options.append({"id": oid, "text": m_o.group(2).strip()})
            elif options and not re.search(r"https?://|звуковая дорожка", txt, re.IGNORECASE):
                options[-1]["text"] = join_lines_dehyphenate([options[-1]["text"], txt])

        # Parse 4 dialogues (Nummer 28..31)
        num_idxs = [i for i, ln in enumerate(all_lines) if re.match(r"^Nummer\s+(2[89]|3[01])\b", ln.text, re.IGNORECASE)]
        dialogues: List[Dict[str, Any]] = []
        for k, n_idx in enumerate(num_idxs):
            n_end = num_idxs[k + 1] if (k + 1) < len(num_idxs) else len(all_lines)
            chunk = all_lines[n_idx:n_end]
            m_n = re.search(r"(2[89]|3[01])", chunk[0].text)
            d_num = int(m_n.group(1)) if m_n else (28 + k)
            t_lines: List[StyledLine] = []
            for ln in chunk[1:]:
                txt = ln.text.strip()
                # Stop collecting dialogue text when reaching repeated answer or green alt-answers block
                if re.match(r"^[a-fA-FаАеЕсС]\)\s+", txt) and ln.yellow_ratio >= 0.4:
                    break
                if ln.green_ratio >= 0.5 and re.search(r"вариант ответов|второй вариант", txt, re.IGNORECASE):
                    break
                if re.search(r"https?://|звуковая дорожка", txt, re.IGNORECASE):
                    continue
                t_lines.append(ln)
            dialogues.append({
                "number": d_num,
                "correctOption": answer_key.get(str(d_num)),
                "transcript": join_paragraphs_from_lines(t_lines, gap_threshold=14.0),
            })

        variants.append({
            "id": f"hoeren_t2_p{sp}",
            "pages": [sp, ep],
            "part": "teil2",
            "header": header,
            **meta,
            "audioUrl": audio_url,
            "greenNotes": green_notes,
            "options": options,
            "dialogues": dialogues,
        })
    return variants


def parse_hoeren_teil3(doc: fitz.Document, start_p: int = 151, end_p: int = 165) -> List[Dict[str, Any]]:
    """Hören Teil 3 (pp. 151-165): Meeting/presentation transcript + 4 MC questions (32-35)."""
    # Group by pages that start a new transcript (contain "Ссылка на запись" or "Hören Teil 3" with transcript)
    starts: List[int] = []
    for pno in range(start_p, end_p + 1):
        lines, _ = extract_styled_lines(doc[pno - 1], pno)
        top = " ".join(ln.text for ln in lines[:4])
        if "Ссылка на запись" in top or re.search(r"Другой вариант аудио", top) and "32." not in top:
            starts.append(pno)
    if not starts or starts[0] != start_p:
        starts.insert(0, start_p)

    variants: List[Dict[str, Any]] = []
    for k, sp in enumerate(starts):
        ep = (starts[k + 1] - 1) if (k + 1) < len(starts) else end_p
        all_lines: List[StyledLine] = []
        for pno in range(sp, ep + 1):
            pl, _ = extract_styled_lines(doc[pno - 1], pno)
            all_lines.extend(pl)
        header = all_lines[0].text.strip()
        green_notes = [" ".join(w.text for w in ln.words if w.is_green) for ln in all_lines[:5] if ln.has_green]
        meta = _extract_variant_meta(header, green_notes)

        topic = None
        audio_url = None
        t_lines: List[StyledLine] = []
        q_lines: List[StyledLine] = []
        in_q = False

        for ln in all_lines[1:]:
            txt = ln.text.strip()
            if not txt:
                continue
            m_u = re.search(r"(https?://\S+)", txt)
            if m_u:
                audio_url = m_u.group(1)
                continue
            if re.match(r"^\(\s*звуковая дорожка", txt, re.IGNORECASE):
                continue
            if re.match(r"^Nummer\s+32", txt, re.IGNORECASE):
                if topic is None:
                    topic = re.sub(r"^Nummer\s+32\s*[-–]\s*35\s*", "", txt).strip()
                    topic, _ = _strip_confidence_tag(topic)
                continue
            if re.match(r"^(Hören\s+Teil\s+3|Другой вариант аудио)", txt, re.IGNORECASE):
                continue
            if not in_q and re.match(r"^32\.\s+", txt):
                in_q = True
            if in_q:
                q_lines.append(ln)
            else:
                if ln.green_ratio >= 0.5 and not t_lines:
                    continue
                t_lines.append(ln)

        questions = parse_questions_from_lines(q_lines)
        variants.append({
            "id": f"hoeren_t3_p{sp}",
            "pages": [sp, ep],
            "part": "teil3",
            "header": header,
            "topic": topic or header,
            **meta,
            "audioUrl": audio_url,
            "greenNotes": green_notes,
            "transcript": join_paragraphs_from_lines(t_lines, gap_threshold=14.0),
            "questions": questions,
        })
    return variants


def parse_hoeren_teil4(doc: fitz.Document, start_p: int = 166, end_p: int = 179) -> List[Dict[str, Any]]:
    """Hören Teil 4 (pp. 166-179): 5 voicemail messages (Nummer 36-40) + MC questions."""
    ranges = _group_pages_by_header(doc, start_p, end_p, r"Hören\s+Teil\s+4")
    variants: List[Dict[str, Any]] = []
    for sp, ep in ranges:
        all_lines: List[StyledLine] = []
        for pno in range(sp, ep + 1):
            pl, _ = extract_styled_lines(doc[pno - 1], pno)
            all_lines.extend(pl)
        header = all_lines[0].text.strip()
        green_notes = [" ".join(w.text for w in ln.words if w.is_green) for ln in all_lines[:4] if ln.has_green]
        meta = _extract_variant_meta(header, green_notes)
        audio_url = None
        for ln in all_lines[:5]:
            m_u = re.search(r"(https?://\S+)", ln.text)
            if m_u:
                audio_url = m_u.group(1)

        # Check if messages have "Nummer 36..40" headers (standard) or direct 36..40 questions (p. 177)
        num_idxs = [i for i, ln in enumerate(all_lines) if re.match(r"^Nummer\s+(3[6-9]|40)\b", ln.text, re.IGNORECASE)]
        messages: List[Dict[str, Any]] = []
        if num_idxs:
            for k, n_idx in enumerate(num_idxs):
                n_end = num_idxs[k + 1] if (k + 1) < len(num_idxs) else len(all_lines)
                chunk = all_lines[n_idx:n_end]
                caller_label = chunk[0].text.strip()
                t_lines: List[StyledLine] = []
                q_lines: List[StyledLine] = []
                in_q = False
                for ln in chunk[1:]:
                    txt = ln.text.strip()
                    if re.search(r"https?://|звуковая дорожка", txt, re.IGNORECASE):
                        continue
                    if not in_q and re.match(r"^(3[6-9]|40)\.\s+", txt):
                        in_q = True
                    if in_q:
                        q_lines.append(ln)
                    else:
                        t_lines.append(ln)
                messages.append({
                    "label": caller_label,
                    "transcript": join_lines_dehyphenate([ln.text for ln in t_lines]),
                    "questions": parse_questions_from_lines(q_lines),
                })
        else:
            # Direct questions page (e.g. p. 177 without transcripts)
            qs = parse_questions_from_lines(all_lines[1:])
            for q in qs:
                messages.append({
                    "label": f"Nummer {q['number']}",
                    "transcript": "",
                    "questions": [q],
                })

        variants.append({
            "id": f"hoeren_t4_p{sp}",
            "pages": [sp, ep],
            "part": "teil4",
            "header": header,
            **meta,
            "audioUrl": audio_url,
            "greenNotes": green_notes,
            "messages": messages,
        })
    return variants


# ---------------------------------------------------------------------------
# 6. SPRECHEN PARSER (Teile 1-3, pp. 181-201)
# ---------------------------------------------------------------------------

def parse_sprechen(doc: fitz.Document) -> Dict[str, Any]:
    # Teil 1A: 8 official presentation topics on p. 181
    p181_lines, _ = extract_styled_lines(doc[180], 181)
    teil1_topics: List[Dict[str, Any]] = []
    curr_t1: Optional[Dict[str, Any]] = None
    for ln in p181_lines:
        txt = ln.text.strip()
        if re.match(r"^Teil\s+1?I?B\b", txt):
            break
        m_t = re.match(r"^([1-8])\.\s*(.*)$", txt)
        if m_t:
            if curr_t1:
                curr_t1["prompt"] = join_lines_dehyphenate(curr_t1.pop("_lines"))
                teil1_topics.append(curr_t1)
            curr_t1 = {"number": int(m_t.group(1)), "prompt": "", "_lines": [m_t.group(2).strip()] if m_t.group(2).strip() else []}
        elif curr_t1 is not None:
            curr_t1["_lines"].append(txt)
    if curr_t1:
        curr_t1["prompt"] = join_lines_dehyphenate(curr_t1.pop("_lines"))
        teil1_topics.append(curr_t1)

    # Teil 2: Colleague Smalltalk topics on pp. 183-188
    teil2_lines: List[str] = []
    for pno in range(183, 189):
        pl, _ = extract_styled_lines(doc[pno - 1], pno)
        for ln in pl:
            txt = ln.text.strip()
            if re.search(r"https?://", txt):
                continue
            teil2_lines.append(txt)

    teil2_topics: List[Dict[str, Any]] = []
    curr_t2: Optional[Dict[str, Any]] = None
    for txt in teil2_lines:
        m_t2 = re.match(r"^(\d{1,3})\.\s*[•\-]?\s*(.+)$", txt)
        if m_t2:
            if curr_t2:
                raw_full = join_lines_dehyphenate(curr_t2.pop("_lines"))
                m_ru = re.search(r"\(([А-Яа-яЁё][^)]+)\)", raw_full)
                ru = m_ru.group(1).strip() if m_ru else None
                de = re.sub(r"\s*\([А-Яа-яЁё][^)]+\)", "", raw_full).strip()
                curr_t2["promptDe"] = de
                curr_t2["hintRu"] = ru
                teil2_topics.append(curr_t2)
            curr_t2 = {"number": int(m_t2.group(1)), "_lines": [m_t2.group(2).strip()]}
        elif curr_t2 is not None:
            curr_t2["_lines"].append(txt)
    if curr_t2:
        raw_full = join_lines_dehyphenate(curr_t2.pop("_lines"))
        m_ru = re.search(r"\(([А-Яа-яЁё][^)]+)\)", raw_full)
        ru = m_ru.group(1).strip() if m_ru else None
        de = re.sub(r"\s*\([А-Яа-яЁё][^)]+\)", "", raw_full).strip()
        curr_t2["promptDe"] = de
        curr_t2["hintRu"] = ru
        teil2_topics.append(curr_t2)

    # Teil 3: Workplace situations on pp. 189-201
    teil3_lines: List[str] = []
    for pno in range(189, 202):
        pl, _ = extract_styled_lines(doc[pno - 1], pno)
        for ln in pl:
            txt = ln.text.strip()
            if re.search(r"https?://|Возможные темы|Sprechen Teil 3", txt) or re.fullmatch(r"_{4,}", txt):
                continue
            teil3_lines.append(txt)

    teil3_situations: List[Dict[str, Any]] = []
    curr_s: Optional[Dict[str, Any]] = None
    in_stichpunkte = False

    def flush_s():
        nonlocal curr_s
        if curr_s:
            curr_s["description"] = join_lines_dehyphenate(curr_s.pop("_desc_lines"))
            # Strip leading "Beschreibung:" if present
            curr_s["description"] = re.sub(r"^Beschreibung\s*:\s*", "", curr_s["description"]).strip()
            teil3_situations.append(curr_s)
            curr_s = None

    for txt in teil3_lines:
        m_sit = re.match(r"^Situation\s+(\d+)\s*(.*)$", txt, re.IGNORECASE)
        if m_sit:
            flush_s()
            in_stichpunkte = False
            rest = m_sit.group(2).strip()
            curr_s = {
                "number": int(m_sit.group(1)),
                "description": "",
                "_desc_lines": [rest] if rest else [],
                "stichpunkte": [],
            }
            continue
        if curr_s is None:
            continue
        if re.match(r"^Stichpunkte\s*:?", txt, re.IGNORECASE):
            in_stichpunkte = True
            rest = re.sub(r"^Stichpunkte\s*:?\s*", "", txt, flags=re.IGNORECASE).strip()
            if rest:
                curr_s["stichpunkte"].append(rest)
            continue
        if in_stichpunkte:
            m_sp = re.match(r"^(\d+[\.\)]|[•\-])\s*(.+)$", txt)
            if m_sp:
                curr_s["stichpunkte"].append(m_sp.group(2).strip())
            elif curr_s["stichpunkte"]:
                curr_s["stichpunkte"][-1] = join_lines_dehyphenate([curr_s["stichpunkte"][-1], txt])
            else:
                curr_s["stichpunkte"].append(txt)
        else:
            curr_s["_desc_lines"].append(txt)
    flush_s()

    return {
        "teil1": {
            "title": "Teil 1A — Über ein Thema sprechen (ca. 2 Min., ohne Vorbereitung)",
            "durationSeconds": 120,
            "topics": teil1_topics,
        },
        "teil2": {
            "title": "Teil 2 — Mit Kolleginnen und Kollegen sprechen (ca. 3 Min.)",
            "durationSeconds": 180,
            "topics": teil2_topics,
        },
        "teil3": {
            "title": "Teil 3 — Lösungswege diskutieren (ca. 4 Min.)",
            "durationSeconds": 240,
            "situations": teil3_situations,
        },
    }


# ---------------------------------------------------------------------------
# 7. REDEMITTEL LIBRARY (from PDF pp. 4, 78-79, 205-210 + B2 Sprechen essentials)
# ---------------------------------------------------------------------------

def build_redemittel_library() -> List[Dict[str, Any]]:
    """Curated, bilingual (DE + RU) B2 Redemittel directly sourced from dtb_b2.pdf pp. 4, 78-79, 205-210."""
    return [
        # Beschwerde (pp. 78-79, 205-206)
        {"id": "rm_b1", "category": "Beschwerde", "subcategory": "Anrede & Dank", "de": "Sehr geehrte Frau [Name], / Sehr geehrter Herr [Name],", "ru": "Уважаемая г-жа [Фамилия], / Уважаемый г-н [Фамилия],", "sourcePage": 205},
        {"id": "rm_b2", "category": "Beschwerde", "subcategory": "Anrede & Dank", "de": "vielen Dank für Ihre Nachricht, in der Sie uns über Probleme mit unserem Service / der Lieferung / dem Gerät informiert haben.", "ru": "благодарим вас за сообщение о проблемах с нашим сервисом / доставкой / устройством.", "sourcePage": 205},
        {"id": "rm_b3", "category": "Beschwerde", "subcategory": "Anrede & Dank", "de": "vielen Dank, dass Sie uns sofort kontaktiert und auf die Mängel hingewiesen haben.", "ru": "большое спасибо, что сразу связались с нами и указали на недостатки.", "sourcePage": 78},
        {"id": "rm_b4", "category": "Beschwerde", "subcategory": "Entschuldigung", "de": "Wir bedauern die entstandenen Unannehmlichkeiten sehr und bitten Sie um Entschuldigung.", "ru": "Мы глубоко сожалеем о причинённых неудобствах и приносим свои извинения.", "sourcePage": 205},
        {"id": "rm_b5", "category": "Beschwerde", "subcategory": "Entschuldigung", "de": "Es tut uns sehr leid, dass Sie mit unserem Service / Ihrer Bestellung nicht zufrieden sind.", "ru": "Нам очень жаль, что вы недовольны нашим сервисом / вашим заказом.", "sourcePage": 78},
        {"id": "rm_b6", "category": "Beschwerde", "subcategory": "Entschuldigung", "de": "Wir bedauern, dass es zu dieser Situation gekommen ist. (Wenn Verantwortung unklar)", "ru": "Мы сожалеем, что сложилась такая ситуация (если вина компании неясна).", "sourcePage": 205},
        {"id": "rm_b7", "category": "Beschwerde", "subcategory": "Erklärung", "de": "Nach interner Prüfung wurde festgestellt, dass es aufgrund von personellen Engpässen / unvorhergesehenen Lieferschwierigkeiten zu diesem Vorfall gekommen ist.", "ru": "По результатам внутренней проверки установлено, что ситуация возникла из-за нехватки персонала / непредвиденных трудностей с поставкой.", "sourcePage": 205},
        {"id": "rm_b8", "category": "Beschwerde", "subcategory": "Erklärung", "de": "Lassen Sie mich bitte kurz erklären, was genau passiert ist: Der Grund für das aufgetretene Problem ist der folgende...", "ru": "Позвольте кратко объяснить, что именно произошло: причина проблемы следующая...", "sourcePage": 78},
        {"id": "rm_b9", "category": "Beschwerde", "subcategory": "Verständnis & Lösung", "de": "Darüber hinaus verstehen wir, wie wichtig eine schnelle Lösung für Ihr Unternehmen ist.", "ru": "Кроме того, мы понимаем, насколько важно быстрое решение для вашей компании.", "sourcePage": 205},
        {"id": "rm_b10", "category": "Beschwerde", "subcategory": "Verständnis & Lösung", "de": "Wir möchten Ihnen versichern, dass sich eine vergleichbare Situation in Zukunft nicht wiederholen wird.", "ru": "Мы хотим заверить вас, что подобная ситуация в будущем не повторится.", "sourcePage": 79},
        {"id": "rm_b11", "category": "Beschwerde", "subcategory": "Verständnis & Lösung", "de": "Gern schicken wir am [Datum] um [Uhrzeit] Uhr einen Mitarbeiter zu Ihnen, der sich um die Angelegenheit kümmert. Bitte bestätigen Sie den Termin.", "ru": "Мы с радостью направим к вам сотрудника [дата] в [время], который займётся вопросом. Пожалуйста, подтвердите время.", "sourcePage": 78},
        {"id": "rm_b12", "category": "Beschwerde", "subcategory": "Verständnis & Lösung", "de": "Selbstverständlich übernehmen wir die Kosten für die entstandenen Schäden / den Versand.", "ru": "Разумеется, мы берём на себя расходы за причинённый ущерб / доставку.", "sourcePage": 79},
        {"id": "rm_b13", "category": "Beschwerde", "subcategory": "Entgegenkommen (nur wenn Chef erlaubt!)", "de": "Als Zeichen unseres Entgegenkommens bieten wir Ihnen einen Rabatt von [X]% auf Ihre nächste Rechnung an.", "ru": "В знак доброй воли предлагаем вам скидку [X]% на следующий счёт (ТОЛЬКО если упомянул шеф!).", "sourcePage": 206},
        {"id": "rm_b14", "category": "Beschwerde", "subcategory": "Schluss", "de": "Abschließend danken wir Ihnen für Ihr Verständnis und hoffen auf eine weiterhin gute Zusammenarbeit. Für Rückfragen stehen wir Ihnen jederzeit gerne zur Verfügung.", "ru": "В заключение благодарим за понимание и надеемся на дальнейшее сотрудничество. По всем вопросам мы всегда в вашем распоряжении.", "sourcePage": 206},

        # Forumsbeitrag (pp. 4, 209-210)
        {"id": "rm_f1", "category": "Forumsbeitrag", "subcategory": "Anrede", "de": "Liebe Kolleginnen und Kollegen, (Siezen) / Hallo zusammen, (Duzen — Stil nicht mischen!)", "ru": "Дорогие коллеги (на «Вы») / Привет всем (на «ты» — не смешивать стили!).", "sourcePage": 209},
        {"id": "rm_f2", "category": "Forumsbeitrag", "subcategory": "Einleitung", "de": "Ich habe mitbekommen, dass unsere Firma plant, [Thema]. Dazu möchte ich gerne Stellung nehmen.", "ru": "Я узнал(а), что наша компания планирует [тема]. Я хотел(а) бы высказаться по этому поводу.", "sourcePage": 209},
        {"id": "rm_f3", "category": "Forumsbeitrag", "subcategory": "Einleitung", "de": "Wie wir alle wissen, möchte unsere Geschäftsleitung [Thema]. Auch ich möchte heute meine Meinung dazu äußern.", "ru": "Как всем известно, руководство хочет [тема]. Я тоже хочу сегодня высказать своё мнение.", "sourcePage": 209},
        {"id": "rm_f4", "category": "Forumsbeitrag", "subcategory": "Eigene Meinung", "de": "Meiner Meinung nach ist dieser Vorschlag sinnvoll / problematisch, weil ...", "ru": "По моему мнению, это предложение разумно / проблематично, потому что...", "sourcePage": 209},
        {"id": "rm_f5", "category": "Forumsbeitrag", "subcategory": "Eigene Meinung", "de": "Ich bin geteilter Meinung: Einerseits ..., andererseits ...", "ru": "У меня двоякое мнение: с одной стороны..., с другой стороны...", "sourcePage": 209},
        {"id": "rm_f6", "category": "Forumsbeitrag", "subcategory": "Pro (Vorteile)", "de": "Einerseits hat diese Idee einige Vorteile. Ein weiterer Vorteil ist, dass ...", "ru": "С одной стороны, у этой идеи есть преимущества. Ещё один плюс в том, что...", "sourcePage": 209},
        {"id": "rm_f7", "category": "Forumsbeitrag", "subcategory": "Pro (Eigene Erfahrung)", "de": "Aus eigener Erfahrung weiß ich, dass ... / In meinem früheren Unternehmen war es so, dass ...", "ru": "Из собственного опыта я знаю, что... / На моей прошлой работе было так, что...", "sourcePage": 209},
        {"id": "rm_f8", "category": "Forumsbeitrag", "subcategory": "Contra (Nachteile)", "de": "Andererseits gibt es auch Nachteile. Dagegen spricht allerdings, dass ...", "ru": "С другой стороны, есть и минусы. Против этого говорит то, что...", "sourcePage": 4},
        {"id": "rm_f9", "category": "Forumsbeitrag", "subcategory": "Contra (Nachteile)", "de": "Besonders problematisch ist, dass ... Das könnte dazu führen, dass ...", "ru": "Особенно проблематично то, что... Это может привести к тому, что...", "sourcePage": 209},
        {"id": "rm_f10", "category": "Forumsbeitrag", "subcategory": "Vorschlag / Kompromiss", "de": "Deshalb schlage ich vor, dass wir eine Testphase einführen und danach gemeinsam entscheiden.", "ru": "Поэтому я предлагаю ввести пробный период, а затем решить вместе.", "sourcePage": 210},
        {"id": "rm_f11", "category": "Forumsbeitrag", "subcategory": "Vorschlag / Kompromiss", "de": "Es wäre sinnvoll, die Meinungen aller Mitarbeitenden zuerst zu erfragen. Am besten wäre es, wenn die Teilnahme freiwillig bliebe.", "ru": "Было бы разумно сначала спросить мнение всех сотрудников. Лучше всего сделать участие добровольным.", "sourcePage": 210},
        {"id": "rm_f12", "category": "Forumsbeitrag", "subcategory": "Schlusssatz", "de": "Was denken Sie darüber? Ich bin gespannt, Ihre Meinungen zu diesem Thema zu lesen! Mit freundlichen Grüßen", "ru": "Что вы об этом думаете? Мне интересно прочитать ваши мнения! С уважением,", "sourcePage": 210},

        # Sprechen & Diskussion (Teile 1-3)
        {"id": "rm_s1", "category": "Sprechen", "subcategory": "Teil 1 — Präsentation Einstieg", "de": "Heute möchte ich über das Thema [...] sprechen. Zunächst gehe ich auf [...] ein, danach nenne ich ein Beispiel aus meiner Berufserfahrung.", "ru": "Сегодня я хочу рассказать о теме [...]. Сначала я рассмотрю [...], затем приведу пример из своего опыта.", "sourcePage": 181},
        {"id": "rm_s2", "category": "Sprechen", "subcategory": "Teil 1 — Struktur & Abschluss", "de": "Zusammenfassend lässt sich sagen, dass ... Vielen Dank für Ihre Aufmerksamkeit. Haben Sie noch Fragen?", "ru": "Подводя итог, можно сказать, что... Спасибо за внимание. Есть ли у вас вопросы?", "sourcePage": 181},
        {"id": "rm_s3", "category": "Sprechen", "subcategory": "Teil 2 — Smalltalk Meinung", "de": "Das ist eine interessante Frage. Persönlich halte ich [...] für eine gute Idee, weil ...", "ru": "Это интересный вопрос. Лично я считаю [...] хорошей идеей, потому что...", "sourcePage": 4},
        {"id": "rm_s4", "category": "Sprechen", "subcategory": "Teil 2 — Rückfrage an Kolleg*in", "de": "Wie siehst du das? Hast du damit schon Erfahrungen gemacht?", "ru": "Как ты на это смотришь? У тебя уже был подобный опыт?", "sourcePage": 183},
        {"id": "rm_s5", "category": "Sprechen", "subcategory": "Teil 3 — Problem benennen", "de": "Wir haben hier eine dringende Situation: [...] Wir müssen schnell eine praktische Lösung finden.", "ru": "У нас срочная ситуация: [...] Нам нужно быстро найти практическое решение.", "sourcePage": 189},
        {"id": "rm_s6", "category": "Sprechen", "subcategory": "Teil 3 — Vorschlag machen", "de": "Ich schlage vor, dass wir zuerst den Chef informieren und gleichzeitig eine Alternative für die Kunden organisieren.", "ru": "Я предлагаю сначала проинформировать шефа и одновременно организовать альтернативу для клиентов.", "sourcePage": 210},
        {"id": "rm_s7", "category": "Sprechen", "subcategory": "Teil 3 — Zustimmen & Ergänzen", "de": "Da stimme ich dir voll und ganz zu. Außerdem könnten wir ...", "ru": "Я полностью с тобой согласен. Кроме того, мы могли бы...", "sourcePage": 189},
        {"id": "rm_s8", "category": "Sprechen", "subcategory": "Teil 3 — Einwand & Kompromiss", "de": "Einerseits hast du recht, andererseits sollten wir auch bedenken, dass ... Lass uns einen Kompromiss finden!", "ru": "С одной стороны, ты прав(а), с другой стороны, стоит учесть, что... Давай найдём компромисс!", "sourcePage": 209},

        # Telefonnotiz (pp. 207-208)
        {"id": "rm_t1", "category": "Telefonnotiz", "subcategory": "Grund / Kategorie", "de": "Typische Kategorien: Angebot (🔵), Beschwerde (🔴), Buchung / Termin (🟢)", "ru": "Типичные категории в бланке: Предложение, Жалоба, Бронирование.", "sourcePage": 207},
        {"id": "rm_t2", "category": "Telefonnotiz", "subcategory": "Zu erledigen", "de": "Dringend zurückrufen und Details klären / Termin bestätigen / Ersatzlieferung organisieren.", "ru": "Срочно перезвонить и уточнить детали / подтвердить термин / организовать доотправку.", "sourcePage": 207},
    ]


# ---------------------------------------------------------------------------
# Structure Analyzer
# ---------------------------------------------------------------------------

def analyze_document_structure(doc: fitz.Document) -> Dict[str, Any]:
    sections: List[Dict[str, Any]] = []
    current_section = "Intro / Meta"
    section_start = 1

    def detect_section_for_page(pno: int, top_text: str) -> Optional[str]:
        if pno <= 6: return "Intro / Meta"
        if pno == 7: return "Lesen (Cover)"
        if re.search(r"Lesen Teil 1\b", top_text): return "Lesen Teil 1"
        if re.search(r"Lesen Teil 2\b", top_text): return "Lesen Teil 2"
        if re.search(r"Lesen Teil 3\b", top_text): return "Lesen Teil 3"
        if re.search(r"Lesen Teil 4\b", top_text): return "Lesen Teil 4"
        if pno == 65: return "Schreiben (Cover)"
        if re.search(r"Lesen und Schreiben.*Beschwerde", top_text): return "Lesen und Schreiben (Beschwerde)"
        if pno in (78, 79): return "Beschwerde Redemittel / Templates"
        if re.search(r"Sprachbausteine Teil 1\b", top_text): return "Sprachbausteine Teil 1"
        if re.search(r"Sprachbausteine Teil 2\b", top_text): return "Sprachbausteine Teil 2"
        if re.search(r"\bForumsbeitrag\b", top_text) and 97 <= pno <= 106: return "Schreiben (Forumsbeitrag)"
        if re.search(r"Telefonnotiz", top_text) and 107 <= pno <= 117: return "Hören und Schreiben (Telefonnotiz)"
        if pno == 118: return "Hören (Cover)"
        if re.search(r"Hören Teil 1\b", top_text): return "Hören Teil 1"
        if re.search(r"Hören Teil 2\b", top_text): return "Hören Teil 2"
        if re.search(r"Hören Teil 3\b", top_text): return "Hören Teil 3"
        if re.search(r"Hören Teil 4\b", top_text): return "Hören Teil 4"
        if pno == 180: return "Sprechen (Cover)"
        if pno in (181, 182): return "Sprechen Teil 1"
        if pno == 183: return "Sprechen Teil 2"
        if pno == 189: return "Sprechen Teil 3"
        if pno in (202, 203, 204): return "Bewertung / Punkteübersicht"
        if pno >= 205: return "Redemittel / Cheatsheets (Anhang)"
        return None

    total_y = total_g = total_c = 0
    for idx in range(len(doc)):
        pno = idx + 1
        lines, dec = extract_styled_lines(doc[idx], pno)
        total_y += len(dec.yellow_rects)
        total_g += len(dec.green_rects)
        total_c += len(dec.cyan_rects)
        top_text = " ".join(ln.text for ln in lines[:5])
        detected = detect_section_for_page(pno, top_text)
        if detected and detected != current_section:
            sections.append({"section": current_section, "startPage": section_start, "endPage": pno - 1, "pageCount": pno - section_start})
            current_section = detected
            section_start = pno
    sections.append({"section": current_section, "startPage": section_start, "endPage": len(doc), "pageCount": len(doc) - section_start + 1})
    return {"totalPages": len(doc), "sections": sections, "totalYellowHighlights": total_y, "totalGreenHighlights": total_g, "totalCyanHighlights": total_c}


# ---------------------------------------------------------------------------
# Full export orchestrator
# ---------------------------------------------------------------------------

def run_full_parse(doc: fitz.Document, out_dir: Path) -> Dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)

    # 1. Lesen
    lesen_t1 = [parse_lesen_teil1_page(doc[p - 1], p) for p in range(8, 19)]
    lesen_t2 = [parse_lesen_teil2_page(doc[p - 1], p) for p in range(19, 32)]
    lesen_t3 = [parse_lesen_teil3_page(doc[p - 1], p) for p in range(32, 43)]
    lesen_t4 = [parse_lesen_teil4_pair(doc, p, p + 1) for p in range(43, 64, 2)]
    lesen_data = {"teil1": lesen_t1, "teil2": lesen_t2, "teil3": lesen_t3, "teil4": lesen_t4}
    (out_dir / "lesen.json").write_text(json.dumps(lesen_data, ensure_ascii=False, indent=2), encoding="utf-8")

    # 2. Beschwerde
    beschwerde_list = [parse_beschwerde_page(doc[p - 1], p) for p in range(66, 78)]
    (out_dir / "beschwerde.json").write_text(json.dumps({"tasks": beschwerde_list}, ensure_ascii=False, indent=2), encoding="utf-8")

    # 3. Sprachbausteine
    sb_t1 = parse_sprachbausteine_teil1(doc, 80, 85)
    sb_t2 = parse_sprachbausteine_teil2(doc, 86, 96)
    (out_dir / "sprachbausteine.json").write_text(json.dumps({"teil1": sb_t1, "teil2": sb_t2}, ensure_ascii=False, indent=2), encoding="utf-8")

    # 4. Schreiben (Forumsbeitrag)
    schreiben_data = parse_forumsbeitrag(doc, 98, 106)
    (out_dir / "schreiben.json").write_text(json.dumps(schreiben_data, ensure_ascii=False, indent=2), encoding="utf-8")

    # 5. Hören + Hören und Schreiben (Telefonnotiz)
    hoeren_t1 = parse_hoeren_teil1(doc, 119, 136)
    hoeren_t2 = parse_hoeren_teil2(doc, 137, 150)
    hoeren_t3 = parse_hoeren_teil3(doc, 151, 165)
    hoeren_t4 = parse_hoeren_teil4(doc, 166, 179)
    telefonnotiz = parse_telefonnotiz(doc, 107, 117)
    hoeren_data = {
        "teil1": hoeren_t1,
        "teil2": hoeren_t2,
        "teil3": hoeren_t3,
        "teil4": hoeren_t4,
        "telefonnotiz": telefonnotiz,
    }
    (out_dir / "hoeren.json").write_text(json.dumps(hoeren_data, ensure_ascii=False, indent=2), encoding="utf-8")

    # 6. Sprechen
    sprechen_data = parse_sprechen(doc)
    (out_dir / "sprechen.json").write_text(json.dumps(sprechen_data, ensure_ascii=False, indent=2), encoding="utf-8")

    # 7. Redemittel
    redemittel_data = {"phrases": build_redemittel_library()}
    (out_dir / "redemittel.json").write_text(json.dumps(redemittel_data, ensure_ascii=False, indent=2), encoding="utf-8")

    stats = {
        "lesen.json": {
            "teil1_variants": len(lesen_t1),
            "teil2_variants": len(lesen_t2),
            "teil2_questions": sum(len(x["questions"]) for x in lesen_t2),
            "teil3_variants": len(lesen_t3),
            "teil4_variants": len(lesen_t4),
            "teil4_questions": sum(len(x["questions"]) for x in lesen_t4),
        },
        "beschwerde.json": {
            "tasks": len(beschwerde_list),
            "questions": sum(len(x["questions"]) for x in beschwerde_list),
            "withSampleSolution": sum(1 for x in beschwerde_list if x["sampleSolution"]),
            "withNewVariants": sum(1 for x in beschwerde_list if x["hasNewVariant"]),
        },
        "sprachbausteine.json": {
            "teil1_variants": len(sb_t1),
            "teil2_variants": len(sb_t2),
        },
        "schreiben.json": {
            "forumsbeitrag_topics": len(schreiben_data["forumsbeitrag"]),
        },
        "hoeren.json": {
            "teil1_variants": len(hoeren_t1),
            "teil2_variants": len(hoeren_t2),
            "teil3_variants": len(hoeren_t3),
            "teil4_variants": len(hoeren_t4),
            "telefonnotiz_topics": len(telefonnotiz),
            "telefonnotiz_variants": sum(len(x["variants"]) for x in telefonnotiz),
        },
        "sprechen.json": {
            "teil1_topics": len(sprechen_data["teil1"]["topics"]),
            "teil2_topics": len(sprechen_data["teil2"]["topics"]),
            "teil3_situations": len(sprechen_data["teil3"]["situations"]),
        },
        "redemittel.json": {
            "phrases": len(redemittel_data["phrases"]),
        },
    }
    return stats


def main() -> None:
    parser = argparse.ArgumentParser(description="Analyze and parse DTB B2 PDF with PyMuPDF.")
    parser.add_argument("--pdf", default=os.path.join("raw_data", "dtb_b2.pdf"))
    parser.add_argument("--analyze", action="store_true")
    parser.add_argument("--test-pages", nargs="+", type=int)
    parser.add_argument("--full", action="store_true")
    parser.add_argument("--out-dir", default=os.path.join("src", "data"))
    args = parser.parse_args()

    doc = fitz.open(args.pdf)
    if args.analyze:
        print(json.dumps(analyze_document_structure(doc), ensure_ascii=False, indent=2))
    if args.test_pages:
        res = {}
        for p in args.test_pages:
            if 19 <= p <= 31:
                res[f"page_{p}"] = parse_lesen_teil2_page(doc[p - 1], p)
            elif 66 <= p <= 77:
                res[f"page_{p}"] = parse_beschwerde_page(doc[p - 1], p)
        print(json.dumps(res, ensure_ascii=False, indent=2))
    if args.full:
        stats = run_full_parse(doc, Path(args.out_dir))
        print(json.dumps(stats, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
