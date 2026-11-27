'use client';

import { useEffect, useState } from 'react';

import { getTelegramInitData } from '@/lib/telegram-launch-data';

const DETECT_INTERVAL_MS = 250;
const DETECT_MAX_TRIES = 16;

export function useTelegramWebApp() {
    const [initData, setInitData] = useState<string | null>(null);
    const [isTelegramWebApp, setIsTelegramWebApp] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [isMounted, setIsMounted] = useState(false);

    useEffect(() => {
        setIsMounted(true);
        let tries = 0;
        const detect = () => {
            const tg = window.Telegram?.WebApp;
            // initData есть в hash стартового URL сразу, не ждём скрипт telegram.org.
            const data = getTelegramInitData();
            if (data) {
                setInitData(data);
                setIsTelegramWebApp(true);
                setIsLoading(false);
            }
            if (tg?.initData) {
                tg.ready?.();
                tg.expand?.();
                setInitData(tg.initData);
                setIsTelegramWebApp(true);
                setIsLoading(false);
                clearInterval(timer);
                return;
            }
            tries += 1;
            if (tries >= DETECT_MAX_TRIES) {
                setIsLoading(false);
                clearInterval(timer);
            }
        };
        const timer = window.setInterval(detect, DETECT_INTERVAL_MS);
        detect();
        return () => clearInterval(timer);
    }, []);

    return { initData, isTelegramWebApp, isLoading, isMounted };
}
