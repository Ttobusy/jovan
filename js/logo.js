// The JOVAN lettering: five letters cut from one stroke, one arc and one
// straight line. The J is a bowl, the N is the same bowl turned over, V and A
// are one chevron facing two ways, and a small sun stands where A has its bar.
export const WORD_BOX = '-1 0 223 40';
export const WORD_PATH = 'M26 0V25.5a12 12 0 0 1-24 0M46.5 20a17.5 17.5 0 1 0 35 0a17.5 17.5 0 1 0-35 0M97.6-1L115 36L132.4-1M136.6 41L154 4L171.4 41M189 40V17.5a15 15 0 0 1 30 0V40';
export const WORD_SUN = [154, 30.5, 4.2];
export const MARK_PATH = 'M26 3V17.5a10.5 10.5 0 0 1-21 0';

export const wordmark = (cls = 'wordmark') => `<svg class="${cls}" viewBox="${WORD_BOX}" aria-hidden="true" focusable="false"><path d="${WORD_PATH}" fill="none" stroke="currentColor" stroke-width="5" stroke-miterlimit="8"/><circle class="logo-sun" cx="${WORD_SUN[0]}" cy="${WORD_SUN[1]}" r="${WORD_SUN[2]}"/></svg>`;
export const mark = (size = 26) => `<svg class="brand-mark" viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true" focusable="false"><path d="${MARK_PATH}" fill="none" stroke="currentColor" stroke-width="4"/><circle class="logo-sun" cx="15.5" cy="14.5" r="4.6"/></svg>`;
