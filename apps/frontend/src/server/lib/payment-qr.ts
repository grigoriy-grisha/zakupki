import { InlineKeyboard } from 'grammy';
import QRCode from 'qrcode';

import { escapeHtml } from '../bot/lib/html';

const TAG_MAX = 80;

/**
 * Generates a high-contrast PNG QR code for Telegram payment messages.
 */
export function generatePaymentQrBuffer(url: string): Promise<Buffer> {
    return QRCode.toBuffer(url, {
        type: 'png',
        width: 640,
        margin: 4,
        errorCorrectionLevel: 'M',
        color: {
            dark: '#4c140e',
            light: '#ffffff',
        },
    });
}

/**
 * Builds the shared inline keyboard for a Telegram payment QR/link message.
 */
export function buildPaymentQrKeyboard(paymentId: number, total: number, paymentUrl: string): InlineKeyboard {
    return new InlineKeyboard()
        .url(`🔗 Оплатить ${total.toLocaleString('ru-RU')} ₽`, paymentUrl)
        .row()
        .text('✖ Отменить', `pay:cancel:${paymentId}`);
}

function formatMskTime(date: Date): string {
    return date.toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Europe/Moscow',
    });
}

/**
 * Formats a Telegram HTML caption with payment details, a tap-to-copy link, and VPN/QR fallback tips.
 */
export function formatTelegramPaymentCaption(params: {
    purchaseTag: string;
    total: number;
    fee?: number;
    method?: string | null;
    paymentUrl: string;
    expiresAt?: Date | null;
}): string {
    const tag = params.purchaseTag.length > TAG_MAX ? `${params.purchaseTag.slice(0, TAG_MAX - 1)}…` : params.purchaseTag;
    const totalText = `${params.total.toLocaleString('ru-RU')} ₽`;
    const fee = params.fee ?? 0;
    const feeLine =
        fee > 0 ? `В том числе комиссия банка: ${fee.toLocaleString('ru-RU')} ₽` : 'Без комиссии';
    const validLine = params.expiresAt
        ? `Ссылка действует до ${formatMskTime(params.expiresAt)} МСК.`
        : 'Ссылка действует 30 минут.';
    const methodHint =
        params.method === 'TBANK_SBP'
            ? 'Кнопка ниже откроет выбор банка для оплаты по СБП.'
            : 'Кнопка ниже откроет защищённую страницу оплаты Т-Банка.';

    return [
        `🔗 Оплата по закупке «${escapeHtml(tag)}»`,
        `Сумма: <b>${totalText}</b>`,
        feeLine,
        '',
        methodHint,
        `${validLine} Как только оплата пройдёт, я пришлю подтверждение.`,
        '',
        `Ссылка (нажмите, чтобы скопировать):\n<code>${escapeHtml(params.paymentUrl)}</code>`,
        '',
        '💡 Если кнопка не открывается — отключите VPN, откройте скопированную ссылку в Safari или сохраните QR-код выше и оплатите по нему в приложении банка.',
    ].join('\n');
}
