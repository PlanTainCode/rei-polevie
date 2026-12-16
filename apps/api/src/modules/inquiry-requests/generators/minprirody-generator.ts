/**
 * Генератор справки МинПрироды РФ
 * Шаблон: 8. МинПрироды РФ.docx
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as MinprirodaGeneratorParams, InquiryResult as MinprirodaGeneratorResult } from './inquiry-document';

export const generateMinprirodaInquiry = createInquiryGenerator('МинПрироды');
