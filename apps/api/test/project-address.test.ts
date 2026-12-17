import 'reflect-metadata';
import { expect, test } from 'bun:test';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ProjectsService } from '../src/modules/projects/projects.service';
import { resolveProgramIeiLocation12 } from '../src/modules/word/program-iei/precise-location';
import { buildReportIeiFillData } from '../src/modules/word/report-iei/build-fill-data';
import { emptyReportIeiSection1AiData } from '../src/modules/ai/report-iei/section-1';

const moscow = 'г. Москва, ул. Садовая, д. 7';
const oblast = 'Московская область, г. Одинцово, ул. Лесная, д. 2';

function fixture(role = 'WORKER', companyId: string | null = 'company') {
  const project = {
    id: 'p', companyId: 'company', createdById: 'author', objectAddress: moscow,
    objectAddressManual: false, inquiryAddress: 'Старый адрес', tzFileUrl: 'initial.docx',
    processedAt: null, objectName: 'Объект',
  };
  const inquiry = { region: 'MOSCOW', selectedInquiries: ['DKN'], additionalData: { executor: 'Анна' } };
  const prisma = {
    companyMember: { findFirst: async () => companyId ? { companyId, role } : null },
    project: {
      findUnique: async () => ({ ...project }),
      update: async ({ data }: any) => Object.assign(project, data),
      updateMany: async ({ where, data }: any) => {
        if (where.objectAddressManual !== project.objectAddressManual) return { count: 0 };
        Object.assign(project, data);
        return { count: 1 };
      },
    },
    inquiryRequest: {
      updateMany: async ({ where, data }: any) => {
        expect(where.projectId).toBe(project.id);
        if (where.region.not !== inquiry.region) Object.assign(inquiry, data);
      },
    },
    $transaction: (ops: Promise<unknown>[]) => Promise.all(ops),
  };
  const ai = {
    extractObjectAddress: async () => oblast,
    extractClientName: async () => '', extractClientAddress: async () => '',
    determineObjectPurpose: async () => '', matchServicesFromOrder: async () => [],
    formatAddressForInquiries: async () => 'Автоматический адрес',
  };
  const parser = { parseDocument: async () => ({
    rawText: 'Обновлённое задание', extractedData: { objectName: 'Новый объект', address: oblast },
  }) };
  const service = new ProjectsService(prisma as any, {} as any, ai as any, parser as any, {} as any, {} as any);
  return { service, project, inquiry, ai };
}

test('изменение адреса сбрасывает старую версию для справок и меняет ведомства только при смене региона', async () => {
  const { service, project, inquiry } = fixture();
  await service.updateAddress('p', '  г. Москва,\n  ул. Южная, д. 1  ', 'author');
  expect(project.objectAddress).toBe('г. Москва, ул. Южная, д. 1');
  expect(project.inquiryAddress).toBeNull();
  expect(inquiry.selectedInquiries).toEqual(['DKN']);
  await service.updateAddress('p', oblast, 'author');
  expect(inquiry).toEqual({ region: 'MOSCOW_OBLAST', selectedInquiries: [], additionalData: { executor: 'Анна' } });
  await service.updateAddress('p', moscow, 'author');
  expect(inquiry.region).toBe('MOSCOW');
});

for (const role of ['OWNER', 'ADMIN', 'MANAGER', 'WORKER']) {
  test(`${role} может изменить адрес объекта своей компании, созданного другим сотрудником`, async () => {
    const { service, project } = fixture(role);
    await service.updateAddress('p', oblast, 'other');
    expect(project.objectAddress).toBe(oblast);
    expect(project.objectAddressManual).toBe(true);
    if (role === 'MANAGER' || role === 'WORKER') {
      await expect(service.update('p', { name: 'Новое название' }, undefined, 'other')).rejects.toThrow(ForbiddenException);
    }
  });
}

test('без членства или из другой компании адрес изменить нельзя', async () => {
  for (const companyId of [null, 'another-company']) {
    const { service, project, inquiry } = fixture('OWNER', companyId);
    await expect(service.updateAddress('p', oblast, 'other')).rejects.toThrow(ForbiddenException);
    expect(project.objectAddress).toBe(moscow);
    expect(inquiry.region).toBe('MOSCOW');
  }
});

test('нельзя сохранить пустой адрес', async () => {
  const { service, project } = fixture();
  await expect(service.updateAddress('p', '  ', 'author')).rejects.toThrow(BadRequestException);
  expect(project.objectAddressManual).toBe(false);
  expect(project.objectAddress).toBe(moscow);
});

test('повторная обработка и новое ТЗ сохраняют ручной адрес и обновляют прочие данные', async () => {
  const { service, project } = fixture();
  await service.updateAddress('p', moscow, 'author');
  await service.processDocuments('p');
  expect(project.objectAddress).toBe(moscow);
  project.tzFileUrl = ''; // У фикстуры нет старого файла на диске.
  await service.regenerateFromTz('p', { filename: 'new.docx', originalname: 'new.docx' } as Express.Multer.File, 'author');
  expect(project.objectAddress).toBe(moscow);
  expect(project.inquiryAddress).toBeNull();
  expect(project.objectName).toBe('Новый объект');
});

test('ручной адрес побеждает, даже когда фоновое распознавание уже началось', async () => {
  const { service, project, ai } = fixture();
  ai.formatAddressForInquiries = async () => {
    await service.updateAddress('p', moscow, 'author');
    return 'Устаревший результат ИИ';
  };
  await service.processDocuments('p');
  expect(project.processedAt).toBeInstanceOf(Date);
  expect(project.objectAddress).toBe(moscow);
  expect(project.inquiryAddress).toBeNull();
});

test('без ручного ввода по-прежнему действуют автоматические адреса', async () => {
  const { service, project } = fixture();
  await service.processDocuments('p');
  expect(project.objectAddress).toBe(oblast);
  expect(project.inquiryAddress).toBe('Автоматический адрес');
});

test('ручной адрес в программах и отчёте приоритетнее старого адреса из названия и ТЗ', () => {
  const objectName = 'Здание по адресу: ' + moscow;
  const params = { objectName, objectLocation: moscow, projectAddress: oblast };
  expect(resolveProgramIeiLocation12(params)).toBe(moscow);
  expect(resolveProgramIeiLocation12({ ...params, objectAddressManual: true })).toBe(oblast);
  const report = buildReportIeiFillData({
    objectName, objectAddress: oblast, objectAddressManual: true,
    extras: { ...emptyReportIeiSection1AiData(), locationText: moscow },
    section1: null, operator: {}, orderFlags: null,
  });
  expect(report.locationText).toBe(oblast);
  expect(report.isMoscow).toBe(false);
});
