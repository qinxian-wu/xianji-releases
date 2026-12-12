/** Split on whitespace and match every term, even across different fields. */
export function localMatch(query: string) {
  const fold = (value: string) => value.normalize('NFKC').toLowerCase();
  const terms = [...new Set(fold(query).trim().split(/\s+/).filter(Boolean))];
  return (...fields: string[]) => {
    if (!terms.length) return true;
    const text = fold(fields.join(' '));
    return terms.every(term => text.includes(term));
  };
}
