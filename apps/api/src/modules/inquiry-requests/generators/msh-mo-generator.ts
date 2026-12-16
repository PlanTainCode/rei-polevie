/**
 * Генератор справки МСХ МО (Министерство сельского хозяйства МО - ветеринария)
 * Шаблон: 2. МСХ МО (ветеринария).docx
 */

import { createInquiryGenerator } from './inquiry-document';
export type { Executor, InquiryParams as MshMoGeneratorParams, InquiryResult as MshMoGeneratorResult } from './inquiry-document';

export const generateMshMoInquiry = createInquiryGenerator('МСХ_МО');
