import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { XMLValidator } from 'fast-xml-parser';
import { PDFDocument } from 'pdf-lib';
import PizZip from 'pizzip';
import { InquiryRequestsController } from '../src/modules/inquiry-requests/inquiry-requests.controller';
import { InquiryRequestsService } from '../src/modules/inquiry-requests/inquiry-requests.service';
import { getInquiriesByRegion, type InquiryType } from '../src/modules/inquiry-requests/inquiry-requests.types';
import { parseExecutor, type InquiryResult } from '../src/modules/inquiry-requests/generators/inquiry-document';
import { generateDknInquiry } from '../src/modules/inquiry-requests/generators/dkn-generator';
import { convertDocxToPdf, mergePdfs } from '../src/modules/inquiry-requests/pdf.utils';

const outputDir = mkdtempSync(join(tmpdir(), 'inquiry-test-'));
afterAll(() => rmSync(outputDir, { recursive: true, force: true }));

test('старое текстовое ФИО, пустые данные и ведущие нули добавочного', () => {
  expect(parseExecutor('Иванова Анна')[0]?.name).toBe('Иванова Анна');
  expect(parseExecutor('null')).toEqual([]);
  expect(parseExecutor(JSON.stringify({ name: ' Анна ', extension: 'доб. 007' })))
    .toEqual([{ name: 'Анна', phone: '', extension: '007' }]);
});

test('при объединении все страницы письма идут перед всеми страницами приложения', async () => {
  const letter = await PDFDocument.create();
  letter.addPage([595, 842]);
  letter.addPage([596, 842]);
  const attachment = await PDFDocument.create();
  attachment.addPage([842, 595]);
  attachment.addPage([843, 595]);
  const merged = await mergePdfs(Buffer.from(await letter.save()), Buffer.from(await attachment.save()));
  const pdf = await PDFDocument.load(merged);
  expect(pdf.getPages().map(page => page.getWidth())).toEqual([595, 596, 842, 843]);
});

test('скачивание и вложение используют имя письма, в том числе для старых файлов', async () => {
  const files = [
    { inquiryId: 'DKN', fileName: 'ЭА-1-007-26-2.pdf', storageName: 'unique.pdf' },
    { inquiryId: 'DPOOS', fileName: 'ДПиООС_Участок_123456.pdf' },
  ];
  const request = { generatedFiles: files, createdAt: new Date(), updatedAt: new Date() };
  const service = new InquiryRequestsService({
    inquiryRequest: { findUnique: async () => request },
    project: { findUnique: async () => ({ inquiryRequest: request }) },
  } as any);
  Object.assign(service, { outputDir });
  const controller = new InquiryRequestsController(service, {} as any);
  for (const file of files) {
    const path = join(outputDir, file.storageName ?? file.fileName);
    writeFileSync(path, file.inquiryId);
    let download: string[] = [];
    await controller.download('test', file.fileName, {
      download: (...args: string[]) => { download = args; },
    } as any);
    expect(download).toEqual([path, file.fileName]);
    const email = await service.getInquiryEmailData('test', file.inquiryId);
    expect(email?.fileName).toBe(file.fileName);
    expect(email?.pdfBuffer.toString()).toBe(file.inquiryId);
  }
});

test('при совпадении номеров скачивается письмо для текущего региона', async () => {
  const fileName = 'ЭА-1-007-26-2.pdf';
  const request = {
    region: 'MOSCOW_OBLAST',
    generatedFiles: [
      { inquiryId: 'DKN', fileName, storageName: 'city.pdf' },
      { inquiryId: 'MSH_VETERINARY', fileName, storageName: 'oblast.pdf' },
    ],
  };
  const controller = new InquiryRequestsController({
    get: async () => request,
    getGeneratedFile: async (path: string) => ({ path, exists: true }),
  } as any, {} as any);
  let download: string[] = [];
  await controller.download('test', fileName, {
    download: (...args: string[]) => { download = args; },
  } as any);
  expect(download).toEqual(['oblast.pdf', fileName]);
});

test.skipIf(!Bun.which('soffice'))('ДКН с длинным названием и адресом помещается на одном листе', async () => {
  const inquiry = getInquiriesByRegion('MOSCOW').find(item => item.id === 'DKN')!;
  const template = join(import.meta.dir, '../templates/запросы мск', inquiry.templateFile);
  const { filePath } = await generateDknInquiry(template, outputDir, {
    date: '16.12.2026', numberMiddle: '12345', year: '26',
    objectName: '«Реконструкция сетей связи по объекту «Жилой комплекс с объектами социальной инфраструктуры, ' +
      'подземной автостоянкой и благоустройством прилегающей территории». Этап 1. ' +
      'Устройство подъездных путей и реконструкция инженерных сетей»',
    objectAddress: 'Московская область, городской округ Тестоград, микрорайон Западный, улица Садовая, дом 17, корпус 3',
    executors: [{ name: 'Проверкина Мария Александровна', phone: '+7 495 123-4567', extension: '025' }],
  });
  const pdf = await PDFDocument.load(await convertDocxToPdf(filePath));
  expect(pdf.getPageCount()).toBe(1);
}, 30000);

for (const region of ['MOSCOW', 'MOSCOW_OBLAST'] as const) {
  for (const withExtension of [false, true]) {
    const executor = withExtension
      ? { name: 'Проверкина Мария Александровна', phone: '+7 495 123-4567', extension: '025' }
      : { name: 'Бурнацкая Ирина', phone: '+7 495 225-7127' };
    const additionalData = {
      executor: JSON.stringify(executor),
      requestDate: '2027-01-03',
      requestNumberMiddle: '007',
      ...(withExtension && {
        cadastralNumbers: '50:01:1234567',
        chemicals: 'диоксид азота и пыль',
        administrationName: 'Администрация города Тестограда',
        municipalDistrict: 'района Ясенево',
        vodokanalName: 'АО «Тестовые воды»',
      }),
    };
    for (const inquiry of getInquiriesByRegion(region)) {
      test(`${inquiry.id} — ${withExtension ? 'с добавочным' : 'старая заявка без добавочного'}`, async () => {
        const project = {
          objectName: 'Участок «А & Б» <сети>',
          objectAddress: withExtension ? 'Тестоград, ул. Новая, д. 5' : 'Резервный адрес',
          inquiryAddress: withExtension ? null : 'Тестоград, ул. Садовая, д. 17',
        };
        const service = new InquiryRequestsService({
          project: { findUnique: async () => project },
          inquiryRequest: {
            findUnique: async () => ({ region, additionalData }),
            update: async () => ({}),
          },
        } as any);
        // Проверяем реальный DOCX до конвертации, без запуска LibreOffice и подключения к БД.
        let xml = '';
        Object.assign(service, {
          templateDir: join(import.meta.dir, '../templates'),
          outputDir,
          processGeneratedDocument: async ({ buffer, fileName }: InquiryResult, { id }: InquiryType) => {
            expect(fileName).toBe(`ЭА-1-007-27-${inquiry.order}.docx`);
            const zip = new PizZip(buffer);
            xml = zip.file('word/document.xml')!.asText();
            expect(zip.file(/^word\/footer\d+\.xml$/).some(f => f.asText().includes('NUMPAGES'))).toBe(true);
            return { inquiryId: id };
          },
        });
        const result = await service.generate('test', [inquiry.id]);
        expect(result.errors).toBeUndefined();
        expect(XMLValidator.validate(xml)).toBe(true);
        const textOf = (part: string) => [...part.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)].map(m => m[1]).join('');
        const rawParagraphs = xml.match(/<w:p\b[^>]*>(?:(?!<w:p\b)[\s\S])*?<\/w:p>/g)!;
        const paragraphs = rawParagraphs.map(textOf).filter(Boolean);
        const header = `03.01.2027  №  ЭА-1-007-27-${inquiry.order}`;
        expect(paragraphs.filter(p => p.includes('ЭА-1-'))).toEqual([header, header]);
        expect(paragraphs.filter(p => p.startsWith('Исполнитель:'))).toHaveLength(1);
        expect(paragraphs.slice(-2)).toEqual([
          `Исполнитель: ${executor.name}`,
          executor.phone + (withExtension ? ', доб. 025' : ''),
        ]);
        const cgms = inquiry.id.startsWith('CGMS');
        expect(xml.match(/<w:tbl\b/g) ?? []).toHaveLength(cgms ? 1 : 0);
        expect(paragraphs.includes('КПП')).toBe(cgms);
        expect(paragraphs.slice(0, -2).filter(p => p.includes('+7'))).toEqual(cgms ? ['+7 495 225-7127'] : []);
        const body = paragraphs.join('\n');
        const objectName = 'Участок «А &amp; Б» &lt;сети&gt;';
        const address = project.inquiryAddress ?? project.objectAddress;
        const request = rawParagraphs.find(p => textOf(p).startsWith('Прошу') && textOf(p).includes('изысканиям по объекту:'))!;
        const boldFields = request.match(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g)!
          .filter(run => run.includes('<w:b/>'))
          .map(run => textOf(run).replace(/\.$/, ''))
          .filter(Boolean);
        // Вводная фраза ДПиООС не должна стать жирной вместе с названием.
        const title = inquiry.id.startsWith('MINPRIRODY') ? objectName : `«${objectName}»`;
        expect(boldFields).toEqual(cgms ? [title, address] : [address, title]);
        expect(body).not.toContain('Резервный адрес');
        expect(body).not.toMatch(/Куровское|Селигерск|Дорогомилово|Нерская|Барклая|Отрадное|Штефанова|Ермолов|доб\.114|50:24:0070101/);
        const attachments = rawParagraphs.findIndex(p => textOf(p) === 'Приложение:');
        expect(attachments).toBeGreaterThan(0);
        const tail = rawParagraphs.slice(attachments);
        const director = tail.findIndex(p => p.includes('Директор'));
        expect(director).toBeGreaterThan(1);
        expect(tail[director - 1]).not.toContain('<w:keepNext');
        expect(tail[director]).toContain('Подпись-печать');
        expect(tail[director]).toContain('<wp:positionV relativeFrom="line">');
        expect(tail[director]).toContain('<w:keepNext/>');
        expect(tail[director + 1]).toContain('Исполнитель:');
        expect(tail[director + 1]).toContain('<w:keepNext/>');
        expect(tail[director + 2]).toContain(executor.phone);
        if (withExtension && region === 'MOSCOW_OBLAST' && !['MINPRIRODY_MO', 'CGMS_CLIMATE_MO'].includes(inquiry.id)) {
          expect(body).toContain('Кадастровые кварталы: 50:01:1234567');
        }
        if (withExtension && inquiry.id.startsWith('CGMS')) expect(body).toContain('диоксид азота и пыль');
        if (withExtension && inquiry.id === 'ADMINISTRATION') expect(body).toContain('Администрация города Тестограда');
        if (withExtension && inquiry.id === 'VODOKANAL') expect(body).toContain('АО «Тестовые воды»');
        if (withExtension && inquiry.id === 'UPRAVA') expect(body).toContain('района Ясенево');
      });
    }
  }
}
