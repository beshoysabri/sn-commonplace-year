/**
 * A made-up year for screenshots, trying things out and tests: well-known
 * quotes in public-domain wording, invented reflections, and gaps on purpose.
 */
import { createEmptyYear } from '../lib/data';
import { applyPlan, makePlan } from '../lib/plan';
import type { CommonplaceYear } from '../types/commonplace';

export const DEMO_TEXT = `26#01 ★ Begin before the map
“Traveller, there is no road; the road is made by walking.”
— Antonio Machado
Themes: path
From: Campos de Castilla
Date: 3 Jan
Original (spanish): Caminante, no hay camino, se hace camino al andar.
Reflection: I keep waiting for a map. The first step is the map.

26#02
The journey of a thousand li commenced with a single step.
— Lao Tzu
Themes: path
From: Tao Te Ching
Date: 3 Jan
Original (chinese): 千里之行，始於足下

26#03 ★ What is mine to choose
Men are disturbed, not by things, but by the principles and notions which they form concerning things.
— Epictetus
Themes: stillness
From: Enchiridion
Date: 11 Jan
Reflection: The meeting was the meeting. The rest was mine.

26#04
Begin the morning by saying to thyself, I shall meet with the busybody, the ungrateful, arrogant, deceitful, envious, unsocial.
— Marcus Aurelius
From: Meditations

26#05 ★ The obstacle serves
“That which is an obstacle on the road helps us on this road.” /
“What does not kill me makes me stronger.”
— Marcus Aurelius / Friedrich Nietzsche
Themes: path, courage
From: Meditations; Twilight of the Idols
Reflection: Two men who would not have liked each other, agreeing.

26#06
Our life is frittered away by detail.
— Henry David Thoreau
Themes: simplicity
From: Walden
Date: 2 Feb

26#07
Simplicity, simplicity, simplicity! I say, let your affairs be as two or three, and not a hundred or a thousand.
— Henry David Thoreau
Themes: simplicity
From: Walden
Date: 2 Feb

26#08 ★
I have discovered that all the unhappiness of men arises from one single fact, that they cannot stay quietly in their own chamber.
— Blaise Pascal
Themes: stillness
From: Pensées

26#09 Sit, and be taught
Go and sit in thy cell, and thy cell shall teach thee all things.
— Abba Moses
Themes: stillness

26#10
The heart has its reasons, which reason does not know.
— Blaise Pascal
From: Pensées
Original (french): Le cœur a ses raisons que la raison ne connaît point.

26#11 ★
على قدر أهل العزم تأتي العزائم
— المتنبي
Themes: courage
Date: 20 Mar
Reflection: العزم أولاً، ثم الطريق.

26#12
ما كل ما يتمنى المرء يدركه
تجري الرياح بما لا تشتهي السفن
— المتنبي

26#13 ★ Read less, digest more
Some books are to be tasted, others to be swallowed, and some few to be chewed and digested.
— Francis Bacon
Themes: reading
From: Essays
Date: 23 Apr

26#14
Reading maketh a full man; conference a ready man; and writing an exact man.
— Francis Bacon
Themes: reading, writing
From: Essays
Date: 23 Apr

26#15
A foolish consistency is the hobgoblin of little minds.
— Ralph Waldo Emerson
From: Self-Reliance

26#16
The unexamined life is not worth living.
— Socrates
From: Apology

26#17
If I cannot say it in one sentence, I have not learned it yet.
Themes: writing
Date: 6 May

26#18 ★ Work that can be loved
Work is love made visible.
— Kahlil Gibran
Themes: work
From: The Prophet
Date: 1 May

26#19
Your children are not your children.
They are the sons and daughters of Life’s longing for itself.
— Kahlil Gibran
From: The Prophet

26#20
No man is an island, entire of itself; every man is a piece of the continent, a part of the main.
— John Donne

26#21 ★ Late is still in time
Too late loved I Thee, O Thou Beauty of ancient days, yet ever new!
— Augustine
Themes: love
From: Confessions
Date: 28 Aug
Original (latin): Sero te amavi, pulchritudo tam antiqua et tam nova.

26#22
The growing good of the world is partly dependent on unhistoric acts.
— George Eliot
From: Middlemarch

26#23
Answer the message you have been avoiding before you open a new one.

26#24
If I have seen further it is by standing on the shoulders of giants.
— Isaac Newton
Themes: work, reading

26#25 ★
Make haste slowly.
— Augustus
Themes: path, work
Original (latin): Festina lente.

26#26
Life, if you know how to use it, is long.
— Seneca
Themes: simplicity
From: On the Shortness of Life
Original (latin): Vita, si uti scias, longa est.

26#27
Man errs as long as he strives.
— Johann Wolfgang von Goethe
From: Faust
Original (german): Es irrt der Mensch, solang er strebt.

26#28
Leave the last word on the table. Someone hungrier will take it.`;

/** A list to paste: two new lessons, a changed one, one that is there already, and one with a doubtful name. */
export const DEMO_PASTE = `- 26#13
\t- Some books are to be tasted, others to be swallowed, and some few to be chewed and digested: that is, some books are to be read only in parts.
\t  — Francis Bacon
- 26#18
\t- Work is love made visible.
\t  — Kahlil Gibran
- 26#29
\t- “The art of being wise is the art of knowing what to overlook.”
\t  — William James
- 26#30
\t- الصبر مفتاح الفرج
\t  — مثل
\t- My grandmother’s answer to everything.
- 26#31
\t- Nothing great was ever achieved without enthusiasm. /
\t  Things do not change; we change.
\t  — R. W. Emerson / Henry David Thoreau`;

export function demoYear(): CommonplaceYear {
  const empty = { ...createEmptyYear(2026), theme: 'PATH', summary: 'A year of walking before the map was ready. I read less and slower, kept Pascal by the bed, and found that most of what I call obstacles are the road.' };
  const { data } = applyPlan(empty, makePlan(DEMO_TEXT, empty));
  const at = (i: number) => new Date(Date.UTC(2026, Math.min(11, Math.floor(i * 0.42)), 1 + ((i * 7) % 27), 9)).toISOString();
  return { ...data, createdAt: at(0), updatedAt: at(28), lessons: data.lessons.map((l, i) => ({ ...l, createdAt: at(i), updatedAt: at(i) })) };
}
