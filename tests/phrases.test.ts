import { describe, expect, it } from 'vitest';
import { splitPhrases } from '../src/engine/phrases';

describe('splitPhrases', () => {
  it('splits at sentence ends and keeps the typed ending', () => {
    expect(splitPhrases('Really? I thought so. Wow!')).toEqual([
      { text: 'Really', ending: '?' },
      { text: 'I thought so', ending: '.' },
      { text: 'Wow', ending: '!' },
    ]);
  });

  it('splits at commas and semicolons with no ending', () => {
    expect(splitPhrases('First the milk, then the bread; then home.')).toEqual([
      { text: 'First the milk', ending: '' },
      { text: 'then the bread', ending: '' },
      { text: 'then home', ending: '.' },
    ]);
  });

  it('caps a phrase at maxWords', () => {
    const text = 'one two three four five six seven eight nine ten eleven twelve';
    const out = splitPhrases(text, 10);
    expect(out.map((p) => p.text.split(' ').length)).toEqual([10, 2]);
    expect(out[1]).toEqual({ text: 'eleven twelve', ending: '' });
  });

  it('returns nothing for empty or punctuation-only input', () => {
    expect(splitPhrases('')).toEqual([]);
    expect(splitPhrases('  ?!. ,, ')).toEqual([]);
  });

  it('collapses whitespace and keeps ellipses as a full stop', () => {
    expect(splitPhrases('  well...   maybe  ')).toEqual([
      { text: 'well', ending: '.' },
      { text: 'maybe', ending: '' },
    ]);
  });

  it('strips characters that say would read as commands', () => {
    expect(splitPhrases('[[rate 900]] hi')).toEqual([{ text: 'rate 900 hi', ending: '' }]);
  });
});
