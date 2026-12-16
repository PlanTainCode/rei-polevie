/**
 * Генератор справки Мин Экологии ЗСО (Московская область)
 * Шаблон: 8. Мин Экологии ЗСО.docx
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as MinEcologyGeneratorParams, InquiryResult as MinEcologyGeneratorResult } from './inquiry-document';

export const generateMinEcologyInquiry = createInquiryGenerator('МинЭкологии');
