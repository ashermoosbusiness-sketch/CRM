import React from 'react';
import { MessageCircle, Printer } from 'lucide-react';
import { useApp } from '../store/AppContext';
import type { Job } from '../types/domain';
import { formatReceiptNumber } from '../utils/finance';
import { formatMinutes, formatWhatsAppUrl, formatZAR } from '../utils/format';
import { CATEGORY_LABELS } from '../utils/pricing';
import { BottomSheet, Button } from './ui';

interface ReceiptSheetProps {
  job: Job | null;
  open: boolean;
  onClose: () => void;
}

export const ReceiptSheet: React.FC<ReceiptSheetProps> = ({ job, open, onClose }) => {
  const { state, logClientMessage, showToast } = useApp();
  if (!job) return null;

  const client = state.clients.find((c) => c.id === job.client_id);
  const vehicle = state.vehicles.find((v) => v.id === job.vehicle_id);
  const total = job.final_price + (job.tip || 0);
  const paidAmt = job.payment_status === 'paid' ? job.final_price : job.paid_amount ?? 0;
  const owedAmt = Math.max(0, job.final_price - paidAmt);
  const receiptNo = job.receipt_number ?? formatReceiptNumber(1, job.scheduled_start);
  const bank = state.settings.bank_details;
  const hasBank = Boolean(bank.bank_name && bank.account_number);
  const bookNextUrl = formatWhatsAppUrl(
    state.settings.whatsapp_number,
    `Hi Asher, I would like to book my next wash (${vehicle ? `${vehicle.make} ${vehicle.model}` : CATEGORY_LABELS[job.category]}).`,
  );

  const lines: string[] = [
    `${state.settings.business_name} — Receipt ${receiptNo}`,
    `Date: ${job.scheduled_start.slice(0, 10)}`,
    `Client: ${client?.full_name ?? 'Client'}`,
    `Vehicle: ${vehicle ? `${vehicle.make} ${vehicle.model}` : CATEGORY_LABELS[job.category]}`,
    `Wash (${CATEGORY_LABELS[job.category]}): ${formatZAR(job.base_price)}`,
  ];
  if (job.regular_rate_applied && job.base_price > job.final_price - job.surcharge) {
    lines.push(`Regular client rate applied`);
  }
  if (job.heavy_soil && job.surcharge > 0) {
    lines.push(`Heavy soil: +${formatZAR(job.surcharge)}`);
  }
  if (job.discount_type === 'first_wash') {
    lines.push(`First-wash welcome discount applied`);
  }
  if ((job.same_visit_discount ?? 0) > 0) {
    lines.push(`Second-car same-visit discount: -${formatZAR(job.same_visit_discount!)}`);
  }
  if ((job.referral_credit_applied ?? 0) > 0) {
    lines.push(`Referral credit: -${formatZAR(job.referral_credit_applied)}`);
  }
  if (job.tip > 0) {
    lines.push(`Tip: ${formatZAR(job.tip)}`);
  }
  lines.push(
    `Total: ${formatZAR(total)} (${
      job.payment_status === 'paid'
        ? `Paid via ${job.payment_method.toUpperCase()}`
        : paidAmt > 0
        ? `Partial paid ${formatZAR(paidAmt)} · ${formatZAR(owedAmt)} due`
        : 'Payment due'
    })`,
  );
  if (hasBank) {
    lines.push(
      `EFT: ${bank.bank_name} · ${bank.account_holder || state.settings.business_name} · Acc ${bank.account_number}${
        bank.branch_code ? ` · Branch ${bank.branch_code}` : ''
      }`,
    );
  }
  lines.push(`Book your next wash: ${bookNextUrl}`);

  const receiptText = lines.join('\n');

  const handleSendWhatsApp = () => {
    if (!client) return;
    if (client.do_not_contact) {
      showToast('Do not contact is enabled for this client');
      return;
    }
    logClientMessage(client.id, 'receipt', receiptText);
    window.open(formatWhatsAppUrl(client.phone, receiptText), '_blank', 'noopener,noreferrer');
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={`Receipt ${receiptNo}`}
      height="large"
      footer={
        <div className="flex gap-2 no-print">
          <Button
            variant="tinted"
            className="flex-1"
            onClick={() => {
              navigator.clipboard?.writeText(receiptText);
              showToast('Receipt copied');
            }}
          >
            Copy text
          </Button>
          <Button
            variant="tinted"
            icon={<Printer className="w-4 h-4" />}
            onClick={() => window.print()}
          >
            PDF
          </Button>
          {client && !client.do_not_contact && client.phone && (
            <Button
              variant="primary"
              className="flex-1"
              icon={<MessageCircle className="w-4 h-4" />}
              onClick={handleSendWhatsApp}
            >
              WhatsApp
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-4 printable-sheet">
        <div className="p-4 rounded-[16px] bg-[var(--bg-secondary)]/60 hairline-all space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="type-headline text-[var(--text-primary)]">
                {state.settings.business_name}
              </div>
              <div className="text-[13px] text-[var(--text-secondary)]">
                {state.settings.estate_name} · {job.scheduled_start.slice(0, 10)}
              </div>
            </div>
            <span className="text-[13px] font-semibold tabular-nums text-[#007AFF]">
              {receiptNo}
            </span>
          </div>

          <div className="pt-2 hairline-t space-y-1.5 text-[15px]">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Client</span>
              <span className="text-[var(--text-primary)] font-medium">{client?.full_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Vehicle</span>
              <span className="text-[var(--text-primary)]">
                {vehicle ? `${vehicle.make} ${vehicle.model}` : CATEGORY_LABELS[job.category]}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">
                Wash ({CATEGORY_LABELS[job.category]})
              </span>
              <span className="tabular-nums text-[var(--text-primary)]">
                {formatZAR(job.base_price)}
              </span>
            </div>
            {job.regular_rate_applied && job.base_price > job.final_price - job.surcharge && (
              <div className="flex justify-between text-[13px] text-[#34C759]">
                <span>Regular slot saving</span>
                <span className="tabular-nums">
                  -{formatZAR(Math.max(0, job.base_price - (job.final_price - job.surcharge)))}
                </span>
              </div>
            )}
            {job.heavy_soil && job.surcharge > 0 && (
              <div className="flex justify-between text-[13px] text-[var(--text-secondary)]">
                <span>Heavy soil</span>
                <span className="tabular-nums">+{formatZAR(job.surcharge)}</span>
              </div>
            )}
            {job.tip > 0 && (
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Tip</span>
                <span className="tabular-nums text-[#34C759]">{formatZAR(job.tip)}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 hairline-t font-semibold">
              <span className="text-[var(--text-primary)]">Total</span>
              <span className="tabular-nums text-[var(--text-primary)]">{formatZAR(total)}</span>
            </div>
            <div className="flex justify-between text-[13px] text-[var(--text-secondary)]">
              <span>Status</span>
              <span className="tabular-nums">
                {job.payment_status === 'paid'
                  ? `Paid (${job.payment_method.toUpperCase()})`
                  : paidAmt > 0
                  ? `Paid ${formatZAR(paidAmt)} · Due ${formatZAR(owedAmt)}`
                  : 'Unpaid'}
                {job.duration_minutes ? ` · ${formatMinutes(job.duration_minutes)}` : ''}
              </span>
            </div>
          </div>
        </div>

        {hasBank && (
          <div className="p-4 rounded-[16px] bg-[var(--bg-surface)] hairline-all space-y-1 text-[14px]">
            <div className="font-semibold text-[var(--text-primary)]">EFT details</div>
            <div className="text-[var(--text-secondary)]">
              {bank.bank_name} · {bank.account_holder || state.settings.business_name}
            </div>
            <div className="tabular-nums text-[var(--text-primary)]">
              Account {bank.account_number}
              {bank.branch_code ? ` · Branch ${bank.branch_code}` : ''}
            </div>
          </div>
        )}

        <div className="p-3.5 rounded-[14px] bg-[#007AFF]/8 text-[13px] flex items-center justify-between gap-2">
          <span className="text-[var(--text-primary)]">Book your next wash on WhatsApp</span>
          <a
            href={bookNextUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#007AFF] font-semibold shrink-0"
          >
            {state.settings.whatsapp_number}
          </a>
        </div>
      </div>
    </BottomSheet>
  );
};
