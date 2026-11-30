import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetTelegramInitData = vi.fn<() => string | null>(() => null);

vi.mock('@/lib/telegram-launch-data', () => ({
    getTelegramInitData: () => mockGetTelegramInitData(),
}));

import { canRedirectWithoutGesture, openExternalUrl } from '../client/open-external-url';

type MockWindow = {
    self: unknown;
    top: unknown;
    Telegram?: {
        WebApp?: {
            initData?: string;
            openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
        };
    };
    TelegramWebviewProxy?: {
        postEvent: (eventType: string, eventData: string) => void;
    };
    open: ReturnType<typeof vi.fn>;
    location: { assign: ReturnType<typeof vi.fn> };
};

function setupWindow(overrides: Partial<MockWindow> = {}): MockWindow {
    const win: MockWindow = {
        self: {},
        top: null,
        open: vi.fn(),
        location: { assign: vi.fn() },
        ...overrides,
    };
    if (!('top' in overrides)) {
        win.top = win.self;
    }
    vi.stubGlobal('window', win);
    return win;
}

describe('openExternalUrl', () => {
    beforeEach(() => {
        mockGetTelegramInitData.mockReturnValue(null);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('uses Telegram.WebApp.openLink when inside Telegram Mini App', () => {
        const openLink = vi.fn();
        const win = setupWindow({
            Telegram: { WebApp: { initData: 'user=1&hash=abc', openLink } },
        });

        openExternalUrl('https://qr.nspk.ru/test');

        expect(openLink).toHaveBeenCalledWith('https://qr.nspk.ru/test', { try_instant_view: false });
        expect(win.location.assign).not.toHaveBeenCalled();
    });

    it('falls back to TelegramWebviewProxy when telegram-web-app.js failed to load', () => {
        const postEvent = vi.fn();
        const win = setupWindow({
            TelegramWebviewProxy: { postEvent },
        });

        openExternalUrl('https://qr.nspk.ru/test');

        expect(postEvent).toHaveBeenCalledWith(
            'web_app_open_link',
            JSON.stringify({ url: 'https://qr.nspk.ru/test', try_instant_view: false }),
        );
        expect(win.location.assign).not.toHaveBeenCalled();
    });

    it('uses window.open with null opener when inside an iframe (e.g. VK)', () => {
        const opened = { opener: {} as unknown };
        const open = vi.fn(() => opened);
        const win = setupWindow({ self: { id: 'child' }, top: { id: 'parent' }, open });

        openExternalUrl('https://securepay.tinkoff.ru/pay');

        expect(open).toHaveBeenCalledWith('https://securepay.tinkoff.ru/pay', '_blank');
        expect(opened.opener).toBeNull();
        expect(win.location.assign).not.toHaveBeenCalled();
    });

    it('uses window.location.assign in a regular browser tab', () => {
        const win = setupWindow();

        openExternalUrl('https://securepay.tinkoff.ru/pay');

        expect(win.location.assign).toHaveBeenCalledWith('https://securepay.tinkoff.ru/pay');
    });
});

describe('canRedirectWithoutGesture', () => {
    beforeEach(() => {
        mockGetTelegramInitData.mockReturnValue(null);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('returns true in a regular top-level browser tab', () => {
        setupWindow();
        expect(canRedirectWithoutGesture()).toBe(true);
    });

    it('returns false when getTelegramInitData() has initData even without WebApp script', () => {
        setupWindow();
        mockGetTelegramInitData.mockReturnValue('query_id=1&hash=xyz');
        expect(canRedirectWithoutGesture()).toBe(false);
    });

    it('returns false when TelegramWebviewProxy is present', () => {
        setupWindow({ TelegramWebviewProxy: { postEvent: vi.fn() } });
        expect(canRedirectWithoutGesture()).toBe(false);
    });

    it('returns false inside an iframe', () => {
        setupWindow({ self: { id: 'child' }, top: { id: 'parent' } });
        expect(canRedirectWithoutGesture()).toBe(false);
    });
});
