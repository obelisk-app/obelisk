'use client';

import { useMessageZapTarget } from '@/hooks/chat/zaps/useMessageZapForm';
import MessageZapDialog from './MessageZapDialog';

/** The zap dialog for a message or a person, open while the zap store has a target; a new target starts a fresh form. */
export default function MessageZapModal() {
  const { target, close, requestId } = useMessageZapTarget();
  if (!target) return null;
  return <MessageZapDialog key={requestId} target={target} close={close} />;
}
