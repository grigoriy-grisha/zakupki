import { describe, expect, it } from 'vitest';

import { awaitingLinksKeyboard, awaitingLinksText, liveAwaitingLinks, paymentsCancelKeyboard } from '../payment-texts';

const NOW = Date.UTC(2026, 10, 27, 16, 30);
const HOUR = 60 * 60 * 1000;

function awaiting(overrides: Record<string, unknown> = {}) {
    return {
        id: 7,
        purchaseId: 310,
        status: 'AWAITING',
        amount: 718.17,
        feeAmount: 0,
        children: [],
        purchase: { tag: '#C310_Хрусталь' },
        paymentUrl: 'https://pay.tbank.ru/abc',
        expiresAt: new Date(NOW + HOUR / 2),
        ...overrides,
    };
}

type Button = { text: string; url?: string; callback_data?: string };
const buttons = (kb: { inline_keyboard: Button[][] } | undefined) => (kb?.inline_keyboard ?? []).flat();

describe('liveAwaitingLinks', () => {
    it('returns a live link with bank total including fee', () => {
        const [link] = liveAwaitingLinks([awaiting({ feeAmount: 10.5 })], NOW);
        expect(link).toMatchObject({
            paymentId: 7,
            purchaseId: 310,
            tag: '#C310_Хрусталь',
            total: 728.67,
            paymentUrl: 'https://pay.tbank.ru/abc',
        });
    });

    it('skips expired links, links without URL and non-awaiting payments', () => {
        const links = liveAwaitingLinks(
            [
                awaiting({ expiresAt: new Date(NOW - 1) }),
                awaiting({ paymentUrl: null }),
                awaiting({ status: 'CONFIRMED' }),
            ],
            NOW,
        );
        expect(links).toEqual([]);
    });
});

describe('awaitingLinksKeyboard', () => {
    it('has an URL button to open the link and a cancel button', () => {
        const links = liveAwaitingLinks([awaiting()], NOW);
        const btns = buttons(awaitingLinksKeyboard(links));
        expect(btns.find((b) => b.url)?.url).toBe('https://pay.tbank.ru/abc');
        expect(btns.find((b) => b.callback_data)?.callback_data).toBe('pay:cancel:7');
    });

    it('is undefined without links', () => {
        expect(awaitingLinksKeyboard([])).toBeUndefined();
    });
});

describe('awaitingLinksText', () => {
    it('mentions purchase and amount, escapes HTML', () => {
        const text = awaitingLinksText(liveAwaitingLinks([awaiting({ purchase: { tag: '<b>x' } })], NOW));
        expect(text).toContain('&lt;b&gt;x');
        expect(text).toContain('718,17');
        expect(text).toContain('кнопкой ниже');
    });

    it('falls back to /payments when no live link', () => {
        expect(awaitingLinksText([])).toContain('/payments');
    });
});

describe('paymentsCancelKeyboard', () => {
    it('adds pay button for a live awaiting link', () => {
        const btns = buttons(paymentsCancelKeyboard([awaiting()], NOW));
        expect(btns.map((b) => b.url ?? b.callback_data)).toEqual(['https://pay.tbank.ru/abc', 'pay:cancel:7']);
    });

    it('keeps only cancel for an expired link', () => {
        const btns = buttons(paymentsCancelKeyboard([awaiting({ expiresAt: new Date(NOW - 1) })], NOW));
        expect(btns.map((b) => b.callback_data)).toEqual(['pay:cancel:7']);
    });
});
