/**
 * Генератор справки ЦГМС (фон-климат)
 * Шаблоны: 0. ЦГМС-Р фон-климат.docx (Москва), 7. ЦГМС-Р фон-климат.docx (МО)
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as CgmsGeneratorParams, InquiryResult as CgmsGeneratorResult } from './inquiry-document';

export const generateCgmsInquiry = createInquiryGenerator('ЦГМС', { keepRequisites: true });
