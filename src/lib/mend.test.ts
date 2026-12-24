import { describe, expect, it } from 'vitest';
import { mend, mendEdited } from './mend';

/** As a chat gives a text back: no stars, straight marks, no > in front, all on one line. */
const flat = (s: string) =>
  s.replace(/^> /gm, '').replace(/\*\*?/g, '').replace(/[“”«»]\s?/g, '"').replace(/’/g, "'").replace(/[ \n]+/g, ' ');

describe('only the changed words go into the lesson’s own text', () => {
  const cases: Array<[what: string, own: string, page: string, after: string]> = [
    ['curly quotation marks stay', '“Traveller, there is no road; the road is made by walking.”', '"Traveller, there is no road; the road is only made by walking."', '“Traveller, there is no road; the road is only made by walking.”'],
    ['also where the page has none', '“Traveller, there is no road.”', 'Traveller, there is no path.', '“Traveller, there is no path.”'],
    ['and none come where the lesson has none', 'Traveller, there is no road.', '"Traveller, there is no path."', 'Traveller, there is no path.'],
    ['a word in front goes inside them', '“Traveller, there is no road.”', '"So, Traveller, there is no road."', '“So, Traveller, there is no road.”'],
    ['the first word goes, the marks stay', '“Well, there is no road.”', '"There is no road."', '“There is no road.”'],
    ['a verse stays a verse', 'Your children are not your children.\nThey are the sons and daughters of Life’s longing for itself.', "Your children are not your own children. They are the sons and daughters of Life's longing for itself.", 'Your children are not your own children.\nThey are the sons and daughters of Life’s longing for itself.'],
    ['also where the first word of a line changed', 'All that is gold does not glitter,\nNot all those who wander are lost.', 'All that is gold does not glitter, And all those who wander are lost.', 'All that is gold does not glitter,\nAnd all those who wander are lost.'],
    ['or went', 'All that is gold does not glitter,\nNot all those who wander are lost.', 'All that is gold does not glitter, all those who wander are lost.', 'All that is gold does not glitter,\nall those who wander are lost.'],
    ['or came', 'All that is gold does not glitter,\nall those who wander are lost.', 'All that is gold does not glitter,\nNot all those who wander are lost.', 'All that is gold does not glitter,\nNot all those who wander are lost.'],
    ['a verse set in from the edge', '  All that is gold\n    does not glitter', 'All that is silver does not glitter', '  All that is silver\n    does not glitter'],
    ['marks inside the text count', 'He said “go” and left.', 'He said go and stayed.', 'He said go and stayed.'],
    ['marks of another kind don’t', 'He said “go” and left.', 'He said "go" and stayed.', 'He said “go” and stayed.'],
    ['guillemets with room inside', '« Je pense, donc je suis. »', '"Je pense, donc je vis."', '« Je pense, donc je vis. »'],
    ['Arabic', '«من جدّ وجد،\nومن زرع حصد»', '"من جدّ وجد، ومن زرع خيراً حصد"', '«من جدّ وجد،\nومن زرع خيراً حصد»'],
    ['Chinese, sign by sign', '“千里之行，\n始於足下。”', '千里之旅，始於足下。', '“千里之旅，\n始於足下。”'],
  ];
  it.each(cases)('%s', (_, own, page, after) => {
    expect(mend(own, own, page)).toBe(after);
  });

  it('two quotes, each with its own marks', () => {
    const own = '“That which is an obstacle on the road helps us on this road.” /\nWhat does not kill me makes me stronger.';
    expect(mend(own, own, 'That which is an obstacle on the way helps us on this road. / "What does not kill me makes me much stronger."')).toBe(
      '“That which is an obstacle on the way helps us on this road.” /\nWhat does not kill me makes me much stronger.',
    );
    expect(mend('“One. Two.”', '“One. Two.”', 'One. / Two.')).toBe('“One.” / “Two.”');
    expect(mend('“One.” /\n“Two.”', '“One.” /\n“Two.”', '"One and two."')).toBe('“One and two.”');
  });

  it('marks around each line are not doubled', () => {
    const own = '“That which is an obstacle helps us.” /\n“What does not kill me makes me stronger.”';
    const page = '“What does not kill me makes me stronger.”\n“That which is an obstacle helps us.” /';
    expect(mend(own, own, page)).toBe(page);
  });

  it('a new quote comes with the marks it has on the page', () => {
    expect(mend('Patience opens doors.', 'Patience opens doors.', 'Patience opens doors. /\n“Hurry closes them.”')).toBe('Patience opens doors. /\n“Hurry closes them.”');
  });

  it('a line that is new on the page is a line of its own', () => {
    const own = 'First the thought.\nThen the deed.';
    expect(mend(own, own, 'First the thought.\nThen the word.\nThen the deed.')).toBe('First the thought.\nThen the word.\nThen the deed.');
    expect(mend(own, own, 'First the thought.\nThen the deed.\n\nAnd a day of rest.')).toBe('First the thought.\nThen the deed.\n\nAnd a day of rest.');
  });

  it('a new quote without marks gets none, where the others have theirs on the page', () => {
    const own = '“That which is an obstacle helps us.” /\n“What does not kill me makes me stronger.”';
    const page = '“What does not kill me makes me stronger.” /\n“That which is an obstacle helps us.” /\nSlow is smooth.';
    expect(mend(own, own, page)).toBe(page);
  });

  it('a paragraph that begins behind new words is one', () => {
    const own = 'I keep waiting for a map. The first step is the map.';
    expect(mend(own, own, 'Not long ago I stood there.\n\nThe first step is the map.')).toBe('Not long ago I stood there.\n\nThe first step is the map.');
    expect(mend('I read this one before every interview.', 'I read this one before every interview.', 'Quiet, at the window.\n\nbefore noon, mostly.')).toBe('Quiet, at the window.\n\nbefore noon, mostly.');
  });

  it('where he edited it himself, a line break more or less is a change, and the marks stay', () => {
    const own = 'One *two* three. Four\n> five six.';
    const seen = 'One two three. Four\nfive six.';
    expect(mendEdited(own, seen, 'One two three.\nFour\nfive six.')).toBe('One *two* three.\nFour\n> five six.');
    expect(mendEdited(own, seen, 'One two three. Four five six.')).toBe('One *two* three. Four five six.');
    expect(mendEdited(own, seen, seen)).toBe(own);
  });

  it('a page that breaks its lines elsewhere brings no line breaks', () => {
    const own = 'Hold fast to the hours that are yours, and let the others go where they want to go.';
    expect(mend(own, own, 'Hold fast to the\nfew hours that are\nyours, and let the\nothers go where they want to go.')).toBe('Hold fast to the few hours that are yours, and let the others go where they want to go.');
  });
});

describe('what the reader doesn’t see stays where it is', () => {
  const own = 'If I cannot say it in *one* sentence, I have not **learned it** yet.\n> Said to me by R., on the 5_am_ train.\n- and written down';
  const seen = 'If I cannot say it in one sentence, I have not learned it yet.\nSaid to me by R., on the 5_am_ train.\n- and written down';

  it('stars and > stay when a word changes elsewhere', () => {
    expect(mend(own, seen, seen.replace('sentence', 'short sentence'))).toBe(own.replace('sentence', 'short sentence'));
    expect(mend(own, seen, seen.replace('5_am_', 'early'))).toBe(own.replace('5_am_', 'early'));
  });

  it('a word in stars that is corrected keeps them', () => {
    expect(mend(own, seen, seen.replace('in one', 'in two'))).toBe(own.replace('*one*', '*two*'));
    expect(mend(own, seen, seen.replace('learned it', 'learned that'))).toBe(own.replace('learned it**', 'learned that**'));
    expect(mend(own, seen, seen.replace('learned it', 'learned'))).toBe(own.replace('**learned it**', '**learned**'));
    expect(mend(own, seen, seen.replace('learned it', 'it'))).toBe(own.replace('**learned it**', '**it**'));
    expect(mend(own, seen, seen.replace('learned it ', ''))).toBe(own.replace('**learned it** ', ''));
  });

  it('a line with > in front keeps it without its first word, and goes as a whole', () => {
    expect(mend(own, seen, seen.replace('Said to me', 'To me'))).toBe(own.replace('Said to me', 'To me'));
    expect(mend(own, seen, seen.replace('\nSaid to me by R., on the 5_am_ train.', ''))).toBe(own.replace('\n> Said to me by R., on the 5_am_ train.', ''));
  });

  it('a name that still stands inside the text stays there', () => {
    const old = '"Make haste slowly."\n— Augustus\nI wrote this on the cupboard door.';
    expect(mend(old, '"Make haste slowly."', 'Make haste very slowly.')).toBe('"Make haste very slowly."\n— Augustus\nI wrote this on the cupboard door.');
  });

  it('a sign the page has kept is there once', () => {
    expect(mend('One.\n> Two *three*.', 'One.\nTwo three.', 'One.\n> Two or three.')).toBe('One.\n> Two or *three*.');
    // Words are not signs: what he wrote below the quote stays below it.
    const old = 'Make haste slowly.\n— Augustus\nVery often I forget it.';
    expect(mend(old, 'Make haste slowly.', 'Make haste Very slowly.')).toBe('Make haste Very slowly.\n— Augustus\nVery often I forget it.');
  });

  it('stars that were put there on the page are new', () => {
    expect(mend('One sentence is enough.', 'One sentence is enough.', '*One* sentence is enough for me.')).toBe('*One* sentence is enough for me.');
  });
});

describe('whatever is done to a text', () => {
  let seed = 11;
  const rnd = (n: number) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  const WORDS = 'the road is made by walking and hours of patience open doors that haste has closed من جد وجد في الصبر مفتاح'.split(' ');
  const word = () => WORDS[rnd(WORDS.length)];
  const text = () =>
    Array.from({ length: 1 + rnd(3) }, () => {
      const lines = Array.from({ length: 1 + rnd(3) }, () => {
        const words = Array.from({ length: 2 + rnd(7) }, word);
        if (rnd(4) === 0) words[rnd(words.length)] = `*${word()}*`;
        if (rnd(6) === 0) [words[0], words[1]] = [`**${words[0]}`, `${words[1]}**`];
        return `${rnd(5) === 0 ? '> ' : ''}${words.join(' ')}${'.,;'[rnd(3)]}`;
      }).join('\n');
      return rnd(2) ? `“${lines}”` : lines;
    }).join(' /\n');
  const read = (s: string) => s.replace(/^(“?)> /gm, '$1').replace(/\*\*?/g, '');
  const bare = (s: string) => s.replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();

  it('the words are the page’s, and the words that stayed are the lesson’s', () => {
    for (let n = 0; n < 3000; n += 1) {
      const own = text();
      const words = flat(own).split(' ');
      for (let k = rnd(4); k >= 0; k -= 1) {
        const at = rnd(words.length);
        const what = rnd(3);
        if (words[at] === '/' || words.length < 3) continue;
        if (what === 0) words.splice(at, 1);
        else if (what === 1) words.splice(at, 0, word());
        else words[at] = word();
      }
      const page = words.join(' ').replace(/^\/ | \/$/g, '').replace(/\/ \//g, '/');
      const after = mend(own, read(own), page);
      expect(bare(read(after)), `${own}\n=> ${page}\n=> ${after}`).toBe(bare(page));
      expect(after.split('**').length % 2, after).toBe(1);
    }
  });

  it('nothing changes when nothing was changed', () => {
    for (let n = 0; n < 1000; n += 1) {
      const own = text();
      expect(mend(own, read(own), flat(own))).toBe(own);
    }
  });
});
