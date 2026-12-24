/**
 * Canonical Bangla normalization helper.
 *
 * Note: Unicode NFC decomposes U+09DC (ড়), U+09DD (ঢ়), and U+09DF (য়) because
 * they are Composition Exclusions. Recomposing them after NFC ensures consistent
 * single-codepoint matching across keyboard layout, editor validation, and lexicons.
 */
export function normalizeBangla(str) {
  if (str == null) return "";
  return String(str)
    .normalize("NFC")
    .replace(/\u09A1\u09BC/g, "\u09DC")
    .replace(/\u09A2\u09BC/g, "\u09DD")
    .replace(/\u09AF\u09BC/g, "\u09DF");
}

const BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];

export function toBnDigits(value) {
  return String(value ?? "").replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
}
