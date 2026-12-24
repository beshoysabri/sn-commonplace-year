import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { dirOf, hasArabic, initials, langOf } from './arabic';

describe('Arabic words', () => {
  it('are known by their letters', () => {
    expect(hasArabic('الطريق')).toBe(true);
    expect(hasArabic('PATH')).toBe(false);
    expect(hasArabic(undefined)).toBe(false);
    expect(langOf('على قدر أهل العزم')).toBe('ar');
    expect(langOf('Festina lente.')).toBeUndefined();
  });

  it('set the direction by the first letter, whatever stands before it', () => {
    expect(dirOf('“الصبر مفتاح الفرج”')).toBe('rtl');
    expect(dirOf('26#01 — الصبر')).toBe('rtl');
    expect(dirOf('Patience: الصبر')).toBe('ltr');
    expect(dirOf('123')).toBe('ltr');
    expect(dirOf('')).toBe('ltr');
  });

  it('give initials that do not join up and are not the article', () => {
    expect(initials('المتنبي')).toBe('م');
    expect(initials('نجيب محفوظ')).toBe('ن\u{200C}م');
    expect(initials('طه حسين')).toBe('ط\u{200C}ح');
    expect(initials('جلال الدين الرومي')).toBe('ج\u{200C}ر');
    expect(initials('Marcus Aurelius')).toBe('MA');
    expect(initials('Kabir')).toBe('KA');
  });
});

describe('the Arabic font', () => {
  const src = path.join(import.meta.dirname, '..');
  const styles = fs.readFileSync(path.join(src, 'styles.css'), 'utf8');
  const fonts = fs.readFileSync(path.join(src, 'fonts.css'), 'utf8');
  const stack = (name: string) => new RegExp(`--font-${name}:([^;]+);`).exec(styles)![1].split(',').map((f) => f.trim().replace(/"/g, ''));

  it('comes before every font that has Arabic letters of its own', () => {
    for (const name of ['serif', 'sans', 'mono']) {
      const list = stack(name);
      const at = list.indexOf('Commonplace Arabic');
      expect(at).toBeGreaterThanOrEqual(0);
      for (const other of ['Times New Roman', 'Georgia', 'serif', '-apple-system', 'Segoe UI', 'Arial', 'sans-serif', 'monospace', 'Menlo']) {
        if (list.includes(other)) expect(list.indexOf(other)).toBeGreaterThan(at);
      }
    }
  });

  it('and the book’s own serif come before the names Android answers to with its default', () => {
    const list = stack('serif');
    for (const alias of ['Palatino', 'Georgia', 'Times New Roman', 'serif']) expect(list.indexOf(alias)).toBeGreaterThan(list.indexOf('Source Serif 4 Variable'));
  });

  it('is there, in both weights, and never slanted', () => {
    const faces = fonts.split('@font-face').slice(1);
    expect(faces.map((f) => `${/font-style: (\w+)/.exec(f)![1]} ${/font-weight: (\d+)/.exec(f)![1]}`)).toEqual(['normal 400', 'normal 700', 'italic 400', 'italic 700']);
    for (const f of faces) {
      expect(fs.existsSync(path.join(src, /url\('\.\/([^']+)'\)/.exec(f)![1]))).toBe(true);
      expect(f).toContain('unicode-range: U+0600-06FF');
    }
  });
});
