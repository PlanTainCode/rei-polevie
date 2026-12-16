/**
 * Генератор справки МВК ЗСО (Московская область)
 * Шаблон: 4. МВК ЗСО.docx
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as MvkMoGeneratorParams, InquiryResult as MvkMoGeneratorResult } from './inquiry-document';

export const generateMvkMoInquiry = createInquiryGenerator('МВК_ЗСО_МО');
