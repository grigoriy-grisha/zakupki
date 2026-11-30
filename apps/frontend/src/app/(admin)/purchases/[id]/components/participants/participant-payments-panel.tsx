'use client';

import { Eye, Minus, Plus } from 'lucide-react';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { formatRub } from '@/lib/format/money';
import { describePayment, paymentTotal, summarizePaymentBreakdown } from '@/lib/payment-utils';
import { cn } from '@/lib/utils';

import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS, REFUND_BADGE } from '../../../../lib/constants';
import { useAddPayment } from '../../hooks';
import type { PaymentRef } from '../../lib/types';

interface ParticipantPaymentsPanelProps {
    userId: number;
    purchaseId: number;
    payments: PaymentRef[];
    /** Сколько участник должен (для подсказки в диалоге добавления оплаты). */
    due: number;
    onPaymentClick: (id: number) => void;
}

export function ParticipantPaymentsPanel({
    userId,
    purchaseId,
    payments,
    due,
    onPaymentClick,
}: ParticipantPaymentsPanelProps) {
    const breakdown = summarizePaymentBreakdown(due, payments);
    const showSummaryStrip =
        payments.length > 0 && (breakdown.hasPromo || (breakdown.confirmedCash > 0 && breakdown.remainingCash > 0));

    return (
        <div className="overflow-hidden rounded-2xl bg-bg-soft">
            <div className="flex items-center justify-between gap-2 border-b border-border-soft px-3 py-2">
                <span className="text-12-medium uppercase tracking-wide text-fg-tertiary">
                    Оплаты · {payments.length}
                </span>
                <div className="flex items-center gap-0.5">
                    <AddPaymentDialog
                        mode="subtract"
                        userId={userId}
                        purchaseId={purchaseId}
                        due={due}
                        payments={payments}
                    />
                    <AddPaymentDialog
                        mode="add"
                        userId={userId}
                        purchaseId={purchaseId}
                        due={due}
                        payments={payments}
                    />
                </div>
            </div>
            {showSummaryStrip && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border-soft bg-bg-card/60 px-3 py-2 text-12-regular tabular-nums text-fg-secondary">
                    <span>
                        Деньгами: <strong className="text-fg-primary">{formatRub(breakdown.confirmedCash)}</strong>
                    </span>
                    {breakdown.confirmedDiscount > 0 && (
                        <span>
                            Скидка{breakdown.promoCode ? ` ${breakdown.promoCode}` : ''}:{' '}
                            <strong className="text-success">{formatRub(breakdown.confirmedDiscount)}</strong>
                        </span>
                    )}
                    {breakdown.remainingCash > 0 && (
                        <span>
                            Доплатить: <strong className="text-fg-primary">{formatRub(breakdown.remainingCash)}</strong>
                        </span>
                    )}
                </div>
            )}
            {payments.length === 0 ? (
                <div className="px-3 py-6 text-center text-13-regular text-fg-tertiary">Оплат пока нет</div>
            ) : (
                <div className="divide-y divide-border-soft">
                    {payments.map((p) => {
                        const status = p.status;
                        const { isRefund, total, promoAmount, promoCode } = describePayment(p);
                        const cfg = isRefund ? REFUND_BADGE : (PAYMENT_STATUS[status] ?? PAYMENT_STATUS.PENDING);
                        const hasProof = Boolean(p.proofObjectKey);
                        const showSplit = promoAmount > 0 && !isRefund;
                        return (
                            <Button
                                key={p.id}
                                variant="ghost"
                                size="default"
                                onClick={() => onPaymentClick(p.id)}
                                className={cn(
                                    'h-auto w-full justify-between rounded-none px-3 py-2 text-left',
                                    status === 'PENDING' && 'border-l-2 border-warning',
                                )}
                            >
                                <div className="min-w-0">
                                    <span className="text-14-semibold tabular-nums text-fg-primary">
                                        {formatRub(showSplit ? Number(p.amount) : total)}
                                    </span>
                                    {isRefund ? (
                                        <p className="truncate text-12-regular text-fg-tertiary">Возврат на карту</p>
                                    ) : (
                                        <>
                                            {p.method && p.method !== 'MANUAL' && (
                                                <p className="truncate text-12-regular text-fg-tertiary">
                                                    {PAYMENT_METHOD_LABELS[p.method] ?? p.method}
                                                </p>
                                            )}
                                            {total < 0 && (
                                                <p className="truncate text-12-regular text-fg-tertiary">
                                                    Списание вручную
                                                </p>
                                            )}
                                        </>
                                    )}
                                    {showSplit && (
                                        <p className="truncate text-12-regular tabular-nums text-fg-tertiary">
                                            <span className="text-success">
                                                промокод {promoCode ?? ''} +{formatRub(promoAmount)}
                                            </span>
                                            {' · '}закрыто {formatRub(total)}
                                        </p>
                                    )}
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                    {hasProof && <Eye className="size-3.5 text-fg-tertiary" />}
                                    <Badge className={cn('text-12-medium', cfg.className)}>{cfg.label}</Badge>
                                </div>
                            </Button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

// ── AddPaymentDialog: записать оплату от участника (офлайн/СБП/наличные) ──

interface AddPaymentDialogProps {
    /** add — записать оплату, subtract — вычесть сумму (отрицательная строка). */
    mode: 'add' | 'subtract';
    userId: number;
    purchaseId: number;
    /** Долг участника — база для подсказки «оплатить остаток». */
    due: number;
    payments: PaymentRef[];
}

/** «1 500» / «1,500.50» / «1500,5» → 1500 | 1500.5 | 1500.5; пусто/нечисло → null. */
function parseAmount(raw: string): number | null {
    const normalized = raw.trim().replace(/\s/g, '').replace(',', '.');
    if (normalized === '') return null;
    const n = Number(normalized);
    if (!Number.isFinite(n) || n <= 0) return null;
    return n;
}

/**
 * Диалог записи оплаты участника. Создаёт CONFIRMED-платёж (см.
 * PaymentRepository.create) — сразу попадает в «Покрыто» карточки участника.
 * Чек не требуется: это для off-line платежей, которые админ уже увидел
 * (наличные, перевод на карту, СБП вне бота).
 */
function AddPaymentDialog({ mode, userId, purchaseId, due, payments }: AddPaymentDialogProps) {
    const subtract = mode === 'subtract';
    const [open, setOpen] = useState(false);
    const [amountStr, setAmountStr] = useState('');
    const [note, setNote] = useState('');

    const addPayment = useAddPayment(purchaseId);

    const covered = payments
        .filter((p) => p.status === 'CONFIRMED' || p.status === 'PENDING')
        .reduce((s, p) => s + paymentTotal(p), 0);
    const available = Math.max(0, Math.round((due - covered) * 100) / 100);
    const overpaid = Math.max(0, Math.round((covered - due) * 100) / 100);
    const suggested = subtract ? overpaid : available;

    const reset = () => {
        setAmountStr('');
        setNote('');
    };

    const submit = () => {
        const amount = parseAmount(amountStr);
        if (amount == null) return;
        addPayment.mutate(
            { userId, purchaseId, amount: subtract ? -amount : amount, note: note.trim() || undefined },
            {
                onSuccess: () => {
                    setOpen(false);
                    reset();
                },
            },
        );
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(o) => {
                setOpen(o);
                if (!o) reset();
            }}
        >
            <DialogTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={subtract ? 'Вычесть из оплат' : 'Добавить оплату'}
                    title={subtract ? 'Вычесть из оплат' : 'Добавить оплату'}
                >
                    {subtract ? <Minus /> : <Plus />}
                </Button>
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{subtract ? 'Вычесть из оплат' : 'Добавить оплату'}</DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                    <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <Label htmlFor="payment-amount" className="text-14-semibold">
                                Сумма, ₽
                            </Label>
                            {suggested > 0 && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-auto px-2 py-0.5 text-12-medium text-fg-secondary"
                                    onClick={() => setAmountStr(String(suggested))}
                                >
                                    {subtract ? 'Вычесть переплату' : 'Оплатить остаток'}: {formatRub(suggested)}
                                </Button>
                            )}
                        </div>
                        <Input
                            id="payment-amount"
                            inputMode="decimal"
                            placeholder="0"
                            value={amountStr}
                            autoFocus
                            onChange={(e) => setAmountStr(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') submit();
                            }}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="payment-note">Комментарий (необязательно)</Label>
                        <Textarea
                            id="payment-note"
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            rows={2}
                            placeholder={
                                subtract
                                    ? 'Например: вернул наличными, ошибочный перевод'
                                    : 'Например: наличные, перевод на карту'
                            }
                        />
                    </div>
                </div>
                <DialogFooter>
                    <DialogClose asChild>
                        <Button variant="outline">Отмена</Button>
                    </DialogClose>
                    <Button onClick={submit} disabled={addPayment.isPending || !amountStr}>
                        {subtract ? 'Вычесть' : 'Добавить'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
