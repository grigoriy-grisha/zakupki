import { InlineKeyboard } from 'grammy';

import { isLiveAwaiting } from '@/lib/payment-utils';

import type { PromoCodeApplied } from '../domain/types';
import { escapeHtml } from './html';

const rub = (value: number): string => `${value.toLocaleString('ru-RU')} ₽`;

export function priceChangeLine(amount: number, promo?: PromoCodeApplied | null): string {
    if (!promo) return `<b>${rub(amount)}</b>`;
    return `<s>${rub(amount)}</s> → <b>${rub(promo.finalAmount)}</b>`;
}

export function paymentsListText(count: number, lines: string[]): string {
    if (count === 0) return 'У вас пока нет оплат.';
    return `Ваши оплаты (последние ${count}):\n\n` + lines.join('\n\n');
}

type CancelablePayment = {
    id: number;
    status: string;
    amount: unknown;
    children?: Array<{ amount: unknown }> | null;
    paymentUrl?: string | null;
    expiresAt?: Date | string | null;
    feeAmount?: unknown;
    method?: string | null;
};

type AwaitingCandidate = CancelablePayment & { purchaseId: number; purchase?: { tag: string } | null };

/** Неоплаченная ссылка на онлайн-оплату, которую ещё можно открыть. */
export type AwaitingLink = {
    paymentId: number;
    purchaseId: number;
    tag: string;
    /** Сумма к оплате в банке (с комиссией). */
    total: number;
    fee: number;
    method: string | null;
    paymentUrl: string;
    expiresAt: Date | null;
};

/** Сумма, которую клиент увидит в банке: платёж после промокода + комиссия. */
function bankTotal(payment: CancelablePayment): number {
    return Math.round((Number(payment.amount) + Number(payment.feeAmount ?? 0)) * 100) / 100;
}

function hasOpenableLink(
    payment: CancelablePayment,
    now: number,
): payment is CancelablePayment & { paymentUrl: string } {
    return Boolean(payment.paymentUrl) && isLiveAwaiting(payment, now);
}

/** Живые ссылки на оплату (не истекли и URL получен от банка). */
export function liveAwaitingLinks(payments: AwaitingCandidate[], now = Date.now()): AwaitingLink[] {
    return payments
        .filter((p): p is AwaitingCandidate & { paymentUrl: string } => hasOpenableLink(p, now))
        .map((p) => ({
            paymentId: p.id,
            purchaseId: p.purchaseId,
            tag: p.purchase?.tag ?? '—',
            total: bankTotal(p),
            fee: Number(p.feeAmount ?? 0),
            method: p.method ?? null,
            paymentUrl: p.paymentUrl,
            expiresAt: p.expiresAt ? new Date(p.expiresAt) : null,
        }));
}

function formatTime(date: Date): string {
    return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' });
}

/** Текст для случая, когда вся сумма уже зарезервирована неоплаченной ссылкой. */
export function awaitingLinksText(links: AwaitingLink[]): string {
    if (links.length === 0) {
        return 'Ссылка на оплату уже создана. Посмотреть или отменить её можно в /payments.';
    }
    const lines = links.map((l) => {
        const until = l.expiresAt ? ` (действует до ${formatTime(l.expiresAt)} МСК)` : '';
        return `• ${escapeHtml(l.tag)} — <b>${rub(l.total)}</b>${until}`;
    });
    return (
        (links.length === 1
            ? 'У вас есть неоплаченная ссылка на оплату:\n'
            : 'У вас есть неоплаченные ссылки на оплату:\n') +
        lines.join('\n') +
        '\n\nОплатите кнопкой ниже. Чтобы создать новую ссылку (другая сумма или способ), сначала отмените старую.'
    );
}

/** Кнопки «Оплатить» (открывает ссылку банка) и «Отменить» для каждой живой ссылки. */
export function awaitingLinksKeyboard(links: AwaitingLink[], withCancel = true): InlineKeyboard | undefined {
    if (links.length === 0) return undefined;
    const keyboard = new InlineKeyboard();
    for (const l of links) {
        keyboard.url(`🔗 Оплатить ${rub(l.total)}`, l.paymentUrl);
        if (withCancel) keyboard.text('✖ Отменить', `pay:cancel:${l.paymentId}`);
        keyboard.row();
    }
    return keyboard;
}

export function paymentsCancelKeyboard(payments: CancelablePayment[], now = Date.now()): InlineKeyboard | undefined {
    const keyboard = new InlineKeyboard();
    let hasButtons = false;
    for (const payment of payments) {
        if (payment.status !== 'PENDING' && payment.status !== 'AWAITING') continue;
        const total = (payment.children ?? []).reduce((s, c) => s + Number(c.amount), Number(payment.amount));
        if (hasOpenableLink(payment, now)) {
            keyboard.url(`🔗 Оплатить ${rub(bankTotal(payment))}`, payment.paymentUrl).row();
        }
        const label = payment.status === 'AWAITING' ? 'Отменить ссылку на' : 'Отменить оплату';
        keyboard.text(`✖ ${label} ${total.toLocaleString('ru-RU')} ₽`, `pay:cancel:${payment.id}`).row();
        hasButtons = true;
    }
    return hasButtons ? keyboard : undefined;
}
