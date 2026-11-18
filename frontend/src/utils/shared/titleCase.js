// Match backend/api/shared/title_case.py. Only use on human-readable input fields.
const acronyms = new Set(['CPDO', 'CMO', 'LGU', 'NCR', 'NBI', 'PSA', 'DSWD', 'DILG', 'DOH', 'DOLE', 'SSS', 'GSIS', 'BIR', 'TIN', 'OFW', 'PO', 'PH', 'USA', 'UK']);
const nameAcronyms = new Set([...acronyms].filter(word => !['TIN', 'PO', 'PH', 'USA', 'UK'].includes(word)));
const particles = new Set(['de', 'del', 'dela', 'la', 'las', 'los', 'da', 'das', 'do', 'dos', 'van', 'von', 'der', 'den']);
const romanSuffixes = new Set(['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV']);

export function toTitleCase(value, kind = 'name') {
  if (typeof value !== 'string' || !value) return value;
  const preserveParticles = kind === 'name' && value !== value.toLowerCase() && value !== value.toUpperCase();
  const chunks = [...value.matchAll(/\S+/gu)];
  const lastStart = chunks.at(-1)?.index ?? -1;
  return value.replace(/\S+/gu, (token, offset) => {
    if (/\p{N}|@|_|:\/\//u.test(token)) return token;
    return token.replace(/\p{L}[\p{L}\p{M}]*(?:['’]\p{L}[\p{L}\p{M}]*)*/gu, raw => {
      const upper = raw.toUpperCase();
      if ((kind === 'text' ? acronyms : nameAcronyms).has(upper)) return upper;
      if (kind !== 'text' && offset === lastStart && romanSuffixes.has(upper) && (chunks.length > 1 || kind === 'suffix' || raw === upper)) return upper;
      if (preserveParticles && particles.has(raw)) return raw;
      return raw.split(/(['’])/u).map((piece, index) => {
        if (index % 2 || !piece) return piece;
        if (/^\p{Lu}/u.test(piece) && piece !== piece.toUpperCase() && /\p{Lu}/u.test(piece.slice(1))) return piece;
        const converted = piece[0].toUpperCase() + piece.slice(1).toLowerCase();
        return [...converted].length === [...piece].length ? converted : piece;
      }).join('');
    });
  });
}

// Format on blur, so typing/cursor position and paste work normally.
export const titleCaseOnBlur = (setValue, kind = 'name') => event => setValue(toTitleCase(event.target.value, kind));
