import { expect, test } from 'bun:test';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import { basename, join } from 'path';
import { randomUUID } from 'crypto';
import { TechnicalTasksService } from '../src/modules/technical-tasks/technical-tasks.service';
import { buildSampleModel, SAMPLE_IMAGE_BASE64 } from './fixtures/tz-xml-sample-model';

test('копия сохраняет ручные данные и собственные файлы после удаления оригинала', async () => {
  const id = randomUUID();
  const model = buildSampleModel();
  const root = join(process.cwd(), 'uploads');
  const files = new Set<string>();
  const sourceFileUrl = `technical-tasks/${id}.xml`;
  const contract = model.initiationDocuments.documents[0].files[0];
  contract.fileUrl = `technical-tasks/attachments/${id}-contract.pdf`;
  model.researchers[0].contract.files = [{ ...contract }];
  const image = model.boundaries.images[0];
  image.fileUrl = `technical-tasks/attachments/${id}-plan.png`;
  const original = {
    id, name: 'Дом 1', companyId: 'company', createdById: 'author', status: 'COMPLETED',
    source: 'DESIGN_XML', xmlData: model, sourceFileUrl, sourceFileName: 'Основание.xml',
    sourceFileType: 'xml', xmlFileUrl: null as string | null, extractedData: null,
  };
  const records = new Map([[id, original]]);
  const service: TechnicalTasksService = Object.assign(Object.create(TechnicalTasksService.prototype), {
    attachmentsDir: join(root, 'technical-tasks/attachments'), xmlDir: join(root, 'technical-tasks/xml'),
    prisma: {
      companyMember: { findFirst: async () => ({ companyId: 'company', role: 'OWNER' }) },
      technicalTask: {
        findUnique: async ({ where }: { where: { id: string } }) => records.get(where.id),
        create: async ({ data }: { data: typeof original }) => {
          records.set(data.id, data);
          files.add(data.sourceFileUrl);
          files.add(data.xmlData.boundaries.images[0].fileUrl);
          files.add(data.xmlData.initiationDocuments.documents[0].files[0].fileUrl);
          return { id: data.id };
        },
        update: async ({ where, data }: { where: { id: string }; data: Partial<typeof original> }) => {
          if (data.xmlFileUrl) files.add(data.xmlFileUrl);
          Object.assign(records.get(where.id)!, data);
        },
        delete: async ({ where }: { where: { id: string } }) => records.delete(where.id),
      },
    },
  });
  try {
    await mkdir(join(root, 'technical-tasks/attachments'), { recursive: true });
    await mkdir(join(root, 'technical-tasks/xml'), { recursive: true });
    for (const [url, bytes] of [
      [sourceFileUrl, Buffer.from('<Document/>')], [contract.fileUrl, Buffer.from('contract')],
      [image.fileUrl, Buffer.from(SAMPLE_IMAGE_BASE64, 'base64')],
    ] as const) {
      files.add(url);
      await writeFile(join(root, url), bytes);
    }
    const { id: copyId } = await service.copy(id, 'Дом 2', 'editor');
    const copy = records.get(copyId)!;
    expect(copy).toMatchObject({ name: 'Дом 2', status: 'DRAFT', createdById: 'editor', source: 'DESIGN_XML' });
    expect(copy.xmlData.requirements).toEqual(model.requirements);
    expect(copy.xmlData.availableDocuments).toEqual(model.availableDocuments);
    const copiedContract = copy.xmlData.researchers[0].contract.files[0];
    expect(copiedContract).toEqual(copy.xmlData.initiationDocuments.documents[0].files[0]);
    expect(copiedContract.fileUrl).not.toBe(contract.fileUrl);
    const edited = structuredClone(copy.xmlData);
    edited.object.name = 'Объект по новому адресу';
    await service.update(copyId, { xmlData: edited as never }, 'editor');
    expect(original.xmlData.object.name).not.toBe(edited.object.name);
    await service.delete(id, 'author');
    const source = await service.getFilePath(copyId, 'source', 'editor');
    expect(await readFile(source.path, 'utf8')).toBe('<Document/>');
    const attachment = await service.getAttachmentPath(copyId, basename(copiedContract.fileUrl), 'editor');
    expect(await readFile(attachment, 'utf8')).toBe('contract');
    await service.generate(copyId, 'editor');
    const xml = await service.getXmlPath(copyId, 'editor');
    const content = await readFile(xml.path, 'utf8');
    expect(xml.fileName).toBe('ЗИИ_Дом 2.xml');
    expect(content).toContain(edited.object.name);
    expect(content).toContain(SAMPLE_IMAGE_BASE64);
  } finally {
    await Promise.all([...files].map((url) => rm(join(root, url), { force: true })));
  }
});

test('недоступное вложение прерывает копирование и убирает подготовленные файлы', async () => {
  const id = randomUUID();
  const model = buildSampleModel();
  const url = `technical-tasks/attachments/${id}-contract.pdf`;
  model.initiationDocuments.documents[0].files[0].fileUrl = url;
  model.boundaries.images[0].fileUrl = `technical-tasks/attachments/${id}-missing.png`;
  const uploads = join(process.cwd(), 'uploads');
  let created = false;
  const rolledBack: string[] = [];
  const service: TechnicalTasksService = Object.assign(Object.create(TechnicalTasksService.prototype), {
    findById: async () => ({ id, xmlData: JSON.parse(JSON.stringify(model)), status: 'DRAFT' }),
    prisma: { technicalTask: { create: async () => { created = true; } } },
    deleteFile: async (copiedUrl: string) => {
      rolledBack.push(copiedUrl);
      await rm(join(uploads, copiedUrl));
    },
  });
  await mkdir(join(uploads, 'technical-tasks/attachments'), { recursive: true });
  await writeFile(join(uploads, url), 'contract');
  try {
    await expect(service.copy(id, 'Второй адрес', 'user')).rejects.toThrow('не найден');
    expect(created).toBe(false);
    expect(rolledBack).toHaveLength(1);
    expect(rolledBack[0]).not.toBe(url);
    expect(await readFile(join(uploads, url), 'utf8')).toBe('contract');
  } finally {
    await rm(join(uploads, url), { force: true });
  }
});
