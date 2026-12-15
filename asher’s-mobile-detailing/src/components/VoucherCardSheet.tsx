import React from 'react';
import { Copy, Download, Ticket } from 'lucide-react';
import { useApp } from '../store/AppContext';
import type { GiftVoucher } from '../types/domain';
import { formatZAR } from '../utils/format';
import { BottomSheet, Button } from './ui';

interface VoucherCardSheetProps {
  voucher: GiftVoucher | null;
  open: boolean;
  onClose: () => void;
}

export const VoucherCardSheet: React.FC<VoucherCardSheetProps> = ({
  voucher,
  open,
  onClose,
}) => {
  const { state, showToast } = useApp();

  if (!voucher) return null;

  const voucherSummary = `${state.settings.business_name} Gift Voucher\nFor: ${voucher.recipient_name}\nValue: ${formatZAR(voucher.value)}\nCode: ${voucher.code}\nArea: ${state.settings.estate_name}\nWhatsApp ${state.settings.whatsapp_number} to book.`;

  const handleDownloadImage = () => {
    const canvas = document.createElement('canvas');
    const w = 960;
    const h = 540;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clean flat white-and-blue voucher card
    ctx.fillStyle = '#F2F2F7';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(36, 36, w - 72, h - 72, 28);
    ctx.fill();

    ctx.fillStyle = '#007AFF';
    ctx.fillRect(36, 36, 16, h - 72);

    ctx.fillStyle = '#1D1D1F';
    ctx.font = '600 32px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(state.settings.business_name, 88, 114);

    ctx.fillStyle = '#6E6E73';
    ctx.font = '400 22px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(state.settings.tagline, 88, 152);

    ctx.fillStyle = '#007AFF';
    ctx.font = '700 68px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(formatZAR(voucher.value), 88, 260);

    ctx.fillStyle = '#1D1D1F';
    ctx.font = '500 28px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(`Gift wash for ${voucher.recipient_name}`, 88, 322);

    ctx.fillStyle = '#F2F2F7';
    ctx.beginPath();
    ctx.roundRect(88, 365, 340, 74, 16);
    ctx.fill();

    ctx.fillStyle = '#1D1D1F';
    ctx.font = '700 30px monospace';
    ctx.fillText(voucher.code, 118, 412);

    ctx.fillStyle = '#6E6E73';
    ctx.font = '400 20px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(
      `${state.settings.estate_name} · Book on WhatsApp ${state.settings.whatsapp_number}`,
      462,
      410,
    );

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `voucher-${voucher.code.toLowerCase()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast('Voucher image saved');
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Gift voucher"
      height="medium"
      footer={
        <div className="flex gap-2.5">
          <Button
            variant="tinted"
            className="flex-1"
            icon={<Copy className="w-4 h-4" />}
            onClick={() => {
              navigator.clipboard?.writeText(voucherSummary);
              showToast('Voucher text copied');
            }}
          >
            Copy text
          </Button>
          <Button
            variant="primary"
            className="flex-1"
            icon={<Download className="w-4 h-4" />}
            onClick={handleDownloadImage}
          >
            Save image
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="rounded-[18px] bg-[var(--bg-surface)] hairline-all border-l-4 border-l-[#007AFF] p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[17px] font-semibold text-[var(--text-primary)]">
                {state.settings.business_name}
              </div>
              <div className="text-[13px] text-[var(--text-secondary)]">
                {state.settings.tagline}
              </div>
            </div>
            <Ticket className="w-5 h-5 text-[#007AFF] shrink-0" />
          </div>

          <div className="pt-1">
            <div className="text-[32px] leading-[36px] font-bold tabular-nums text-[#007AFF]">
              {formatZAR(voucher.value)}
            </div>
            <div className="text-[16px] font-medium text-[var(--text-primary)] mt-1">
              For {voucher.recipient_name}
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between gap-3">
            <div className="px-3.5 py-2 rounded-[10px] bg-[var(--bg-secondary)] font-mono text-[15px] font-semibold text-[var(--text-primary)]">
              {voucher.code}
            </div>
            <div className="text-[12px] text-[var(--text-secondary)] text-right">
              {voucher.status === 'redeemed'
                ? `Redeemed ${voucher.redeemed_date ?? ''}`
                : 'Ready to redeem'}
            </div>
          </div>
        </div>
      </div>
    </BottomSheet>
  );
};
