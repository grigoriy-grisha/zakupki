/**
 * initData мини-аппа Telegram без ожидания telegram-web-app.js.
 *
 * Telegram кладёт initData в hash стартового URL (`#tgWebAppData=...`) сразу при открытии.
 * Скрипт telegram.org грузится после гидрации (и бывает медленным), поэтому первые запросы
 * уходили без авторизации — страница закупки показывала «Закупка не найдена». Берём данные
 * из hash и запоминаем: редирект по startapp на страницу закупки hash стирает.
 */

const STORAGE_KEY = 'zk:tgWebAppData';

let cached: string | null = null;

export function parseInitDataFromHash(hash: string): string | null {
    const raw = hash.startsWith('#') ? hash.slice(1) : hash;
    if (!raw) return null;
    const value = new URLSearchParams(raw).get('tgWebAppData');
    return value && value.includes('hash=') ? value : null;
}

function readStorage(): string | null {
    try {
        return window.sessionStorage.getItem(STORAGE_KEY);
    } catch {
        return null;
    }
}

function writeStorage(value: string): void {
    try {
        window.sessionStorage.setItem(STORAGE_KEY, value);
    } catch {
        // sessionStorage может быть недоступен — хватит кэша в памяти.
    }
}

export function getTelegramInitData(): string | null {
    if (typeof window === 'undefined') return null;

    const live = window.Telegram?.WebApp?.initData;
    if (live) {
        if (live !== cached) {
            cached = live;
            writeStorage(live);
        }
        return live;
    }
    if (cached) return cached;

    const fromHash = parseInitDataFromHash(window.location.hash);
    if (fromHash) {
        cached = fromHash;
        writeStorage(fromHash);
        return fromHash;
    }

    cached = readStorage();
    return cached;
}
