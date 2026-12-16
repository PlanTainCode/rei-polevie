/**
 * Генератор справки Администрация муниципального образования (МО)
 * Шаблон: 5. Адм-я.docx
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as AdministrationGeneratorParams, InquiryResult as AdministrationGeneratorResult } from './inquiry-document';

export const generateAdministrationInquiry = createInquiryGenerator('Администрация');
