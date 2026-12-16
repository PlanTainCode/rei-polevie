/**
 * Генератор справки Комитет ветеринарии г. Москвы
 * Шаблон: 3. Комитет ветеринарии г.Москвы.docx
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as VetGeneratorParams, InquiryResult as VetGeneratorResult } from './inquiry-document';

export const generateVetInquiry = createInquiryGenerator('Ветеринария');
