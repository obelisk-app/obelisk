/**
 * The phone channel's reply jump: bring the quoted message into the middle of
 * the view and tint it briefly with the stylesheet's `.msg-flash`. Nothing
 * happens when the message is not on the page (not loaded yet).
 */

import { flashMessage } from '@/services/chat/timeline/message-flash';

/** How long the tint stays on the message a reply quote jumped to. */
const REPLY_FLASH_MS = 1200;

export function flashMobileMessage(quote: Element, messageId: string, ms: number = REPLY_FLASH_MS): boolean {
  return flashMessage(quote, messageId, ms, true);
}
