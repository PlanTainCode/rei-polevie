/**
 * Генератор справки ГУ КН МО (Главное управление культурного наследия МО)
 * Шаблон: 1. ГУ КН МО.docx
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as GuKnMoGeneratorParams, InquiryResult as GuKnMoGeneratorResult } from './inquiry-document';

export const generateGuKnMoInquiry = createInquiryGenerator('ГУ_КН_МО');
