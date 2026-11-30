import { describe, expect, it } from 'vitest';

import { summarizePaymentBreakdown } from '../payment-utils';

const PLETU = { id: 1, code: 'PLETU', type: 'PERCENT', value: 4, minAmount: null };

describe('summarizePaymentBreakdown', () => {
    it('matches the exact #CЗ10_BEADSMITH numbers (cash vs promo discount vs remaining)', () => {
        const result = summarizePaymentBreakdown(159063.25, [
            {
                status: 'CONFIRMED',
                amount: 103680,
                children: [{ amount: 4320, promoCodeId: 1, promoCode: PLETU }],
            },
            {
                status: 'REJECTED',
                amount: 44701,
                children: [{ amount: 1862.54, promoCodeId: 1, promoCode: PLETU }],
            },
            {
                status: 'CONFIRMED',
                amount: 44701,
                children: [{ amount: 1862.54, promoCodeId: 1, promoCode: PLETU }],
            },
        ]);

        expect(result).toEqual({
            hasPromo: true,
            promoCode: 'PLETU',
            confirmedCash: 148381,
            confirmedDiscount: 6182.54,
            confirmedCovered: 154563.54,
            remainingBeforePromo: 4499.71,
            remainingCash: 4319.72,
            remainingDiscount: 179.99,
            totalPromoDiscount: 6362.53,
            effectiveDueCash: 152700.72,
        });
    });

    it('reports hasPromo=false when there are no promo codes', () => {
        const result = summarizePaymentBreakdown(2000, [
            { status: 'CONFIRMED', amount: 1200, children: [] },
            { status: 'PENDING', amount: 800, children: [] },
        ]);

        expect(result).toEqual({
            hasPromo: false,
            promoCode: null,
            confirmedCash: 1200,
            confirmedDiscount: 0,
            confirmedCovered: 1200,
            remainingBeforePromo: 800,
            remainingCash: 800,
            remainingDiscount: 0,
            totalPromoDiscount: 0,
            effectiveDueCash: 2000,
        });
    });

    it('tracks remaining budget for a partially used FIXED promo code', () => {
        const fixed = { id: 2, code: 'GIFT500', type: 'FIXED', value: 500, minAmount: null };
        const result = summarizePaymentBreakdown(1200, [
            {
                status: 'CONFIRMED',
                amount: 300,
                children: [{ amount: 200, promoCodeId: 2, promoCode: fixed }],
            },
        ]);

        expect(result).toEqual({
            hasPromo: true,
            promoCode: 'GIFT500',
            confirmedCash: 300,
            confirmedDiscount: 200,
            confirmedCovered: 500,
            remainingBeforePromo: 700,
            remainingCash: 400,
            remainingDiscount: 300,
            totalPromoDiscount: 500,
            effectiveDueCash: 700,
        });
    });

    it('subtracts partial refund cash and reversed promo discount share', () => {
        const promo = { id: 3, code: 'SALE10', type: 'PERCENT', value: 10, minAmount: null };
        const result = summarizePaymentBreakdown(1000, [
            {
                status: 'CONFIRMED',
                amount: 900,
                children: [{ amount: 100, promoCodeId: 3, promoCode: promo }],
            },
            {
                status: 'CONFIRMED',
                amount: -180,
                children: [{ amount: -20, promoCodeId: 3, promoCode: null }],
            },
        ]);

        expect(result).toEqual({
            hasPromo: true,
            promoCode: 'SALE10',
            confirmedCash: 720,
            confirmedDiscount: 80,
            confirmedCovered: 800,
            remainingBeforePromo: 200,
            remainingCash: 180,
            remainingDiscount: 20,
            totalPromoDiscount: 100,
            effectiveDueCash: 900,
        });
    });

    it('clamps remaining amounts to 0 on an overpaid order', () => {
        const result = summarizePaymentBreakdown(900, [
            {
                status: 'CONFIRMED',
                amount: 900,
                children: [{ amount: 100, promoCodeId: 3, promoCode: { id: 3, code: 'SALE10', type: 'PERCENT', value: 10 } }],
            },
        ]);

        expect(result).toEqual({
            hasPromo: true,
            promoCode: 'SALE10',
            confirmedCash: 900,
            confirmedDiscount: 100,
            confirmedCovered: 1000,
            remainingBeforePromo: 0,
            remainingCash: 0,
            remainingDiscount: 0,
            totalPromoDiscount: 100,
            effectiveDueCash: 800,
        });
    });
});
