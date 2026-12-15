import React, { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { useApp } from '../store/AppContext';
import type { Client } from '../types/domain';
import { formatWhatsAppUrl } from '../utils/format';
import { BottomSheet, Button } from './ui';

interface WhatsAppPreviewSheetProps {
  open: boolean;
  onClose: () => void;
  client: Client | null;
  templateKey: string;
  initialText: string;
  title?: string;
  onOpened?: (finalText: string) => void;
}

export const WhatsAppPreviewSheet: React.FC<WhatsAppPreviewSheetProps> = ({
  open,
  onClose,
  client,
  templateKey,
  initialText,
  title = 'Message preview',
  onOpened,
}) => {
  const { logClientMessage, showToast } = useApp();
  const [text, setText] = useState(initialText);

  useEffect(() => {
    if (open) {
      setText(initialText);
    }
  }, [initialText, open]);

  if (!client) return null;

  const blocked = Boolean(client.do_not_contact) || !client.phone.trim();

  const handleOpenWhatsApp = () => {
    if (client.do_not_contact) {
      showToast('Do not contact is enabled for this client');
      return;
    }
    if (!client.phone.trim()) {
      showToast('No phone number saved for this client');
      return;
    }
    const clean = text.trim();
    if (!clean) return;
    logClientMessage(client.id, templateKey, clean);
    onOpened?.(clean);
    window.open(formatWhatsAppUrl(client.phone, clean), '_blank', 'noopener,noreferrer');
    onClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={title}
      height="medium"
      footer={
        <div className="flex gap-2.5">
          <Button
            variant="tinted"
            className="flex-1"
            onClick={() => {
              navigator.clipboard?.writeText(text);
              showToast('Message copied');
            }}
          >
            Copy
          </Button>
          <Button
            variant="primary"
            className="flex-[2]"
            disabled={blocked || !text.trim()}
            icon={<MessageCircle className="w-4 h-4" />}
            onClick={handleOpenWhatsApp}
          >
            Open WhatsApp
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="px-3.5 py-2.5 rounded-[12px] bg-[var(--bg-secondary)] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[15px] font-semibold text-[var(--text-primary)] truncate">
              {client.full_name}
            </div>
            <div className="text-[13px] text-[var(--text-secondary)] tabular-nums">
              {client.phone || 'No phone number'}
            </div>
          </div>
          {client.do_not_contact && (
            <span className="text-[12px] font-medium text-[#D70015] dark:text-[#FF453A] shrink-0">
              Do not contact
            </span>
          )}
        </div>

        {client.do_not_contact ? (
          <div className="p-3.5 rounded-[12px] bg-[#FF3B30]/10 text-[14px] text-[#D70015] dark:text-[#FF453A]">
            Messaging is blocked because Do not contact is turned on for this client.
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[13px] text-[var(--text-secondary)]">
              <span>Edit before opening WhatsApp</span>
              <span className="tabular-nums">{text.length} chars</span>
            </div>
            <textarea
              rows={5}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="w-full p-3.5 rounded-[12px] bg-[var(--bg-secondary)] text-[15px] leading-[21px] text-[var(--text-primary)] focus:outline-2 focus:outline-[#007AFF]"
            />
            <p className="text-[12px] text-[var(--text-tertiary)]">
              Nothing sends automatically. Opens WhatsApp with this text ready for you to review and send.
            </p>
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
