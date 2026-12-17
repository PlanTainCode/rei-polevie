/**
 * Генератор справки ЦГМС-Р фон-климат (Московская область)
 * Шаблон: 7. ЦГМС-Р фон-климат.docx
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as CgmsMoGeneratorParams, InquiryResult as CgmsMoGeneratorResult } from './inquiry-document';

export const generateCgmsMoInquiry = createInquiryGenerator('ЦГМС_МО', { keepRequisites: true });
