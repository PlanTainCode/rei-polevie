import { escapeXml, replaceTextAcrossWordRuns } from './program-iei/docx-xml';

const surveyKinds = {
  iei: 'экологических',
  igi: 'геологических',
  igmi: 'гидрометеорологических',
};

function textOf(xml: string): string {
  return [...xml.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)].map((match) => match[1]).join('');
}

function styledParagraph(text: string, template: string): string {
  const pPr = template.match(/<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>/)?.[0] ?? '';
  const run = template.match(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/)?.[0] ?? '';
  const rPr = (run.match(/<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>/)?.[0] ?? '')
    .replace(/<w:highlight\b[^>]*\/>/g, '');
  return `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
}

/** Заполняет только правую ячейку п. 1.5. Без текста из ТЗ сохраняет цели из исходного Word. */
export function fillProgramGoals(
  xml: string,
  kind: keyof typeof surveyKinds,
  goals?: string | null,
): string {
  const sentence = `Материалы инженерно-${surveyKinds[kind]} изысканий должны быть выполнены в объеме, необходимом и достаточном для подготовки проектной документации.`;
  const pattern = sentence.replace('объеме', 'объ[её]ме').replace(/ /g, '\\s+').replace(/\.$/, '\\.');
  const occurrence = new RegExp(`\\s*${pattern}(?=\\s*$)|${pattern}\\s*`, 'i');

  for (const row of xml.matchAll(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g)) {
    const cells = [...row[0].matchAll(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g)];
    if (cells.length < 2) continue;
    const label = textOf(cells[cells.length - 2][0]).replace(/\s+/g, ' ').trim();
    if (!label.includes('Цели и задачи инженерных изысканий')) continue;

    const cell = cells[cells.length - 1];
    const paragraphPattern = /<w:p\b[^>]*?(?:\/>|>[\s\S]*?<\/w:p>)/g;
    const paragraphs = cell[0].match(paragraphPattern) ?? [];
    const template = paragraphs.find((p) => textOf(p).trim()) ?? paragraphs[0] ?? '';
    const last = paragraphs[paragraphs.length - 1];
    if (
      !goals?.trim() && last && textOf(last) === sentence &&
      !paragraphs.slice(0, -1).some((p) => occurrence.test(textOf(p)))
    ) {
      return xml;
    }

    let content: string;
    if (goals?.trim()) {
      const lines = goals.replace(new RegExp(occurrence.source, 'gi'), '').split(/\r?\n/);
      const body = lines.map((line) => line.trim()).filter(Boolean)
        .map((line) => styledParagraph(line, template)).join('');
      content = cell[0].replace(paragraphPattern, '').replace('</w:tc>', () => body + '</w:tc>');
    } else {
      content = cell[0].replace(paragraphPattern, (paragraph) => {
        let cleaned = paragraph;
        while (occurrence.test(textOf(cleaned))) {
          const next = replaceTextAcrossWordRuns(cleaned, occurrence, '');
          if (next === cleaned) break;
          cleaned = next;
        }
        return cleaned !== paragraph && !textOf(cleaned).trim() ? '' : cleaned;
      });
    }
    const updated = content.replace('</w:tc>', () => styledParagraph(sentence, template) + '</w:tc>');
    const start = row.index! + cell.index!;
    return xml.slice(0, start) + updated + xml.slice(start + cell[0].length);
  }
  return xml;
}
