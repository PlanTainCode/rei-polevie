import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import PizZip from 'pizzip';
import { fillProgramGoals } from '../src/modules/word/program-goals';

const sources = [
  ['iei', '../templates/Программа ИЭИ актуальная.docx', 'экологических'],
  ['igmi', '../templates/игми/Программа ИГМИ (1).docx', 'гидрометеорологических'],
  ['igi', 'fixtures/program-igi-sample.docx', 'геологических'],
] as const;

for (const [kind, path, adjective] of sources) {
  test(`п. 1.5 (${kind}): отдельный заключительный абзац с целями из шаблона или ТЗ`, () => {
    const xml = new PizZip(readFileSync(join(import.meta.dir, path))).file('word/document.xml')!.asText();
    const sentence = `Материалы инженерно-${adjective} изысканий должны быть выполнены в объеме, необходимом и достаточном для подготовки проектной документации.`;
    const filled = fillProgramGoals(xml, kind);
    expect(filled.split(sentence)).toHaveLength(2);
    expect(fillProgramGoals(filled, kind)).toBe(filled);
    if (kind !== 'igi') expect(filled).toBe(xml);

    const goals = `Первая цель.\n${sentence}\nЗадача А & Б. ${sentence}`;
    const fromTz = fillProgramGoals(xml, kind, goals);
    const row = [...fromTz.matchAll(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g)]
      .find(([r]) => r.includes('Первая цель.'))![0];
    const cell = [...row.matchAll(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g)].pop()![0];
    const texts = [...cell.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)].map(([, t]) => t);
    expect(texts).toEqual(['Первая цель.', 'Задача А &amp; Б.', sentence]);
    expect(cell.match(/<w:p\b/g)).toHaveLength(3);
    expect(cell).toContain('<w:i/>');

    // Подрядчик мог вставить фразу в середину абзаца, а Word разбить её на два run.
    const inline = fromTz.replace('Первая цель.', () =>
      'Первая цель. Материалы </w:t></w:r><w:r><w:t>' + sentence.slice('Материалы '.length));
    const cleaned = fillProgramGoals(inline, kind);
    expect(cleaned.split(sentence)).toHaveLength(2);
    expect(cleaned).not.toContain('Первая цель. Материалы');
    expect(cleaned).toContain('Задача А &amp; Б.');
  });
}
