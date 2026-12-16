/**
 * Генератор справки КЛХ (Комитет лесного хозяйства МО)
 * Шаблон: 6. КЛХ.docx
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as KlhGeneratorParams, InquiryResult as KlhGeneratorResult } from './inquiry-document';

export const generateKlhInquiry = createInquiryGenerator('КЛХ');
