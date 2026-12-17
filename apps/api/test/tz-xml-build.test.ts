import { expect, test } from 'bun:test';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { buildTzXml, createEmptyModel, missingTypicalNorms, validateModel, crc32Hex } from '../src/modules/technical-tasks/tz-xml';
import { buildSampleModel, SAMPLE_IMAGE_BASE64, SAMPLE_IMAGE_URL } from './fixtures/tz-xml-sample-model';

test('пустая модель не проходит проверку и называет обязательные блоки', () => {
  const issues = validateModel(createEmptyModel());
  const blocks = new Set(issues.map((i) => i.blockId));
  expect(blocks.has('requisites')).toBe(true);
  expect(blocks.has('object')).toBe(true);
  expect(blocks.has('boundaries')).toBe(true);
  expect(blocks.has('dangerous')).toBe(true);
  expect(blocks.has('initiationDocuments')).toBe(true);
  expect(blocks.has('availableDocuments')).toBe(true);
});

test('новое ЗИИ получает типовые требования и представителя застройщика, правки остаются в своём задании', () => {
  const model = createEmptyModel();
  const q = model.requirements;
  expect(model.enabled).toMatchObject({
    suggestionsRecommendation: false, archivalMaterials: false, modelFormat: false, usedNorms: true,
  });
  expect(q.scientificSupport.paragraphs).toEqual(['Не требуется']);
  expect(q.accuracySecurity.paragraphs).toHaveLength(3);
  expect(q.accuracySecurity.paragraphs[2]).toContain('ГОСТ Р 8.000-2015');
  expect(q.forecastChangesNaturalConditions.paragraphs[0]).toContain('опасных гидрометеорологических процессов');
  expect(q.controlQuality.inside?.paragraphs).toHaveLength(3);
  expect(q.compositionOrderTransfer.paragraphs).toHaveLength(5);
  const xml = new XMLParser().parse(buildTzXml(model, { images: {} }));
  const req = xml.Document.Content.Requirements;
  expect(req.CompositionOrderTransfer.Text).toEqual(q.compositionOrderTransfer.paragraphs);
  expect(req.ControlQuality.OutsideControlQuality.Description.Text).toBe('Внешний контроль осуществляется застройщиком.');
  expect(req.ControlQuality.OutsideControlQuality.DeveloperControl.Representative).toEqual({
    Surname: 'Кондратов', Name: 'Дмитрий', Patronymic: 'Петрович', Email: 'mgts@mgts.ru',
  });
  q.controlQuality.outside!.representatives[0].surname = 'Иванов';
  q.compositionOrderTransfer.paragraphs[0] = 'По договору';
  const edited = buildTzXml(model, { images: {} });
  expect(edited).toContain('<Surname>Иванов</Surname>');
  expect(edited).toContain('<Text>По договору</Text>');
  const next = createEmptyModel().requirements;
  expect(next.controlQuality.outside!.representatives[0].surname).toBe('Кондратов');
  expect(next.compositionOrderTransfer.paragraphs[0]).toContain('инженерно-гидрометеорологические');
});

test('новое ЗИИ получает 16 отдельных нормативов, в XML попадает отредактированный список', () => {
  const model = createEmptyModel();
  const norms = model.requirements.usedNorms;
  expect(model.enabled.usedNorms).toBe(true);
  expect(norms).toHaveLength(16);
  expect(norms.join(' ')).not.toContain('1387-ПП');
  expect(norms[15]).toContain('1386-ПП');
  expect(norms.every((norm) => !/^\s*[-–—]/.test(norm))).toBe(true);
  const [removed] = norms.splice(1, 1);
  norms.push('Документ заказчика');
  expect(missingTypicalNorms(norms)).toEqual([removed]);
  expect(missingTypicalNorms([...norms, removed])).toEqual([]);
  expect(createEmptyModel().requirements.usedNorms[1]).toBe(removed);
  const doc = new XMLParser().parse(buildTzXml(model, { images: {} }));
  expect(doc.Document.Content.Requirements.UsedNorms.UsedNorm).toEqual(norms);
});

test('заполненная модель проходит проверку', () => {
  const issues = validateModel(buildSampleModel());
  expect(issues).toEqual([]);
});

test('XML собирается, корректен и содержит ключевые разделы в порядке схемы', () => {
  const xml = buildTzXml(buildSampleModel(), { images: { [SAMPLE_IMAGE_URL]: SAMPLE_IMAGE_BASE64 } });
  expect(XMLValidator.validate(xml)).toBe(true);

  const doc = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@' }).parse(xml);
  expect(doc.Document['@xmlns:xsi']).toBe('http://www.w3.org/2001/XMLSchema-instance');
  expect(doc.Document['@xsi:noNamespaceSchemaLocation']).toBe('EngineeringSurveysTask-01-00.xsd');
  expect(doc.Document['@TypeCode']).toBe('05.01');
  expect(doc.Document['@VersionNumber']).toBe('1');
  expect(doc.Document.Content['@SchemaVersion']).toBe('01.00');
  expect(doc.Document.Requisites.Number).toBe('801-69-26-ЗИИ-1');
  expect(doc.Document.Requisites.Authors.Author.Representatives.Representative['@FunctionalRole']).toBe('Утверждено');
  expect(doc.Document.Content.ObjectInfo.OKS['@ObjectStatus']).toBe('Проектируемый');
  expect(doc.Document.Content.ObjectInfo.OKS.ArealOKS.Foundation.SingleMaterial).toBe('Железобетон');
  expect(doc.Document.Content.ObjectInfo.ArealObject.ShootingScale).toBe('1:500');
  expect(doc.Document.Content.BoundariesArealLinear.AreasImages.Image.ImageData).toBe(SAMPLE_IMAGE_BASE64);
  expect(doc.Document.Content.DangerousNaturalProcesses.PermafrostSoils).toBe('нет');
  expect(doc.Document.Content.Ecology.ExistingPollutionSources.Text).toBe('Проезжая часть автомобильных дорог, места парковки автотранспорта – выбросы загрязняющих веществ');
  expect(doc.Document.Content.Ecology.PlannedPollutionSources.Text).toEqual([
    '- период строительства: строительная техника и механизмы - выбросы загрязняющих веществ.',
    '- период эксплуатации: места парковки автотранспорта – выбросы загрязняющих веществ: азота диоксид, азота оксид, сажа, ангидрид сернистый, углерода оксид, бензин, бенз(а)пирен, формальдегид.',
  ]);

  // порядок разделов Content
  const order = Object.keys(doc.Document.Content).filter((k) => !k.startsWith('@'));
  expect(order).toEqual([
    'ObjectInfo',
    'SurveysInitiationDocuments',
    'ConstructionType',
    'Developer',
    'Researchers',
    'Purposes',
    'Tasks',
    'EngineeringSurveyStage',
    'EngineeringSurveyTypes',
    'Ecology',
    'BoundariesArealLinear',
    'DangerousNaturalProcesses',
    'Requirements',
    'AvailableDocuments',
  ]);
});

test('экспорт старого ТЗ по Окской разделяет грунт и подтопление, сохраняя ручные данные', () => {
  const model = createEmptyModel();
  const d = model.dangerous;
  d.processes = ['подтопление'];
  d.soils = ['просадочные', 'техногенные'];
  d.processesAdditional = { paragraphs: ['Техногенный грунт'] };
  d.soilsAdditional = { paragraphs: ['Описание изыскателя'] };
  const block = () => new XMLParser().parse(buildTzXml(model, { images: {} })).Document.Content.DangerousNaturalProcesses;
  expect(block()).toEqual({
    DangerousNaturalProcesses: { Process: 'подтопление' },
    PermafrostSoils: 'нет',
    SpecificSoils: { Soil: ['просадочные', 'техногенные'] },
    SpecificSoilsAdditional: { Text: 'Описание изыскателя' },
  });
  expect(d.processesAdditional.paragraphs).toEqual(['Техногенный грунт']);
  d.soils = [];
  d.processesAdditional.paragraphs = ['Техногенный грунт не выявлен'];
  expect(block().SpecificSoils).toBeUndefined();
  expect(block().DangerousNaturalProcessesAdditional.Text).toBe('Техногенный грунт не выявлен');
});

test('пустые значения не попадают в XML, числа с запятой нормализуются', () => {
  const m = buildSampleModel();
  m.object.areal.energyEfficiency = '';
  m.object.areal.foundation.load.soilLoad = '350,5';
  const xml = buildTzXml(m, { images: { [SAMPLE_IMAGE_URL]: SAMPLE_IMAGE_BASE64 } });
  expect(xml).not.toContain('<EnergyEfficiency');
  expect(xml).toContain('<SoilLoad>350.5</SoilLoad>');
});

test('застройщик и технический заказчик одновременно попадают в XML перед исполнителями', () => {
  const m = buildSampleModel();
  m.customerKind = 'BOTH';
  m.technicalCustomer = { ...m.researchers[0].organization, fullName: 'ООО «Технический заказчик»' };
  expect(validateModel(m)).toEqual([]);
  const xml = buildTzXml(m, { images: { [SAMPLE_IMAGE_URL]: SAMPLE_IMAGE_BASE64 } });
  expect(XMLValidator.validate(xml)).toBe(true);
  const content = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@' }).parse(xml).Document.Content;
  expect(content.Developer.Organization.FullName).toBe(m.developer.organization.fullName);
  expect(content.TechnicalCustomer.Organization.FullName).toBe(m.technicalCustomer.fullName);
  expect(content.TechnicalCustomer.Organization['@NOPRIZNumber']).toBe(m.technicalCustomer.noprizNumber);
  const keys = Object.keys(content);
  expect(keys.indexOf('TechnicalCustomer')).toBe(keys.indexOf('Developer') + 1);
  expect(keys.indexOf('Researchers')).toBe(keys.indexOf('TechnicalCustomer') + 1);
});

test('при выборе обеих сторон проверяются обе карточки, при выборе одной — только выбранная', () => {
  const m = buildSampleModel();
  m.customerKind = 'BOTH';
  m.developer.organization.inn = 'ошибка';
  m.technicalCustomer = { ...m.researchers[0].organization, noprizNumber: '' };
  const customerPaths = () => validateModel(m).filter(i => i.blockId === 'customer').map(i => i.path);
  expect(customerPaths()).toEqual(['developer.organization.inn', 'technicalCustomer.noprizNumber']);
  m.customerKind = 'DEVELOPER';
  expect(customerPaths()).toEqual(['developer.organization.inn']);
  let content = new XMLParser().parse(buildTzXml(m, { images: { [SAMPLE_IMAGE_URL]: SAMPLE_IMAGE_BASE64 } })).Document.Content;
  expect(content.Developer).toBeDefined();
  expect(content.TechnicalCustomer).toBeUndefined();
  m.customerKind = 'TECHNICAL_CUSTOMER';
  expect(customerPaths()).toEqual(['technicalCustomer.noprizNumber']);
  content = new XMLParser().parse(buildTzXml(m, { images: { [SAMPLE_IMAGE_URL]: SAMPLE_IMAGE_BASE64 } })).Document.Content;
  expect(content.Developer).toBeUndefined();
  expect(content.TechnicalCustomer).toBeDefined();
});

test('застройщик-физлицо может быть указан вместе с техническим заказчиком', () => {
  const m = buildSampleModel();
  m.customerKind = 'BOTH';
  m.developer.kind = 'PERSON';
  m.developer.person = { surname: 'Заказчиков', name: 'Алексей', postAddress: { ...m.developer.organization.address } };
  m.technicalCustomer = { ...m.researchers[0].organization };
  expect(validateModel(m)).toEqual([]);
  const content = new XMLParser().parse(buildTzXml(m, { images: { [SAMPLE_IMAGE_URL]: SAMPLE_IMAGE_BASE64 } })).Document.Content;
  expect(content.Developer.Person.Surname).toBe('Заказчиков');
  expect(content.Developer.Organization).toBeUndefined();
  expect(content.TechnicalCustomer.Organization.FullName).toBe(m.technicalCustomer.fullName);
});

test('crc32 совпадает с эталоном', () => {
  expect(crc32Hex(new TextEncoder().encode('123456789'))).toBe('CBF43926');
});
