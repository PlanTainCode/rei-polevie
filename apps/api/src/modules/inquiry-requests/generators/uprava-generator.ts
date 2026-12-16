/**
 * Генератор справки Управа района
 * Шаблон: 7. Управа района.docx
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as UpravaGeneratorParams, InquiryResult as UpravaGeneratorResult } from './inquiry-document';

export const generateUpravaInquiry = createInquiryGenerator('Управа');
