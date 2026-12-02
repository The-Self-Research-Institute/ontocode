const PLAIN_NAME = /^[\p{L}_][\p{L}\p{N}_.-]*$/u;
const KEYWORDS = new Set(['and', 'or', 'not', 'some', 'only', 'value', 'min', 'max', 'exactly', 'self', 'that',
  'inverse', 'true', 'false']);

export const quoteManchesterName = (name: string): string =>
  PLAIN_NAME.test(name) && !KEYWORDS.has(name.toLowerCase())
    ? name
    : `'${name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

const openQuoteStart = (text: string): number => {
  let open = -1;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\' && open >= 0) {
      i++;
    } else if (text[i] === "'") {
      open = open >= 0 ? -1 : i;
    }
  }
  return open;
};

export const currentManchesterWord = (text: string): string => {
  const open = openQuoteStart(text);
  if (open >= 0) {
    return text.slice(open + 1);
  }
  const words = text.split(/\s+/);
  return words[words.length - 1] ?? '';
};

export const insertManchesterName = (text: string, name: string, keyword = false): string => {
  const open = openQuoteStart(text);
  const head = open >= 0 ? text.slice(0, open) : text.replace(/\S*$/, '');
  return `${head}${keyword ? name : quoteManchesterName(name)} `;
};
