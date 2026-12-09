/** Headline matching and request checks for team news. Pure functions, tested without the network. */
const NAME = /^[\p{L}\p{M}\p{N} .&'’()/-]{2,100}$/u;

// Lower-case, strip accents and possessives, and turn punctuation into single spaces.
export function fold(value) {
  return String(value ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[’‘ʻʼ`´]/g, "'").replace(/'s(?![\p{L}\p{N}])/gu, '').replace(/'/g, '')
    .replace(/[^\p{L}\p{N}&]+/gu, ' ').trim();
}

const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Builds a test for "this headline is about the team". A term must appear as whole words, and
 * longer names that merely contain it ("Georgia Tech" for "Georgia") are set aside first.
 */
export function createMatcher(terms, ignore = []) {
  const wanted = [...new Set(terms.map(fold).filter(Boolean))];
  const others = [...new Set(ignore.map(fold).filter(name => name && !wanted.includes(name)))].sort((a, b) => b.length - a.length);
  const lookalikes = others.length ? new RegExp('(?<= )(?:' + others.map(escape).join('|') + ')(?= )', 'gu') : null;
  return headline => {
    let text = ' ' + fold(headline) + ' ';
    if (lookalikes) text = text.replace(lookalikes, '|');
    return wanted.some(term => text.includes(' ' + term + ' '));
  };
}

/** Reads and validates the query string. Returns null when the request is not usable. */
export function readRequest(params) {
  const team = (params.get('team') ?? '').trim();
  const sport = (params.get('sport') ?? '').trim();
  const ignore = (params.get('not') ?? '').split('|').map(name => name.trim()).filter(Boolean);
  if (!NAME.test(team)) return null;
  if (sport && (sport.length > 60 || !NAME.test(sport))) return null;
  if (ignore.length > 25 || ignore.some(name => !NAME.test(name))) return null;
  return {team, sport, ignore, strict: params.get('strict') === '1'};
}

/** Allows `limit` requests per member per window. Each lookup fans out to several publishers. */
export function createLimiter({limit = 30, windowMs = 60000, maxKeys = 5000} = {}) {
  const seen = new Map();
  return (id, now = Date.now()) => {
    const entry = seen.get(id);
    if (!entry || now - entry.start >= windowMs) {
      if (!entry && seen.size >= maxKeys) seen.delete(seen.keys().next().value);
      seen.set(id, {start: now, count: 1});
      return true;
    }
    entry.count += 1;
    return entry.count <= limit;
  };
}
