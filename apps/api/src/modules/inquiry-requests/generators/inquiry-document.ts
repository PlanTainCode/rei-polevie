import { randomUUID } from 'crypto';
import { mkdir, readFile, writeFile } from 'fs/promises';
import { basename, join } from 'path';
import PizZip = require('pizzip');
import { escapeXml, replaceTextAcrossWordRuns } from '../../word/program-iei/docx-xml';
import { cleanupDocument } from './doc-cleanup';

export interface Executor {
  name: string;
  phone: string;
  extension?: string;
}

export interface InquiryParams {
  date: string;
  numberMiddle: string;
  year: string;
  order?: number;
  objectName: string;
  objectAddress: string;
  executors: Executor[];
  cadastralNumbers?: string;
  chemicals?: string;
  administrationName?: string;
  municipalDistrict?: string;
  vodokanalName?: string;
}

export interface InquiryResult {
  fileName: string;
  filePath: string;
  buffer: Buffer;
}

export function parseExecutor(value?: string): Executor[] {
  if (!value) return [];
  let data;
  try {
    data = JSON.parse(value);
  } catch {
    // Старые заявки хранили только ФИО без JSON.
    data = value;
  }
  const name = typeof data === 'string' ? data : data?.name;
  if (typeof name !== 'string' || !name.trim()) return [];
  return [{
    name: name.trim(),
    phone: typeof data.phone === 'string' ? data.phone.trim() : '',
    extension: String(data.extension ?? '').replace(/\D/g, ''),
  }];
}

// В текстовых полях Word есть вложенные абзацы и запасная копия для VML.
// Обрабатываем обе версии, не захватывая внешний абзац с рисунком.
const paragraphPattern = /<w:p\b[^>]*>(?:(?!<w:p\b)[\s\S])*?<\/w:p>/g;

function textOf(paragraph: string): string {
  return [...paragraph.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)].map(m => m[1]).join('');
}

function replaceLine(paragraph: string, value: string): string {
  return replaceTextAcrossWordRuns(paragraph, /^[\s\S]+$/, value);
}

// В бланках итоговое «из 1» набрано вручную, в том числе у двухстраничной заявки.
function fillPageCount(zip: PizZip): void {
  for (const footer of zip.file(/^word\/footer\d+\.xml$/)) {
    const xml = footer.asText();
    const start = xml.lastIndexOf('стр. ');
    if (start < 0) continue;
    const tail = xml.slice(start);
    if (tail.replace(/<[^>]+>/g, '').endsWith('1 из 1')) {
      // Сохраняем исходное начертание и уже существующее поле PAGE.
      const field = '<w:fldChar w:fldCharType="begin"/><w:instrText>NUMPAGES</w:instrText>' +
        '<w:fldChar w:fldCharType="separate"/><w:t>1</w:t><w:fldChar w:fldCharType="end"/>';
      const updated = xml.replace(
        /<w:t\b[^>]*>([^<]*)1<\/w:t>(?=<\/w:r><\/w:p><\/w:ftr>)/,
        (_, prefix: string) => (prefix ? `<w:t xml:space="preserve">${prefix}</w:t>` : '') + field,
      );
      zip.file(footer.name, updated);
    }
  }
}

// Во всех 18 бланках ширина текста 482 пт. Между контактами слева
// и расшифровкой подписи справа помещается исходная печать шириной 127,5 пт.
const stampLeftPt = 143;
const stampAbovePt = 29;
const contactIndent = `<w:ind w:right="${(482 - stampLeftPt + 3) * 20}"/>`;

// В шести бланках печать находится в колонтитуле первой страницы,
// в остальных она привязана к подписи или к списку приложений.
function bindStampToDirector(zip: PizZip, xml: string): string {
  const findStamp = (part: string) => part.match(/<w:drawing>[\s\S]*?<\/w:drawing>/g)
    ?.find(item => item.includes('Подпись-печать'));
  let stamp = findStamp(xml);
  if (stamp) {
    xml = xml.replace(stamp, '');
  } else {
    for (const part of ['header2.xml', 'footer1.xml']) {
      const header = zip.file(`word/${part}`)?.asText();
      if (!header) continue;
      const drawing = findStamp(header);
      if (!drawing) continue;
      const id = drawing.match(/r:embed="(\w+)"/)?.[1];
      const rels = zip.file(`word/_rels/${part}.rels`)?.asText();
      const relation = rels?.match(/<Relationship\b[^>]*\/>/g)?.find(r => r.includes(`Id="${id}"`));
      if (!id || !relation) throw new Error('Не найдена связь с изображением печати');

      const target = 'word/_rels/document.xml.rels';
      const documentRels = zip.file(target)!.asText();
      const newId = 'rIdInquiryStamp';
      if (documentRels.includes(newId)) throw new Error('Дублируется идентификатор печати');
      zip.file(target, documentRels.replace('</Relationships>', () =>
        relation.replace(`Id="${id}"`, `Id="${newId}"`) + '</Relationships>'));
      zip.file(`word/${part}`, header.replace(drawing, ''));
      stamp = drawing.replace(`r:embed="${id}"`, `r:embed="${newId}"`);
      break;
    }
  }
  if (!stamp) return xml;

  // Отсчёт от строки исключает из смещения интервал перед абзацем в LibreOffice.
  // Координаты рисунка задаются в EMU (12 700 на пункт).
  const positioned = stamp
    .replace(/<wp:positionH[^>]*>.*?<\/wp:positionH>/,
      `<wp:positionH relativeFrom="column"><wp:posOffset>${stampLeftPt * 12700}</wp:posOffset></wp:positionH>`)
    .replace(/<wp:positionV[^>]*>.*?<\/wp:positionV>/,
      `<wp:positionV relativeFrom="line"><wp:posOffset>${-stampAbovePt * 12700}</wp:posOffset></wp:positionV>`);
  const updated = xml.replace(paragraphPattern, paragraph =>
    textOf(paragraph).startsWith('Директор') ? paragraph.replace('</w:p>', () => `<w:r>${positioned}</w:r></w:p>`) : paragraph,
  );
  if (updated === xml) throw new Error('Не удалось привязать печать к подписи');
  return updated;
}

function fillExecutor(xml: string, executor: Executor | undefined, keepRequisites: boolean): string {
  const name = executor?.name?.trim();
  const phone = executor?.phone?.trim();
  const extension = executor?.extension?.trim();
  const phoneLine = phone && extension ? `${phone}, доб. ${extension}` : phone;
  let pairs = 0;
  let expectPhone = false;

  // В бланках таблица отделяет текст письма от списка приложений и подписи.
  // Удаляем только реквизиты, даже если в бланк добавят другие таблицы.
  const table = [...xml.matchAll(/<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>/g)].find(([block]) => {
    const text = textOf(block);
    return text.includes('Полное наименование') && text.includes('ИНН') && text.includes('КПП');
  });
  if (!table) throw new Error('В бланке отсутствует таблица реквизитов');
  const start = table.index + table[0].length;
  const result = xml.slice(start).replace(paragraphPattern, paragraph => {
    const text = textOf(paragraph).trim();
    if (expectPhone) {
      if (!text.startsWith('+7')) throw new Error('В шаблоне не найден телефон под исполнителем');
      expectPhone = false;
      if (pairs > 1 || !name || !phoneLine) return '';
      return replaceLine(paragraph, phoneLine)
        .replace('<w:pPr>', '<w:pPr><w:keepLines/>')
        .replace(/<w:ind\b[^>]*\/>/, contactIndent);
    }
    if (!text.startsWith('Исполнитель:')) {
      // Заменяем пустые строки бланков явными интервалами. _GoBack — метка курсора Word.
      if (!text && !/<w:(?:drawing|pict|sectPr|fldChar)\b/.test(paragraph)) {
        if (!paragraph.includes('<w:bookmark') || paragraph.includes('w:name="_GoBack"')) return '';
      }
      // Связываем заголовок только с первым приложением, не со всей подписью.
      if (text === 'Приложение:') {
        return paragraph.replace(/<w:pStyle\b[^>]*\/>/, '$&<w:keepNext/>')
          .replace(/<w:spacing\b[^>]*\/>/, '<w:spacing w:before="40" w:after="0" w:line="240" w:lineRule="auto"/>');
      }
      if (text.startsWith('Директор')) {
        return paragraph.replace('<w:pPr>', '<w:pPr><w:keepNext/>')
          .replace('<w:spacing ', `<w:spacing w:before="${(stampAbovePt + 2) * 20}" w:after="0" `);
      }
      return paragraph;
    }
    expectPhone = true;
    pairs++;
    if (pairs > 1 || !name) return '';
    // Контакты остаются рядом с нижней частью печати. Длинное ФИО переносится слева от неё.
    return replaceLine(paragraph, `Исполнитель: ${name}`)
      .replace('<w:pPr>', '<w:pPr><w:keepNext/><w:keepLines/>')
      .replace('<w:spacing ', `<w:spacing w:before="${54 * 20}" `)
      .replace(/<w:ind\b[^>]*\/>/, contactIndent)
      .replace('<w:jc w:val="both"/>', '<w:jc w:val="left"/>');
  });
  if (!pairs || expectPhone) throw new Error('Неполный блок исполнителя в шаблоне заявки');
  return xml.slice(0, keepRequisites ? start : table.index) + result;
}

// В ДПиООС название и вводная фраза находятся в одном w:r. Отделяем
// подстановку от соседнего текста, сохраняя шрифт и размер из бланка.
function replaceBoldField(paragraph: string, pattern: RegExp, value: string): string {
  const marker = randomUUID();
  const marked = replaceTextAcrossWordRuns(paragraph, pattern, marker);
  const result = marked.replace(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g, run => {
    if (!run.includes(marker)) return run;
    const props = run.match(/<w:rPr>[\s\S]*?<\/w:rPr>/)?.[0] ?? '<w:rPr></w:rPr>';
    const bold = props.replace(/<w:b(?:Cs)?\b[^>]*\/>/g, '')
      .replace('<w:rPr>', '<w:rPr><w:b/><w:bCs/>');
    const [before, after] = textOf(run).split(marker);
    const part = (text: string, style: string) => text
      ? `<w:r>${style}<w:t xml:space="preserve">${text}</w:t></w:r>` : '';
    return part(before, props) + part(escapeXml(value), bold) + part(after, props);
  });
  if (result === marked) throw new Error('В бланке не найдено поле названия или адреса объекта');
  return result;
}

function fillRequest(paragraph: string, params: InquiryParams): string {
  const name = params.objectName.trim();
  const quoted = name.startsWith('«') && name.endsWith('»') ? name : `«${name}»`;
  const address = params.objectAddress.trim();
  if (!address) throw new Error('Заполните адрес объекта для запроса справок');
  const text = textOf(paragraph);
  if (text.startsWith('Прошу выдать Справку')) {
    if (params.chemicals?.trim()) {
      paragraph = replaceTextAcrossWordRuns(paragraph, /(?<=в атмосферном воздухе: ).+?(?=, а также краткую)/, params.chemicals.trim());
    }
    paragraph = replaceBoldField(paragraph, /(?<=изысканиям по объекту: ).+?(?=, расположенному по адресу:)/, quoted);
    return replaceBoldField(paragraph, /(?<=расположенному по адресу: ).+$/, address.replace(/\.+$/, '') + '.');
  }

  // У Минприроды в примере уже есть вложенные кавычки и второе «по объекту».
  const object = text.includes('по объекту: Реконструкция') ? name : quoted;
  const ending = text.endsWith('.') ? '.' : '';
  const addressPattern = /(?<= в )(?:г\.Куровское|Отрадное СВАО|ЗАО г\.Москвы|СВАО г\.Москвы|САО г\.Москвы).+?(?= в (?:месте размещения объекта|целях подготовки))/;
  paragraph = replaceBoldField(paragraph, addressPattern, address);
  return replaceBoldField(paragraph, /(?<=изысканиям по объекту: ).+$/, object + ending);
}

function fillFields(xml: string, params: InquiryParams, number: string): string {
  let headerFound = false;
  let requestFound = false;
  const filled = xml.replace(paragraphPattern, paragraph => {
    const text = textOf(paragraph);
    if (/^\d{2}\.\d{2}\.\d{4}\s+№\s+ЭА-1-/.test(text)) {
      headerFound = true;
      paragraph = replaceTextAcrossWordRuns(paragraph, /^\d{2}\.\d{2}\.\d{4}/, params.date);
      return replaceTextAcrossWordRuns(paragraph, /ЭА-1-.+$/, number);
    }
    if (text.startsWith('Прошу') && text.includes('изысканиям по объекту: ')) {
      requestFound = true;
      return fillRequest(paragraph, params);
    }
    if (text.startsWith('Кадастровые кварталы:')) {
      const cadastral = params.cadastralNumbers?.trim();
      return cadastral ? replaceTextAcrossWordRuns(paragraph, /(?<=Кадастровые кварталы: ).+$/, cadastral) : '';
    }
    if (text.startsWith('Администрация г.Куровское')) {
      return replaceLine(paragraph, params.administrationName?.trim() || 'Администрация');
    }
    if (text.trim() === 'Московской обл.') return replaceLine(paragraph, '');
    if (text.trim() === 'Пресненского района' && params.municipalDistrict?.trim()) {
      return replaceLine(paragraph, params.municipalDistrict.trim());
    }
    if (text.trim() === 'ООО «Водотранссервис»' && params.vodokanalName?.trim()) {
      return replaceLine(paragraph, params.vodokanalName.trim());
    }
    return paragraph;
  });
  if (!headerFound || !requestFound) throw new Error('Не найдены номер или текст заявки в шаблоне');
  // Оставляем место под порядковый номер в поле даты, не меняя размеры печати.
  return filled.replace(/<wp:anchor\b[\s\S]*?<\/wp:anchor>/g, anchor =>
    anchor.includes('ЭА-1-') ? anchor.replace(/cx="\d+"/g, 'cx="2700000"') : anchor,
  );
}

export function createInquiryGenerator(prefix: string, { keepRequisites = false } = {}) {
  return async (templatePath: string, outputDir: string, params: InquiryParams): Promise<InquiryResult> => {
    const zip = new PizZip(await readFile(templatePath));
    const order = params.order ?? Number.parseInt(basename(templatePath), 10);
    if (!Number.isInteger(order)) throw new Error('Не задан порядковый номер заявки');
    const number = `ЭА-1-${params.numberMiddle.trim()}-${params.year}-${order}`;
    let xml = zip.file('word/document.xml')!.asText();
    xml = bindStampToDirector(zip, xml);
    fillPageCount(zip);
    xml = fillExecutor(xml, params.executors[0], keepRequisites);
    xml = fillFields(xml, params, number);
    xml = cleanupDocument(xml)
      .replace(/<w:highlight w:val="green"\/>/g, '')
      .replace(/<w:color w:val="FF0000"\/>/g, '')
      .replace(/<w:u w:val="(?:single|wave)"\/>/g, '');
    zip.file('word/document.xml', xml);
    const buffer = zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
    const safeNumber = number.replace(/[^a-zA-Zа-яА-ЯёЁ0-9._ -]/g, '-');
    const safeName = params.objectName.replace(/[^a-zA-Zа-яА-ЯёЁ0-9\s]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30).trim();
    const fileName = [safeNumber, prefix, safeName].filter(Boolean).join('_') + '.docx';
    // У разных объектов и повторных генераций могут совпасть номера и названия.
    const filePath = join(outputDir, `${randomUUID()}.docx`);
    await mkdir(outputDir, { recursive: true });
    await writeFile(filePath, buffer);
    return { fileName, filePath, buffer };
  };
}
