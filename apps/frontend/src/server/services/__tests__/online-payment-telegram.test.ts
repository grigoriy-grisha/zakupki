import { ForbiddenError, ValidationError } from '@zakupki/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockSendPhoto = vi.fn();
const mockGetTelegramAdminApi = vi.fn();

vi.mock('../../lib/telegram-admin-api', () => ({
    getTelegramAdminApi: () => mockGetTelegramAdminApi(),
}));

import { OnlinePaymentService } from '../online-payment.service';

type AwaitingRow = {
    id: number;
    userId: number;
    purchaseId: number;
    amount: number;
    feeAmount: number | null;
    status: string;
    method: string;
    paymentUrl: string | null;
    expiresAt: Date | null;
    purchase: { tag: string } | null;
};

function makeService(row: AwaitingRow | null, telegramId: string | null = '123456789') {
    const repo = {
        findAwaitingWithPurchase: vi.fn(async () => row),
    };
    const users = {
        findTelegramIdByUserId: vi.fn(async () => telegramId),
    };
    const service = new OnlinePaymentService(
        repo as never,
        users as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        () => null,
    );
    return { service, repo, users };
}

function livePayment(overrides: Partial<AwaitingRow> = {}): AwaitingRow {
    return {
        id: 42,
        userId: 7,
        purchaseId: 101,
        amount: 292.25,
        feeAmount: 0,
        status: 'AWAITING',
        method: 'TBANK_SBP',
        paymentUrl: 'https://qr.nspk.ru/AD100004BAL7227F92407512',
        expiresAt: new Date(Date.now() + 20 * 60 * 1000),
        purchase: { tag: '#MR-8' },
        ...overrides,
    };
}

describe('OnlinePaymentService.sendLinkToTelegram', () => {
    beforeEach(() => {
        mockSendPhoto.mockReset();
        mockGetTelegramAdminApi.mockReturnValue({ sendPhoto: mockSendPhoto });
    });

    it('rejects when payment is missing or belongs to another user', async () => {
        const missing = makeService(null);
        await expect(missing.service.sendLinkToTelegram(7, 42)).rejects.toThrow(ForbiddenError);

        const foreign = makeService(livePayment({ userId: 99 }));
        await expect(foreign.service.sendLinkToTelegram(7, 42)).rejects.toThrow(ForbiddenError);
        expect(mockSendPhoto).not.toHaveBeenCalled();
    });

    it('rejects non-awaiting or expired links', async () => {
        const confirmed = makeService(livePayment({ status: 'CONFIRMED' }));
        await expect(confirmed.service.sendLinkToTelegram(7, 42)).rejects.toThrow(ValidationError);

        const expired = makeService(livePayment({ expiresAt: new Date(Date.now() - 1000) }));
        await expect(expired.service.sendLinkToTelegram(7, 42)).rejects.toThrow(ValidationError);
        expect(mockSendPhoto).not.toHaveBeenCalled();
    });

    it('rejects when user has no linked Telegram account', async () => {
        const { service } = makeService(livePayment(), null);
        await expect(service.sendLinkToTelegram(7, 42)).rejects.toThrow('не привязан Telegram');
        expect(mockSendPhoto).not.toHaveBeenCalled();
    });

    it('sends QR photo with inline pay/cancel buttons and copyable URL caption', async () => {
        mockSendPhoto.mockResolvedValue({ message_id: 1 });
        const { service } = makeService(livePayment({ feeAmount: 7.75 }), '555111222');

        await service.sendLinkToTelegram(7, 42);

        expect(mockSendPhoto).toHaveBeenCalledTimes(1);
        const [chatId, file, options] = mockSendPhoto.mock.calls[0] as [
            string,
            { data: unknown },
            {
                caption: string;
                parse_mode: string;
                reply_markup: { inline_keyboard: Array<Array<{ text: string; url?: string; callback_data?: string }>> };
            },
        ];
        expect(chatId).toBe('555111222');
        expect(file).toBeDefined();
        expect(options.parse_mode).toBe('HTML');
        expect(options.caption).toContain('https://qr.nspk.ru/AD100004BAL7227F92407512');
        expect(options.caption).toContain('300');
        expect(options.caption).toContain('VPN');
        const flatButtons = options.reply_markup.inline_keyboard.flat();
        expect(flatButtons.find((b) => b.url)?.url).toBe('https://qr.nspk.ru/AD100004BAL7227F92407512');
        expect(flatButtons.find((b) => b.callback_data)?.callback_data).toBe('pay:cancel:42');
    });
});
