export {};

declare global {
    interface Window {
        Telegram?: {
            WebApp?: {
                initData?: string;
                initDataUnsafe?: {
                    start_param?: string;
                };
                ready?: () => void;
                expand?: () => void;
                openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
                BackButton?: {
                    show: () => void;
                    hide: () => void;
                    onClick: (callback: () => void) => void;
                    offClick: (callback: () => void) => void;
                };
            };
            Login?: {
                auth: (options: { bot_id: number; request_access: boolean }, callback: (user: unknown) => void) => void;
            };
        };
        TelegramWebviewProxy?: {
            postEvent: (eventType: string, eventData: string) => void;
        };
    }
}
