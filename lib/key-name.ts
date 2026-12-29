/** The key a visitor meant, whatever input method is on. With Zhuyin active the
 *  E key reports "ㄍ" or "Process", so letters fall back to where they sit. */
export function keyName(event: { key: string; code: string }) {
  if (/^[a-z0-9 ]$/i.test(event.key)) return event.key.toLowerCase();
  if (event.code === 'Space') return ' ';
  const place = /^(?:Key|Digit)(\w)$/.exec(event.code);
  return (place ? place[1] : event.key).toLowerCase();
}
