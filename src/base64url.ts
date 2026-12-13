// Bytes as base64url text (the alphabet safe in links: - and _ for + and /, no = padding) and back. Used for room keys
// and peer ids (net/room.ts) and for replays in a link (replay.ts).

export const b64url = (b: Uint8Array) => {
  let s = '';
  // in chunks: spreading a long array into String.fromCharCode overflows the call stack
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const unb64url = (s: string) => {
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(t + '='.repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0));
};
