/** Reads the member directory once per change instead of once per request. */
export function createPayloadReader({readStamp, readPayload, decorate = payload => payload}) {
  let cached = null;
  return async function readDirectory() {
    const stamp = await readStamp();
    if (stamp == null) { cached = null; return null; }
    if (cached && cached.stamp === stamp) return cached.payload;
    const row = await readPayload();
    if (!row?.payload) { cached = null; return null; }
    // Every request shares this object. Treat it as read-only.
    cached = {stamp: row.stamp, payload: decorate(row.payload)};
    return cached.payload;
  };
}
