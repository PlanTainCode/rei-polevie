/**
 * Генератор справки ДепТорговли Москвы
 * Шаблон: 5. ДепТорговли Москвы.docx
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as TradeGeneratorParams, InquiryResult as TradeGeneratorResult } from './inquiry-document';

export const generateTradeInquiry = createInquiryGenerator('ДепТорговли');
