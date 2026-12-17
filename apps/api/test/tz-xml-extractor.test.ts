import { expect, test } from 'bun:test';
import { ConfigService } from '@nestjs/config';
import { TzXmlExtractorService } from '../src/modules/technical-tasks/tz-xml-extractor.service';
import { createEmptyModel } from '../src/modules/technical-tasks/tz-xml';

test('импорт Word переносит объект и сохраняет типовые требования нового ЗИИ', async () => {
  const extractor = new TzXmlExtractorService(new ConfigService());
  Object.assign(extractor, {
    extractTextFromDocument: async () => 'Объект связи. ГОСТ 5180-2015',
    chat: async () => JSON.stringify({ objectName: 'Объект связи', normativeDocuments: ['ГОСТ 5180-2015'] }),
  });
  const { model } = await extractor.extractModel('test.docx');
  expect(model.object.name).toBe('Объект связи');
  expect(model.requirements).toEqual(createEmptyModel().requirements);
  expect(model.provenance?.['requirements.usedNorms']).toBe('default');
  expect(model.enabled).toMatchObject({
    suggestionsRecommendation: false, archivalMaterials: false, modelFormat: false, usedNorms: true,
  });
});
