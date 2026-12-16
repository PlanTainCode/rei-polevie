/**
 * Генератор справки МинПрироды РФ (Московская область)
 * Шаблон: 9. МинПрироды РФ.docx (запросы мо)
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as MinprirodaMoGeneratorParams, InquiryResult as MinprirodaMoGeneratorResult } from './inquiry-document';

export const generateMinprirodaMoInquiry = createInquiryGenerator('МинПриродыМО');
