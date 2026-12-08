"""
General-Purpose Compositional Natural-Language Population Extractor.
Two-stage pipeline:
  1. Compositional Number Span Parser (arbitrary English/Indian word numbers, hybrids, ranges, vague quantifiers)
  2. Context Classification, Distractor Exclusion & Multi-Group Aggregation

Conservative disaster-sizing convention:
  - Ranges ('200-300', 'between 50 and 70') use the upper bound.
  - Family/household counts ('25 families') multiply by 4 (matching AASHRAY codebase convention).
"""

import re
from dataclasses import dataclass
from typing import List, Optional, Tuple

UNITS = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
    "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15,
    "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19,
}

TENS = {
    "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50,
    "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
}

SMALL_SCALES = {
    "hundred": 100, "hundreds": 100,
    "dozen": 12, "dozens": 12,
    "score": 20, "scores": 20,
}

LARGE_SCALES = {
    "thousand": 1000, "thousands": 1000,
    "lakh": 100000, "lakhs": 100000, "lac": 100000, "lacs": 100000,
    "crore": 10000000, "crores": 10000000,
    "million": 1000000, "millions": 1000000,
}

ALL_SCALES = {**SMALL_SCALES, **LARGE_SCALES}

APPROX_WORDS = {
    "approx", "approximately", "about", "around", "nearly", "over", "almost", "roughly", "~"
}

VAGUE_QUANTIFIERS = {"couple", "few", "several"}

MEASUREMENT_UNITS = {
    "ft", "feet", "foot", "m", "meter", "meters", "metre", "metres", "cm", "mm",
    "inch", "inches", "km", "kms", "mile", "miles", "liter", "liters", "litre",
    "litres", "l", "kg", "kgs", "ton", "tons", "tonne", "tonnes", "percent", "%", "°c",
}

TIME_UNITS = {
    "am", "pm", "hr", "hrs", "hour", "hours", "min", "mins", "minute", "minutes",
    "sec", "secs", "second", "seconds", "day", "days", "week", "weeks",
    "month", "months", "year", "years",
}

ID_PREFIXES = {
    "sector", "ward", "block", "phase", "plot", "flat", "room", "nh", "highway",
    "lane", "street", "road", "floor", "floors", "storey", "story", "pin",
    "pincode", "phone", "call", "coords", "coordinates", "lat", "lng", "no",
}

ID_SUFFIXES = {"floor", "floors", "storey", "story", "stories"}

NON_HUMAN_ENTITIES = {
    "cattle", "cow", "cows", "buffalo", "buffaloes", "goat", "goats", "sheep",
    "animal", "animals", "livestock", "dog", "dogs", "cat", "cats", "pet", "pets",
    "poultry", "car", "cars", "vehicle", "vehicles", "bus", "buses", "truck", "trucks",
    "bike", "bikes", "boat", "boats", "tree", "trees", "pole", "poles",
    "transformer", "transformers", "building", "buildings", "house", "houses",
    "shop", "shops", "bridge", "bridges", "road", "roads", "wall", "walls",
    "roof", "roofs", "slab", "slabs",
}

HUMAN_NOUNS = {
    "people", "ppl", "poeple", "person", "persons", "resident", "residents",
    "villager", "villagers", "citizen", "citizens", "civilian", "civilians",
    "victim", "victims", "individual", "individuals", "human", "humans",
    "folks", "kid", "kids", "child", "children", "elderly", "adult", "adults",
    "worker", "workers", "laborer", "laborers", "labourer", "labourers",
    "patient", "patients", "student", "students", "passenger", "passengers",
    "men", "women", "population",
}

SUBGROUP_NOUNS = {
    "kid", "kids", "child", "children", "adult", "adults",
    "men", "women", "elderly", "worker", "workers",
    "laborer", "laborers", "labourer", "labourers", "patient", "patients",
    "student", "students", "passenger", "passengers",
}

FAMILY_NOUNS = {"family", "families", "household", "households"}

STATUS_VERBS = {
    "affected", "trapped", "tsuck", "stuck", "pinned", "stranded",
    "marooned", "injured", "hurt", "displaced", "homeless", "evacuated", "casualties",
}

FILLER_VERBS = {"r", "are", "were", "is", "was", "being", "got", "need", "needing", "require", "requiring"}

TOKEN_RE = re.compile(r"[a-z]+|\d+(?:,\d+)*(?:\.\d+)?[a-z+%]*|[^\s]")


@dataclass
class NumberSpan:
    value: int
    tok_start: int
    tok_end: int
    raw: str
    is_range: bool = False
    is_approx: bool = False


def _tokenize(text: str) -> List[Tuple[str, int, int]]:
    return [(m.group(0).lower(), m.start(), m.end()) for m in TOKEN_RE.finditer(text)]


def _is_number_word(tok: str) -> bool:
    return tok in UNITS or tok in TENS or tok in ALL_SCALES


def _parse_digit_token(tok: str) -> Optional[Tuple[float, bool]]:
    """Returns (numeric_value, has_scale_suffix) or None if invalid/PIN/phone/decimal-coord."""
    clean = tok.rstrip("+")
    if re.match(r"^\d+(?:st|nd|rd|th)$", clean):
        return None
    if clean.endswith("%"):
        return None
    m = re.match(r"^(\d+(?:,\d+)*(?:\.\d+)?)(k)?$", clean)
    if not m:
        return None
    num_part = m.group(1).replace(",", "")
    has_k = bool(m.group(2))
    # Reject 6-digit Indian PIN codes or 10+ digit phone numbers unless formatted with commas
    if "," not in m.group(1) and "." not in num_part and not has_k:
        if len(num_part) == 6 or len(num_part) >= 10:
            return None
    try:
        val = float(num_part)
    except ValueError:
        return None
    if has_k:
        return val * 1000.0, True
    if "." in num_part:
        # Bare decimal (like coordinates 19.45944) only valid if next token is a scale word
        return val, False
    return val, True


def _parse_atomic_spans(tokens: List[Tuple[str, int, int]]) -> List[NumberSpan]:
    spans: List[NumberSpan] = []
    n = len(tokens)
    i = 0

    while i < n:
        tok = tokens[i][0]

        # Skip HH:MM clock times
        if i + 2 < n and tok.isdigit() and tokens[i + 1][0] == ":" and tokens[i + 2][0].isdigit():
            i += 3
            continue

        # Check vague quantifiers: "half a dozen", "couple hundred", "few hundred", "couple", "few", "several"
        if tok == "half" and i + 2 < n and tokens[i + 1][0] == "a" and tokens[i + 2][0] == "dozen":
            spans.append(NumberSpan(6, i, i + 3, "half a dozen", is_approx=True))
            i += 3
            continue

        if tok in VAGUE_QUANTIFIERS:
            j = i + 1
            if j < n and tokens[j][0] == "of":
                j += 1
            if j < n and tokens[j][0] in ALL_SCALES:
                scale = ALL_SCALES[tokens[j][0]]
                mult = 2 if tok == "couple" else 3
                spans.append(NumberSpan(mult * scale, i, j + 1, f"{tok} {tokens[j][0]}", is_approx=True))
                i = j + 1
                continue
            val = 2 if tok == "couple" else 5
            spans.append(NumberSpan(val, i, i + 1, tok, is_approx=True))
            i += 1
            continue

        # Plural standalone scales: "hundreds", "thousands", "dozens"
        if tok in ("hundreds", "thousands", "dozens", "lakhs", "millions"):
            j = i + 1
            if j < n and tokens[j][0] == "of":
                j += 1
            default_val = {"hundreds": 300, "thousands": 2000, "dozens": 36, "lakhs": 200000, "millions": 2000000}[tok]
            spans.append(NumberSpan(default_val, i, j, tok, is_approx=True))
            i = j
            continue

        # Check "a/an" before a scale word ("a hundred", "a thousand", "a dozen")
        if tok in ("a", "an"):
            if i + 1 < n and tokens[i + 1][0] in ALL_SCALES:
                scale_tok = tokens[i + 1][0]
                spans.append(NumberSpan(ALL_SCALES[scale_tok], i, i + 2, f"{tok} {scale_tok}"))
                i += 2
                continue
            i += 1
            continue

        # Try digit or compositional word-number accumulator
        dig_info = _parse_digit_token(tok)
        if dig_info is not None:
            val_f, is_valid_standalone = dig_info
            # Check if next token is a scale word ("3 hundred", "2.5 thousand", "1.5 lakh")
            if i + 1 < n and tokens[i + 1][0] in ALL_SCALES:
                scale = ALL_SCALES[tokens[i + 1][0]]
                spans.append(NumberSpan(int(round(val_f * scale)), i, i + 2, f"{tok} {tokens[i + 1][0]}"))
                i += 2
                continue
            if is_valid_standalone:
                spans.append(NumberSpan(int(round(val_f)), i, i + 1, tok))
                i += 1
                continue
            i += 1
            continue

        if _is_number_word(tok):
            total = 0
            current = 0
            start = i
            j = i
            while j < n:
                t = tokens[j][0]
                if t in ("-",):
                    if j + 1 < n and _is_number_word(tokens[j + 1][0]):
                        j += 1
                        continue
                    break
                if t == "and":
                    # Consume "and" inside a compound number ONLY when current >= 100 and next is < 100
                    if (total > 0 or current >= 100) and j + 1 < n and (tokens[j + 1][0] in UNITS or tokens[j + 1][0] in TENS):
                        j += 1
                        continue
                    break
                if t in UNITS:
                    current += UNITS[t]
                elif t in TENS:
                    current += TENS[t]
                elif t in SMALL_SCALES:
                    scale = SMALL_SCALES[t]
                    current = (current if current > 0 else 1) * scale
                elif t in LARGE_SCALES:
                    scale = LARGE_SCALES[t]
                    total += (current if current > 0 else 1) * scale
                    current = 0
                else:
                    break
                j += 1
            val = total + current
            if val >= 0 and j > start:
                raw = " ".join(tokens[k][0] for k in range(start, j))
                spans.append(NumberSpan(val, start, j, raw))
                i = j
                continue

        i += 1

    # Merge ranges: X - Y, X to Y, between X and Y (take conservative upper bound Y)
    merged: List[NumberSpan] = []
    idx = 0
    while idx < len(spans):
        cur = spans[idx]
        if idx + 1 < len(spans):
            nxt = spans[idx + 1]
            between_toks = [tokens[k][0] for k in range(cur.tok_end, nxt.tok_start)]
            is_between_prefix = cur.tok_start > 0 and tokens[cur.tok_start - 1][0] == "between"
            if between_toks in (["-"], ["to"]) or (is_between_prefix and between_toks == ["and"]):
                merged.append(NumberSpan(
                    value=max(cur.value, nxt.value),
                    tok_start=cur.tok_start,
                    tok_end=nxt.tok_end,
                    raw=f"{cur.raw} {' '.join(between_toks)} {nxt.raw}",
                    is_range=True,
                    is_approx=cur.is_approx or nxt.is_approx,
                ))
                idx += 2
                continue
        merged.append(cur)
        idx += 1

    return merged


def _classify_span(span: NumberSpan, tokens: List[Tuple[str, int, int]]) -> Optional[Tuple[int, str, bool]]:
    """
    Classify whether a NumberSpan represents a human population count.
    Returns (effective_people_count, label, is_subgroup) or None if distractor/irrelevant.
    """
    if span.value <= 0 or span.value > 10_000_000:
        return None

    n = len(tokens)
    prev1 = tokens[span.tok_start - 1][0] if span.tok_start >= 1 else ""
    prev2 = tokens[span.tok_start - 2][0] if span.tok_start >= 2 else ""
    next1 = tokens[span.tok_end][0] if span.tok_end < n else ""
    next2 = tokens[span.tok_end + 1][0] if span.tok_end + 1 < n else ""

    # Hard distractor rejections
    if next1 in MEASUREMENT_UNITS or next1 in TIME_UNITS or next1 in ID_SUFFIXES:
        return None
    if prev1 in ID_PREFIXES or (prev1 in ("-", "#") and prev2 in ID_PREFIXES):
        return None
    if 1990 <= span.value <= 2035 and prev1 in ("in", "since", "year", "from"):
        return None

    # Check forward window (up to 4 tokens before punctuation/clause boundary)
    fwd_tokens = []
    for k in range(span.tok_end, min(n, span.tok_end + 5)):
        t = tokens[k][0]
        if t in (".", ";", "!", "?", "\n", ","):
            break
        fwd_tokens.append(t)

    # Reject if immediately modifying a non-human entity (e.g. "20 cattle", "3 buildings", "12 cars")
    for ft in fwd_tokens[:2]:
        if ft in NON_HUMAN_ENTITIES:
            return None

    for ft in fwd_tokens:
        if ft in HUMAN_NOUNS:
            is_sub = ft in SUBGROUP_NOUNS
            return span.value, ft, is_sub
        if ft in FAMILY_NOUNS:
            return span.value * 4, "family", False

    # Implicit human group: "of us" or followed by status verb ("~300 affected", "nearly 80 stuck")
    if len(fwd_tokens) >= 2 and fwd_tokens[0] == "of" and fwd_tokens[1] == "us":
        return span.value, "generic", False
    if fwd_tokens and (
        fwd_tokens[0] in STATUS_VERBS
        or (fwd_tokens[0] in FILLER_VERBS and len(fwd_tokens) >= 2 and fwd_tokens[1] in STATUS_VERBS)
    ):
        return span.value, "generic", False

    # Check backward window (up to 6 tokens) for noun/verb-before-number:
    # e.g., "affected population is 300", "people stranded ~250", "total trapped: around 45", "casualties: 12"
    bwd_tokens = []
    for k in range(span.tok_start - 1, max(-1, span.tok_start - 7), -1):
        t = tokens[k][0]
        if t in (".", ";", "!", "?", "\n"):
            break
        bwd_tokens.append(t)

    if any(bt in HUMAN_NOUNS or bt in STATUS_VERBS for bt in bwd_tokens) and not any(bt in NON_HUMAN_ENTITIES for bt in bwd_tokens[:2]):
        if any(bt in FAMILY_NOUNS for bt in bwd_tokens):
            return span.value * 4, "family", False
        return span.value, "generic", False

    return None


def extract_affected_population(text: str) -> Optional[int]:
    """
    Extract human affected population from arbitrary natural-language citizen reports.
    Returns int (> 0) or None if no human population count is stated.
    """
    if not text or not text.strip():
        return None

    tokens = _tokenize(text)
    spans = _parse_atomic_spans(tokens)
    if not spans:
        return None

    accepted: List[Tuple[int, str, bool]] = []
    for sp in spans:
        res = _classify_span(sp, tokens)
        if res is not None:
            accepted.append(res)

    if not accepted:
        return None

    # Sum distinct demographic subgroups (e.g., "12 children and 35 adults"), avoid restatement double-counting
    subgroups = [item for item in accepted if item[2]]
    distinct_labels = {item[1] for item in subgroups}
    if len(subgroups) >= 2 and len(distinct_labels) >= 2:
        seen_sub = set()
        total = 0
        for val, lbl, _ in subgroups:
            if lbl not in seen_sub:
                seen_sub.add(lbl)
                total += val
        return total

    # Otherwise, return first primary population estimate (or max if multiple non-duplicate generic mentions)
    return accepted[0][0]
