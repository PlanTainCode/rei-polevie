/**
 * Генератор справки ДПиООС Москвы (Департамент природопользования)
 * Шаблон: 1. ДПиООС Москвы.docx
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as DpioosGeneratorParams, InquiryResult as DpioosGeneratorResult } from './inquiry-document';

export const generateDpioosInquiry = createInquiryGenerator('ДПиООС');
