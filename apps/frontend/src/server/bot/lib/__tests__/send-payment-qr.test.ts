import { describe, expect, it, vi } from 'vitest';

import { sendAwaitingLinksWithQr, sendPaymentQrMessage } from '../send-payment-qr';

function makeMockCtx() {
    return {
        replyWithPhoto: vi.fn(async () => undefined),
        reply: vi.fn(async () => undefined),
    };
}

describe('sendPaymentQrMessage', () => {
    it('sends a QR photo with copyable URL, VPN tip, and pay/cancel inline buttons', async () => {
        const ctx = makeMockCtx();

        await sendPaymentQrMessage(ctx as never, {
            paymentId: 55,
            purchaseTag: '#MR-8',
            total: 292.25,
            fee: 0,
            method: 'TBANK_SBP',
            paymentUrl: 'https://qr.nspk.ru/AD100004BAL7227F92407512',
            expiresAt: new Date('2026-11-30T11:00:00Z'),
        });

        expect(ctx.replyWithPhoto).toHaveBeenCalledTimes(1);
        expect(ctx.reply).not.toHaveBeenCalled();

        const [_file, opts] = ctx.replyWithPhoto.mock.calls[0] as unknown as [
            unknown,
            {
                caption: string;
                parse_mode: string;
                reply_markup: { inline_keyboard: Array<Array<{ text: string; url?: string; callback_data?: string }>> };
            },
        ];
        expect(opts.parse_mode).toBe('HTML');
        expect(opts.caption).toContain('<code>https://qr.nspk.ru/AD100004BAL7227F92407512</code>');
        expect(opts.caption).toContain('VPN');
        expect(opts.caption).toContain('292,25');
        const buttons = opts.reply_markup.inline_keyboard.flat();
        expect(buttons.find((b) => b.url)?.url).toBe('https://qr.nspk.ru/AD100004BAL7227F92407512');
        expect(buttons.find((b) => b.callback_data)?.callback_data).toBe('pay:cancel:55');
    });

    it('falls back to text reply if replyWithPhoto fails', async () => {
        const ctx = makeMockCtx();
        ctx.replyWithPhoto.mockRejectedValueOnce(new Error('upload failed'));

        await sendPaymentQrMessage(ctx as never, {
            paymentId: 56,
            purchaseTag: '#MR-9',
            total: 500,
            method: 'TBANK_CARD',
            paymentUrl: 'https://securepay.tinkoff.ru/pay/56',
        });

        expect(ctx.reply).toHaveBeenCalledTimes(1);
        const [text, opts] = ctx.reply.mock.calls[0] as unknown as [string, { parse_mode: string }];
        expect(opts.parse_mode).toBe('HTML');
        expect(text).toContain('<code>https://securepay.tinkoff.ru/pay/56</code>');
    });
});

describe('sendAwaitingLinksWithQr', () => {
    it('sends a QR photo message for each live link', async () => {
        const ctx = makeMockCtx();

        await sendAwaitingLinksWithQr(ctx as never, [
            {
                paymentId: 10,
                purchaseId: 1,
                tag: '#A1',
                total: 100,
                fee: 0,
                method: 'TBANK_SBP',
                paymentUrl: 'https://qr.nspk.ru/link1',
                expiresAt: null,
            },
            {
                paymentId: 11,
                purchaseId: 2,
                tag: '#B2',
                total: 250,
                fee: 5,
                method: 'TBANK_CARD',
                paymentUrl: 'https://securepay.tinkoff.ru/link2',
                expiresAt: null,
            },
        ]);

        expect(ctx.replyWithPhoto).toHaveBeenCalledTimes(2);
    });

    it('falls back to awaitingLinksText when there are no links', async () => {
        const ctx = makeMockCtx();

        await sendAwaitingLinksWithQr(ctx as never, []);

        expect(ctx.replyWithPhoto).not.toHaveBeenCalled();
        expect(ctx.reply).toHaveBeenCalledTimes(1);
        const [text] = ctx.reply.mock.calls[0] as unknown as [string];
        expect(text).toContain('/payments');
    });
});
