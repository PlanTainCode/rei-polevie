/**
 * Генератор справки Департамент ЖКХ
 * Шаблон: 6. Департамент ЖКХ.docx
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as ZhkhGeneratorParams, InquiryResult as ZhkhGeneratorResult } from './inquiry-document';

export const generateZhkhInquiry = createInquiryGenerator('ДепЖКХ');
