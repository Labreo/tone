export type Ending = '?' | '.' | '!' | '';
export interface Phrase { text: string; ending: Ending }

/**
 * Split typed text into breath groups: sentence ends first, then commas and
 * semicolons, then at most maxWords words. Square brackets are removed so the
 * text can never smuggle `say` embedded commands.
 */
export function splitPhrases(text: string, maxWords = 10): Phrase[] {
  const clean = text.replace(/[[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  const out: Phrase[] = [];
  // Chunks end at a run of terminal or pause punctuation; the last char of the run decides.
  const re = /([^.?!,;:]*)([.?!,;:]+|$)/g;
  for (const m of clean.matchAll(re)) {
    const body = m[1].trim();
    const punct = m[2];
    if (!body) {
      if (m.index >= clean.length) break;
      continue;
    }
    const ending: Ending = punct.includes('?') ? '?' : punct.includes('!') ? '!' : punct.includes('.') ? '.' : '';
    const words = body.split(' ');
    for (let i = 0; i < words.length; i += maxWords) {
      const last = i + maxWords >= words.length;
      out.push({ text: words.slice(i, i + maxWords).join(' '), ending: last ? ending : '' });
    }
  }
  return out;
}
