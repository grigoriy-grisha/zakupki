'use client';

import { CircleCheck, CreditCard, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { trpc } from '@/lib/client/trpc';
import { formatRub } from '@/lib/format/money';
import { computeMaxTransfer, type PaymentPromoInfo } from '@/lib/payment-utils';
import { cn } from '@/lib/utils';

import { PaymentLinkPanel } from './payment-link-panel';
import { PurchasePaymentDialog } from './purchase-payment-dialog';

interface PaymentStatusBlockProps {
    total: number;
    remaining: number;
    available: number;
    hasPending: boolean;
    isFullyPaid: boolean;
    isPast?: boolean;
    paymentOpen: boolean;
    purchaseId: number;
    pinnedPromo?: PaymentPromoInfo;
    orderCount?: number;
    size?: 'default' | 'compact';
    /** Начатая, но не оплаченная онлайн-оплата: её сумма зарезервирована, предлагаем продолжить. */
    awaitingPayment?: { id: number; paymentUrl: string; method: string | null; total: number };
}

export function PaymentStatusBlock({
    total,
    remaining,
    available,
    hasPending,
    isFullyPaid,
    isPast = false,
    paymentOpen,
    purchaseId,
    pinnedPromo,
    orderCount,
    size = 'default',
    awaitingPayment,
}: PaymentStatusBlockProps) {
    const [awaitingDialogOpen, setAwaitingDialogOpen] = useState(false);
    const utils = trpc.useUtils();
    const { data: onlineConfig } = trpc.payments.onlineConfig.useQuery(undefined, {
        enabled: awaitingDialogOpen,
    });
    const cancelMutation = trpc.payments.cancel.useMutation({
        onSuccess: () => {
            setAwaitingDialogOpen(false);
            void utils.payments.getMyPayments.invalidate();
            void utils.orders.getMyOrders.invalidate();
            toast.success('Оплата отменена — выберите другой способ');
        },
        onError: (err) => toast.error(err.message),
    });

    const compact = size === 'compact';
    const wrapCls = cn(
        'flex items-center justify-center gap-2 rounded-full border border-border-low bg-bg-card/60',
        compact ? 'min-h-9 px-4 text-13-medium' : 'min-h-12 px-5 text-14-medium',
    );
    const amountCls = 'text-fg-primary tabular-nums';

    if (isFullyPaid) {
        return (
            <div className={wrapCls}>
                <span className="flex items-center gap-1.5 text-success">
                    <CircleCheck className={compact ? 'size-3.5' : 'size-4'} />
                    Оплачено
                </span>
                <span className={cn(amountCls, compact ? 'text-13-semibold' : 'text-14-semibold')}>
                    {formatRub(total)}
                </span>
            </div>
        );
    }

    if (awaitingPayment && paymentOpen && !isPast) {
        return (
            <div className="flex flex-col gap-2">
                <Dialog open={awaitingDialogOpen} onOpenChange={setAwaitingDialogOpen}>
                    <Button
                        variant="brand"
                        className="w-full rounded-full"
                        onClick={() => setAwaitingDialogOpen(true)}
                    >
                        <ExternalLink className="size-4" />
                        Продолжить оплату {formatRub(awaitingPayment.total)}
                    </Button>
                    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
                        <DialogHeader>
                            <DialogTitle>Осталось нажать «Оплатить»</DialogTitle>
                        </DialogHeader>
                        <PaymentLinkPanel
                            paymentId={awaitingPayment.id}
                            paymentUrl={awaitingPayment.paymentUrl}
                            method={awaitingPayment.method}
                            total={awaitingPayment.total}
                            canSendToTelegram={onlineConfig?.canSendToTelegram ?? false}
                            onCancelPayment={() => cancelMutation.mutate({ id: awaitingPayment.id })}
                            cancelPending={cancelMutation.isPending}
                            onClose={() => setAwaitingDialogOpen(false)}
                        />
                    </DialogContent>
                </Dialog>
                {available > 0 && (
                    <div className={wrapCls}>
                        <PurchasePaymentDialog
                            purchaseId={purchaseId}
                            remaining={available}
                            due={total}
                            pinnedPromo={pinnedPromo}
                            paymentOpen={paymentOpen}
                            triggerVariant="link"
                        />
                    </div>
                )}
            </div>
        );
    }

    if (hasPending) {
        if (available <= 0 || !paymentOpen) return null;
        return (
            <div className={wrapCls}>
                <PurchasePaymentDialog
                    purchaseId={purchaseId}
                    remaining={available}
                    due={total}
                    pinnedPromo={pinnedPromo}
                    paymentOpen={paymentOpen}
                    triggerVariant="link"
                />
            </div>
        );
    }

    if (isPast) {
        if (remaining === total) {
            return (
                <div className={wrapCls}>
                    <span className="text-fg-secondary">Не оплачено</span>
                </div>
            );
        }
        return (
            <div className={wrapCls}>
                <span className="text-fg-secondary">
                    Оплачено: <span className={amountCls}>{formatRub(total - remaining)}</span>
                </span>
                {remaining > 0 && (
                    <span className="text-12-regular text-fg-tertiary tabular-nums">
                        К оплате было {formatRub(remaining)}
                    </span>
                )}
            </div>
        );
    }

    if (available > 0 && paymentOpen) {
        const effectiveAvailable = pinnedPromo
            ? computeMaxTransfer(available, { ...pinnedPromo, minAmount: null }, total)
            : available;
        return (
            <div className={wrapCls}>
                {available !== total && (
                    <span className="whitespace-nowrap text-fg-secondary">
                        К оплате: <span className={amountCls}>{formatRub(effectiveAvailable)}</span>
                    </span>
                )}
                <PurchasePaymentDialog
                    purchaseId={purchaseId}
                    remaining={available}
                    due={total}
                    pinnedPromo={pinnedPromo}
                    paymentOpen={paymentOpen}
                    triggerVariant="link"
                />
            </div>
        );
    }

    if (paymentOpen) {
        return (
            <div className={wrapCls}>
                <span className="text-fg-secondary">
                    Итого: <span className={amountCls}>{formatRub(total)}</span>
                </span>
                {orderCount != null && (
                    <span className="text-12-regular text-fg-tertiary tabular-nums">
                        {orderCount} {pluralPositions(orderCount)}
                    </span>
                )}
            </div>
        );
    }

    return (
        <div className={cn(wrapCls, 'text-fg-tertiary')}>
            <CreditCard className={compact ? 'size-3.5' : 'size-4'} />
            Ждём начала оплаты
        </div>
    );
}

function pluralPositions(n: number): string {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return 'позиция';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'позиции';
    return 'позиций';
}
