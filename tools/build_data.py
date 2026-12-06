#!/usr/bin/env python3
"""
Generate offline Bangla word list (data/words_bn.json) and bigram table
(data/bigram_bn.json) from a plain-text Bangla corpus (Section 6.7).

Improvements over the draft script in Section 6.7:
1. Canonical Bangla normalization (NFC + recomposing ড়, ঢ়, য়).
2. Splits on sentence punctuation (। ? ! . \\n) before building bigrams so
   unrelated words across sentence boundaries are never paired.
"""

import argparse
import collections
import json
import os
import re
import unicodedata

SENTENCE_SPLIT_RE = re.compile(r"[\u0964\u0965.?!;\r\n]+")
TOKEN_RE = re.compile(r"[\u0980-\u09FF]+")


def normalize_bangla(text: str) -> str:
    nfc = unicodedata.normalize("NFC", text)
    return (
        nfc.replace("\u09a1\u09bc", "\u09dc")  # ড + ় -> ড়
        .replace("\u09a2\u09bc", "\u09dd")     # ঢ + ় -> ঢ়
        .replace("\u09af\u09bc", "\u09df")     # য + ় -> য়
    )


def build_data(corpus_path: str, out_dir: str, min_bigram: int = 2, max_words: int = 30000):
    with open(corpus_path, "r", encoding="utf-8") as f:
        raw = f.read()

    text = normalize_bangla(raw)
    all_tokens = []
    bigram_counts = collections.Counter()

    for sent in SENTENCE_SPLIT_RE.split(text):
        sent_tokens = TOKEN_RE.findall(sent)
        if not sent_tokens:
            continue
        all_tokens.extend(sent_tokens)
        for a, b in zip(sent_tokens, sent_tokens[1:]):
            bigram_counts[f"{a} {b}"] += 1

    word_counts = collections.Counter(all_tokens)
    words = [{"t": w, "f": c} for w, c in word_counts.most_common(max_words)]
    bigram = {
        pair: c
        for pair, c in bigram_counts.most_common()
        if c >= min_bigram
    }

    letters = collections.Counter(ch for ch in text if "\u0980" <= ch <= "\u09ff")

    os.makedirs(out_dir, exist_ok=True)
    words_path = os.path.join(out_dir, "words_bn.json")
    bigram_path = os.path.join(out_dir, "bigram_bn.json")

    with open(words_path, "w", encoding="utf-8") as f:
        json.dump(words, f, ensure_ascii=False, indent=2)
    with open(bigram_path, "w", encoding="utf-8") as f:
        json.dump(bigram, f, ensure_ascii=False, indent=2)

    print(f"Unique words: {len(words)}, Bigrams (>= {min_bigram}): {len(bigram)}")
    print("Letters by frequency:", "".join(ch for ch, _ in letters.most_common(60)))


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    parser = argparse.ArgumentParser(description="Build Sahay offline Bangla lexicon.")
    parser.add_argument(
        "--corpus",
        default=os.path.join(root, "tools", "bn_corpus.txt"),
        help="Path to plain-text Bangla corpus",
    )
    parser.add_argument(
        "--out-dir",
        default=os.path.join(root, "data"),
        help="Output directory for words_bn.json and bigram_bn.json",
    )
    parser.add_argument(
        "--min-bigram",
        type=int,
        default=2,
        help="Minimum bigram count to keep (use 3 for large corpora)",
    )
    args = parser.parse_args()
    build_data(args.corpus, args.out_dir, min_bigram=args.min_bigram)


if __name__ == "__main__":
    main()
