/**
 * Генератор справки МВК ЗСО (Межведомственная комиссия по ЗСО)
 * Шаблон: 4. МВК ЗСО.docx
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as MvkGeneratorParams, InquiryResult as MvkGeneratorResult } from './inquiry-document';

export const generateMvkInquiry = createInquiryGenerator('МВК_ЗСО');
