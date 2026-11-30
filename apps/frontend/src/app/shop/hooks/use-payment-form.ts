'use client';

import { computePromoDiscount, roundMoney } from '@zakupki/types';
import { useState } from 'react';
import { toast } from 'sonner';

import { canRedirectWithoutGesture } from '@/lib/client/open-external-url';
import { trpc } from '@/lib/client/trpc';
import { formatRub } from '@/lib/format/money';
import { computeOnlineFee, SBP_MIN_TOTAL } from '@/lib/online-payment-fee';
import type { PaymentPromoInfo } from '@/lib/payment-utils';
import { computeMaxTransfer, computeSubmittedAmount, exceedsMaxTransfer } from '@/lib/payment-utils';

export type AppliedPromo = PaymentPromoInfo & { pinned?: boolean };

export type OnlineMethod = 'TBANK_CARD' | 'TBANK_SBP';

type CreatedPayment = {
    paymentId: number;
    paymentUrl: string;
    method: OnlineMethod;
    total: number;
    autoTriggered: boolean;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidReceiptContact(value: string): boolean {
    return EMAIL_RE.test(value.trim());
}

export function usePaymentForm(purchaseId: number, available: number, due: number, pinnedPromo?: PaymentPromoInfo) {
    const [open, setOpen] = useState(false);
    const [amount, setAmount] = useState('');
    const [promoInput, setPromoInput] = useState('');
    const [appliedPromo, setAppliedPromo] = useState<AppliedPromo | null>(
        pinnedPromo ? { ...pinnedPromo, pinned: true } : null,
    );
    const [promoError, setPromoError] = useState('');
    const [promoLoading, setPromoLoading] = useState(false);
    const [consentChecked, setConsentChecked] = useState(false);
    const [receiptContact, setReceiptContact] = useState<string | null>(null);
    const [created, setCreated] = useState<CreatedPayment | null>(null);
    const utils = trpc.useUtils();

    const { data: consent } = trpc.users.myConsent.useQuery(undefined, { enabled: open });
    const { data: config } = trpc.payments.onlineConfig.useQuery(undefined, { enabled: open });

    const contactValue = receiptContact ?? config?.receiptContact ?? '';

    const mutation = trpc.payments.createOnline.useMutation({
        onSuccess: (result, variables) => {
            // Список оплат обновляем при закрытии окна: новая AWAITING-оплата перестраивает
            // блок оплаты, и окно со ссылкой размонтировалось бы сразу после создания.
            void utils.users.myConsent.invalidate();
            void utils.payments.onlineConfig.invalidate();
            const autoTriggered = canRedirectWithoutGesture();
            setCreated({
                paymentId: result.paymentId,
                paymentUrl: result.paymentUrl,
                method: variables.method,
                total: result.total,
                autoTriggered,
            });
            if (autoTriggered) {
                window.location.assign(result.paymentUrl);
            }
        },
        onError: (err) => toast.error(err.message),
    });

    const cancelMutation = trpc.payments.cancel.useMutation({
        onSuccess: () => {
            setCreated(null);
            void utils.payments.getMyPayments.invalidate();
            void utils.orders.getMyOrders.invalidate();
            toast.success('Оплата отменена — выберите другой способ');
        },
        onError: (err) => toast.error(err.message),
    });

    function cancelCreated() {
        if (!created || cancelMutation.isPending) return;
        cancelMutation.mutate({ id: created.paymentId });
    }

    const consentRequired = consent != null && !consent.accepted;
    const numAmount = Number(amount);
    const submittedAmount = computeSubmittedAmount(numAmount, available, appliedPromo);
    // Сервер сверяет минимальную сумму промокода с суммой всего заказа, а не с этим платежом.
    // Закреплённый за заказом код действует и после того, как заказ уменьшился ниже минимума.
    const promoForLimits = appliedPromo?.pinned ? { ...appliedPromo, minAmount: null } : appliedPromo;
    const promoActive =
        promoForLimits != null &&
        numAmount > 0 &&
        (promoForLimits.minAmount == null || due >= promoForLimits.minAmount);
    const promoIssue =
        appliedPromo && numAmount > 0 && !promoActive
            ? `Промокод ${appliedPromo.code} не действует: минимальная сумма ${formatRub(appliedPromo.minAmount ?? 0)}`
            : '';
    const promoDiscount = promoActive
        ? computePromoDiscount(promoForLimits.type, promoForLimits.value, submittedAmount)
        : 0;
    const finalAmount = roundMoney(submittedAmount - promoDiscount);
    const maxTransfer = computeMaxTransfer(available, promoForLimits, due);
    const exceedsMax = exceedsMaxTransfer(numAmount, maxTransfer);
    const amountError = exceedsMax ? `Максимум ${formatRub(maxTransfer)}` : '';

    const cardFee = computeOnlineFee(finalAmount, config?.cardFeePercent ?? 0);
    const sbpFee = computeOnlineFee(finalAmount, config?.sbpFeePercent ?? 0);
    const cardTotal = roundMoney(finalAmount + cardFee);
    const sbpTotal = roundMoney(finalAmount + sbpFee);

    const receiptRequired = config?.receiptEnabled ?? false;
    const contactError =
        receiptRequired && contactValue.trim() && !isValidReceiptContact(contactValue)
            ? 'Введите корректный email'
            : '';

    const baseReady =
        config?.enabled === true &&
        numAmount > 0 &&
        !exceedsMax &&
        !promoIssue &&
        (!consentRequired || consentChecked) &&
        (!receiptRequired || isValidReceiptContact(contactValue)) &&
        !mutation.isPending;
    const canPayCard = baseReady && cardTotal >= 1;
    const canPaySbp = baseReady && sbpTotal >= SBP_MIN_TOTAL;

    async function applyPromo() {
        if (appliedPromo?.pinned || !promoInput.trim()) return;
        setPromoLoading(true);
        setPromoError('');
        try {
            const result = await utils.client.promoCodes.validate.query({
                code: promoInput.trim().toUpperCase(),
                purchaseId,
                orderAmount: due,
            });
            setAppliedPromo({
                id: result.id,
                code: result.code,
                type: result.type,
                value: result.value,
                minAmount: result.minAmount,
            });
        } catch (err: unknown) {
            setPromoError(err instanceof Error ? err.message : 'Ошибка');
            setAppliedPromo(null);
        } finally {
            setPromoLoading(false);
        }
    }

    function removePromo() {
        if (appliedPromo?.pinned) return;
        setAppliedPromo(null);
        setPromoInput('');
        setPromoError('');
    }

    function handleOpenChange(v: boolean) {
        setOpen(v);
        if (!v && created) {
            void utils.payments.getMyPayments.invalidate();
            void utils.orders.getMyOrders.invalidate();
        }
        if (v) {
            setAmount('');
            setCreated(null);
            // Остаток фиксированного промокода меняется после каждой оплаты — берём актуальный.
            setAppliedPromo((prev) => (pinnedPromo ? { ...pinnedPromo, pinned: true } : prev?.pinned ? null : prev));
        }
    }

    function pay(method: OnlineMethod) {
        if (method === 'TBANK_CARD' ? !canPayCard : !canPaySbp) return;
        mutation.mutate({
            purchaseId,
            amount: submittedAmount,
            method,
            promoCode: appliedPromo?.code,
            receiptContact: receiptRequired ? contactValue.trim() : undefined,
            consentAccepted: consentRequired ? consentChecked : undefined,
        });
    }

    return {
        open,
        handleOpenChange,
        config,
        amount,
        setAmount,
        promoInput,
        setPromoInput,
        appliedPromo,
        promoError,
        setPromoError,
        promoLoading,
        promoIssue,
        promoDiscount,
        finalAmount,
        numAmount,
        submittedAmount,
        amountError,
        maxTransfer,
        applyPromo,
        removePromo,
        cardFee,
        sbpFee,
        cardTotal,
        sbpTotal,
        canPayCard,
        canPaySbp,
        receiptRequired,
        contactValue,
        setReceiptContact,
        contactError,
        pay,
        created,
        setCreated,
        cancelCreated,
        cancelPending: cancelMutation.isPending,
        mutation,
        consentRequired,
        consentChecked,
        setConsentChecked,
    };
}
