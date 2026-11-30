'use client';

import { CircleCheck, CircleX, Clock, Eye, Undo2 } from 'lucide-react';
import { useState } from 'react';

import { paymentHasProof, SHOP_PAYMENT_STATUS, type ShopPaymentView } from '@/components/shop/payment-proof';
import { formatRub } from '@/lib/format/money';
import { describePayment } from '@/lib/payment-utils';
import { cn } from '@/lib/utils';

import { MyPaymentProofDialog } from './my-payment-proof-dialog';

type MyPaymentRowProps = {
    payment: ShopPaymentView;
    trailing?: React.ReactNode;
};

export function MyPaymentRow({ payment, trailing }: MyPaymentRowProps) {
    const [proofOpen, setProofOpen] = useState(false);
    const status = payment.status;
    const { isRefund, total, promoAmount, promoCode, methodLabel } = describePayment(payment);
    const statusCfg = isRefund
        ? { label: 'Вернули на карту', className: 'text-fg-secondary' }
        : (SHOP_PAYMENT_STATUS[status] ?? { label: status, className: 'text-fg-tertiary' });
    const StatusIcon = isRefund
        ? Undo2
        : status === 'CONFIRMED'
          ? CircleCheck
          : status === 'REJECTED'
            ? CircleX
            : Clock;
    const iconCls = statusCfg.className;

    const hasProof = paymentHasProof(payment);
    const showSplit = promoAmount > 0 && !isRefund;

    return (
        <>
            <div
                role="button"
                tabIndex={0}
                className={cn(
                    'flex items-center justify-between gap-2 rounded-xl bg-bg-soft/50 px-3 py-2.5',
                    'cursor-pointer transition-colors hover:bg-bg-soft',
                    status === 'PENDING' && 'ring-1 ring-warning/20',
                )}
                onClick={() => setProofOpen(true)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setProofOpen(true);
                    }
                }}
            >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <StatusIcon className={cn('size-4 shrink-0', iconCls)} />
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-14-semibold text-fg-primary tabular-nums">
                                {formatRub(showSplit ? Number(payment.amount) : total)}
                            </span>
                            <span className={cn('text-12-medium', iconCls)}>{statusCfg.label}</span>
                            {isRefund ? null : methodLabel ? (
                                <span className="text-12-regular text-fg-tertiary">{methodLabel}</span>
                            ) : hasProof ? (
                                <span className="inline-flex items-center gap-0.5 text-12-regular text-fg-tertiary">
                                    <Eye className="size-3" />
                                    чек
                                </span>
                            ) : null}
                        </div>
                        {showSplit && (
                            <p className="mt-0.5 text-12-regular text-fg-tertiary tabular-nums">
                                <span className="text-success">
                                    + промокод {promoCode ?? ''} {formatRub(promoAmount)}
                                </span>
                                {' · '}закрыто {formatRub(total)}
                            </p>
                        )}
                    </div>
                </div>
                {trailing ? (
                    <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                        {trailing}
                    </div>
                ) : null}
            </div>
            <MyPaymentProofDialog payment={payment} open={proofOpen} onOpenChange={setProofOpen} />
        </>
    );
}
