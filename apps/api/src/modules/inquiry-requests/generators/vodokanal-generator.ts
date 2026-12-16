/**
 * Генератор справки Водоканал местный
 * Шаблон: 3. Водоканал местный.docx
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as VodokanalGeneratorParams, InquiryResult as VodokanalGeneratorResult } from './inquiry-document';

export const generateVodokanalInquiry = createInquiryGenerator('Водоканал');
