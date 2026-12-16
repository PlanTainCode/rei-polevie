/**
 * Генератор справки ДКН (Департамент культурного наследия) г. Москвы
 * Шаблон: 2. ДКН г.Москвы.docx
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as DknGeneratorParams, InquiryResult as DknGeneratorResult } from './inquiry-document';

export const generateDknInquiry = createInquiryGenerator('ДКН');
