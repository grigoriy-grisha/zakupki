'use client';

import { FileText } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import {
    paymentHasProof,
    paymentProofIsImage,
    SHOP_PAYMENT_STATUS,
    type ShopPaymentView,
} from '@/components/shop/payment-proof';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { trpc } from '@/lib/client/trpc';
import { formatRub } from '@/lib/format/money';
import { describePayment } from '@/lib/payment-utils';

import { PaymentLinkPanel } from './payment-link-panel';

type MyPaymentProofDialogProps = {
    payment: ShopPaymentView;
    open: boolean;
    onOpenChange: (open: boolean) => void;
};

export function MyPaymentProofDialog({ payment, open, onOpenChange }: MyPaymentProofDialogProps) {
    const status = payment.status;
    const { isRefund, total, promoAmount, promoCode, methodLabel } = describePayment(payment);
    const statusCfg = isRefund
        ? { label: 'Вернули на карту', className: 'text-fg-secondary' }
        : (SHOP_PAYMENT_STATUS[status] ?? { label: status, className: 'text-fg-tertiary' });
    const hasProof = paymentHasProof(payment);
    const proofUrl = `/api/payment-proof/${payment.id}`;
    const isImage = paymentProofIsImage(payment);

    const [confirmCancel, setConfirmCancel] = useState(false);
    const utils = trpc.useUtils();
    const { data: onlineConfig } = trpc.payments.onlineConfig.useQuery(undefined, {
        enabled: open && status === 'AWAITING',
    });
    const cancelMutation = trpc.payments.cancel.useMutation({
        onSuccess: () => {
            void utils.payments.getMyPayments.invalidate();
            toast.success('Оплата отменена');
            setConfirmCancel(false);
            onOpenChange(false);
        },
        onError: (err) => toast.error(err.message),
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Оплата #{payment.id}</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                            <p className="text-13-regular text-fg-secondary">Сумма</p>
                            <p className="text-lg font-bold">{formatRub(total)}</p>
                            {promoAmount > 0 && (
                                <p className="text-xs text-success">
                                    {formatRub(Number(payment.amount))} + промокод {promoCode}
                                </p>
                            )}
                        </div>
                        <div>
                            <p className="text-13-regular text-fg-secondary">Статус</p>
                            <p className={`font-medium ${statusCfg.className}`}>{statusCfg.label}</p>
                        </div>
                        <div className="col-span-2">
                            <p className="text-13-regular text-fg-secondary">Дата отправки</p>
                            <p>
                                {new Date(payment.submittedAt).toLocaleString('ru-RU', {
                                    day: 'numeric',
                                    month: 'long',
                                    year: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                })}
                            </p>
                        </div>
                    </div>

                    {payment.userComment ? (
                        <div>
                            <p className="text-13-regular text-fg-secondary">Ваш комментарий</p>
                            <p className="mt-1 text-sm">{payment.userComment}</p>
                        </div>
                    ) : null}

                    {status === 'REJECTED' && payment.adminNote ? (
                        <div className="rounded-lg bg-error/10 p-3 text-13-regular text-error">
                            <p className="text-12-medium text-fg-secondary">Причина отклонения</p>
                            <p className="mt-1">{payment.adminNote}</p>
                        </div>
                    ) : null}

                    {hasProof ? (
                        <div>
                            <p className="mb-2 text-13-regular text-fg-secondary">Отправленный чек</p>
                            {isImage ? (
                                <a href={proofUrl} target="_blank" rel="noopener noreferrer">
                                    <img
                                        src={proofUrl}
                                        alt="Чек об оплате"
                                        className="max-h-80 w-full rounded-lg border object-contain cursor-pointer hover:opacity-90 transition-opacity"
                                    />
                                </a>
                            ) : (
                                <div className="flex items-center gap-3 rounded-lg border p-4">
                                    <FileText className="h-8 w-8 shrink-0 text-fg-tertiary" />
                                    <div>
                                        <p className="text-sm font-medium">Документ</p>
                                        <a
                                            href={proofUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-sm text-primary underline"
                                        >
                                            Открыть / скачать чек
                                        </a>
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : isRefund ? (
                        <p className="text-13-regular text-fg-secondary">
                            Деньги вернули {payment.method === 'TBANK_SBP' ? 'через СБП' : 'на карту'}, с которой была
                            оплата.
                        </p>
                    ) : methodLabel ? (
                        <p className="text-13-regular text-fg-secondary">
                            Оплата {methodLabel}
                            {Number(payment.feeAmount ?? 0) > 0 &&
                                `, комиссия банка ${formatRub(Number(payment.feeAmount))}`}
                            . Чек придёт на почту, которую вы указали.
                        </p>
                    ) : (
                        <p className="text-13-regular text-fg-secondary">К этой оплате чек не прикреплён.</p>
                    )}

                    {status === 'AWAITING' && payment.paymentUrl && (
                        <PaymentLinkPanel
                            compact
                            paymentId={payment.id}
                            paymentUrl={payment.paymentUrl}
                            method={payment.method}
                            total={Number(payment.amount) + Number(payment.feeAmount ?? 0)}
                            canSendToTelegram={onlineConfig?.canSendToTelegram ?? false}
                        />
                    )}

                    {(status === 'PENDING' || status === 'AWAITING') && (
                        <div className="space-y-2 rounded-lg border border-warning/30 bg-warning/10 p-3">
                            {confirmCancel ? (
                                <>
                                    <p className="text-13-regular text-fg-primary">
                                        Отменить оплату {formatRub(total)}? Сумма снова станет доступной к оплате.
                                    </p>
                                    <div className="flex gap-2">
                                        <Button
                                            variant="destructive"
                                            size="sm"
                                            className="flex-1"
                                            disabled={cancelMutation.isPending}
                                            onClick={() => cancelMutation.mutate({ id: payment.id })}
                                        >
                                            Да, отменить
                                        </Button>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="flex-1"
                                            onClick={() => setConfirmCancel(false)}
                                        >
                                            Вернуться
                                        </Button>
                                    </div>
                                </>
                            ) : (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="w-full border-warning/40 text-warning hover:bg-warning/10"
                                    onClick={() => setConfirmCancel(true)}
                                >
                                    Отменить оплату
                                </Button>
                            )}
                        </div>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
