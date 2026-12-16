import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { XMLValidator } from 'fast-xml-parser';
import PizZip from 'pizzip';
import { InquiryRequestsService } from '../src/modules/inquiry-requests/inquiry-requests.service';
import { getInquiriesByRegion, type InquiryType } from '../src/modules/inquiry-requests/inquiry-requests.types';
import { parseExecutor, type InquiryResult } from '../src/modules/inquiry-requests/generators/inquiry-document';

const outputDir = mkdtempSync(join(tmpdir(), 'inquiry-test-'));
afterAll(() => rmSync(outputDir, { recursive: true, force: true }));

test('старое текстовое ФИО, пустые данные и ведущие нули добавочного', () => {
  expect(parseExecutor('Иванова Анна')[0]?.name).toBe('Иванова Анна');
  expect(parseExecutor('null')).toEqual([]);
  expect(parseExecutor(JSON.stringify({ name: ' Анна ', extension: 'доб. 007' })))
    .toEqual([{ name: 'Анна', phone: '', extension: '007' }]);
});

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
          objectAddress: 'Резервный адрес',
          inquiryAddress: 'Тестоград, ул. Садовая, д. 17',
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
          processGeneratedDocument: async ({ buffer }: InquiryResult, { id }: InquiryType) => {
            const zip = new PizZip(buffer);
            xml = zip.file('word/document.xml')!.asText();
            expect(zip.file(/^word\/footer\d+\.xml$/).some(f => f.asText().includes('NUMPAGES'))).toBe(true);
            return { inquiryId: id };
          },
        });
        const result = await service.generate('test', [inquiry.id]);
        expect(result.errors).toBeUndefined();
        expect(XMLValidator.validate(xml)).toBe(true);
        const paragraphs = [...xml.matchAll(/<w:p\b[^>]*>(?:(?!<w:p\b)[\s\S])*?<\/w:p>/g)]
          .map(([p]) => [...p.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)].map(m => m[1]).join(''))
          .filter(Boolean);
        const header = `03.01.2027  №  ЭА-1-007-27-${inquiry.order}`;
        expect(paragraphs.filter(p => p.includes('ЭА-1-'))).toEqual([header, header]);
        expect(paragraphs.filter(p => p.startsWith('Исполнитель:'))).toHaveLength(1);
        expect(paragraphs.slice(-2)).toEqual([
          `Исполнитель: ${executor.name}`,
          executor.phone + (withExtension ? ', доб. 025' : ''),
        ]);
        expect(paragraphs.slice(0, -2).filter(p => p.includes('+7'))).toEqual(['+7 495 225-7127']);
        const body = paragraphs.join('\n');
        expect(body).toContain('Участок «А &amp; Б» &lt;сети&gt;');
        expect(body).toContain(project.inquiryAddress);
        expect(body).not.toMatch(/Куровское|Селигерск|Дорогомилово|Нерская|Барклая|Отрадное|Штефанова|Ермолов|доб\.114|50:24:0070101/);
        expect(xml).toContain('Подпись-печать');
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
