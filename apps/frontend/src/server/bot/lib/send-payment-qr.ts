import { InputFile } from 'grammy';

import {
    buildPaymentQrKeyboard,
    formatTelegramPaymentCaption,
    generatePaymentQrBuffer,
} from '../../lib/payment-qr';
import type { CustomContext } from '../domain/types';
import { type AwaitingLink, awaitingLinksText } from './payment-texts';

export type SendPaymentQrParams = {
    paymentId: number;
    purchaseTag: string;
    total: number;
    fee?: number;
    method?: string | null;
    paymentUrl: string;
    expiresAt?: Date | null;
};

/**
 * Sends a QR code photo with a copyable link, VPN guidance, and pay/cancel buttons.
 * Falls back to a text message if photo upload fails.
 */
export async function sendPaymentQrMessage(ctx: CustomContext, params: SendPaymentQrParams): Promise<void> {
    const caption = formatTelegramPaymentCaption({
        purchaseTag: params.purchaseTag,
        total: params.total,
        fee: params.fee,
        method: params.method,
        paymentUrl: params.paymentUrl,
        expiresAt: params.expiresAt,
    });
    const keyboard = buildPaymentQrKeyboard(params.paymentId, params.total, params.paymentUrl);

    try {
        const qrBuffer = await generatePaymentQrBuffer(params.paymentUrl);
        await ctx.replyWithPhoto(new InputFile(qrBuffer, 'payment-qr.png'), {
            caption,
            parse_mode: 'HTML',
            reply_markup: keyboard,
        });
    } catch {
        await ctx.reply(caption, {
            parse_mode: 'HTML',
            reply_markup: keyboard,
        });
    }
}

/**
 * Sends QR code + payment link for each live awaiting payment (up to 5).
 */
export async function sendAwaitingLinksWithQr(ctx: CustomContext, links: AwaitingLink[]): Promise<void> {
    if (links.length === 0) {
        await ctx.reply(awaitingLinksText(links), { parse_mode: 'HTML' });
        return;
    }

    for (const link of links.slice(0, 5)) {
        await sendPaymentQrMessage(ctx, {
            paymentId: link.paymentId,
            purchaseTag: link.tag,
            total: link.total,
            fee: link.fee,
            method: link.method,
            paymentUrl: link.paymentUrl,
            expiresAt: link.expiresAt,
        });
    }
}
