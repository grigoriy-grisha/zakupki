'use client';

import { AlertTriangle, Check, Copy, ExternalLink, Loader2, QrCode, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { TelegramIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { copyToClipboard } from '@/lib/client/copy-to-clipboard';
import { openExternalUrl } from '@/lib/client/open-external-url';
import { trpc } from '@/lib/client/trpc';
import { formatRub } from '@/lib/format/money';
import { cn } from '@/lib/utils';

import { PaymentQrCard } from './payment-qr-card';

const STUCK_DELAY_MS = 2500;

export type PaymentLinkPanelProps = {
    paymentId: number;
    paymentUrl: string;
    method: string | null | undefined;
    total: number;
    canSendToTelegram: boolean;
    autoTriggered?: boolean;
    compact?: boolean;
    onCancelPayment?: () => void;
    cancelPending?: boolean;
    onClose?: () => void;
};

export function PaymentLinkPanel({
    paymentId,
    paymentUrl,
    method,
    total,
    canSendToTelegram,
    autoTriggered = false,
    compact = false,
    onCancelPayment,
    cancelPending = false,
    onClose,
}: PaymentLinkPanelProps) {
    const [opening, setOpening] = useState(false);
    const [fallbackMode, setFallbackMode] = useState<'closed' | 'manual' | 'stuck'>('closed');
    const [copied, setCopied] = useState(false);
    const [tgSent, setTgSent] = useState(false);
    const stuckTimerRef = useRef<number | null>(null);
    const copiedTimerRef = useRef<number | null>(null);

    const sendToTgMutation = trpc.payments.sendLinkToTelegram.useMutation({
        onSuccess: () => {
            setTgSent(true);
            toast.success('Ссылка и QR-код отправлены в чат с ботом');
        },
        onError: (err) => toast.error(err.message),
    });

    function clearStuckTimer() {
        if (stuckTimerRef.current != null) {
            window.clearTimeout(stuckTimerRef.current);
            stuckTimerRef.current = null;
        }
    }

    function armStuckDetector() {
        clearStuckTimer();
        setOpening(true);
        stuckTimerRef.current = window.setTimeout(() => {
            stuckTimerRef.current = null;
            setOpening(false);
            if (document.visibilityState === 'visible') {
                setFallbackMode((prev) => (prev === 'closed' ? 'stuck' : prev));
            }
        }, STUCK_DELAY_MS);
    }

    useEffect(() => {
        clearStuckTimer();
        if (copiedTimerRef.current != null) {
            window.clearTimeout(copiedTimerRef.current);
            copiedTimerRef.current = null;
        }
        setOpening(false);
        setFallbackMode('closed');
        setCopied(false);
        setTgSent(false);

        if (autoTriggered) {
            armStuckDetector();
        }
        return () => {
            clearStuckTimer();
            if (copiedTimerRef.current != null) {
                window.clearTimeout(copiedTimerRef.current);
            }
        };
    }, [paymentId, autoTriggered]);

    useEffect(() => {
        if (!opening) return;
        const handleLeftApp = () => {
            if (document.visibilityState === 'hidden') {
                clearStuckTimer();
                setOpening(false);
            }
        };
        const handlePageHide = () => {
            clearStuckTimer();
            setOpening(false);
        };
        document.addEventListener('visibilitychange', handleLeftApp);
        window.addEventListener('pagehide', handlePageHide);
        return () => {
            document.removeEventListener('visibilitychange', handleLeftApp);
            window.removeEventListener('pagehide', handlePageHide);
        };
    }, [opening]);

    function handleOpenBank() {
        armStuckDetector();
        openExternalUrl(paymentUrl);
    }

    async function handleCopy() {
        const ok = await copyToClipboard(paymentUrl);
        if (!ok) {
            toast.error('Не удалось скопировать ссылку');
            return;
        }
        setCopied(true);
        toast.success('Ссылка скопирована — откройте её в браузере без VPN');
        if (copiedTimerRef.current != null) window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = window.setTimeout(() => setCopied(false), 3000);
    }

    function handleSendToTelegram() {
        if (sendToTgMutation.isPending || tgSent) return;
        sendToTgMutation.mutate({ id: paymentId });
    }

    const isSbp = method === 'TBANK_SBP';
    const manualHint = canSendToTelegram
        ? 'Если мешает VPN или неудобно переходить отсюда — используйте QR-код, скопируйте ссылку или отправьте её в Telegram.'
        : 'Если мешает VPN или неудобно переходить отсюда — оплатите по QR-коду или скопируйте ссылку ниже.';

    return (
        <div className={cn('space-y-3', compact && 'space-y-2.5')}>
            <div className="rounded-xl border border-success/30 bg-success/10 p-3 text-13-regular text-fg-secondary">
                <p>
                    Сумма к оплате:{' '}
                    <span className="text-13-semibold tabular-nums text-fg-primary">{formatRub(total)}</span>. Нажмите
                    кнопку ниже — откроется{' '}
                    {isSbp ? 'выбор вашего банка' : 'страница банка, там введите данные карты'}.
                </p>
            </div>

            <Button
                type="button"
                variant="brand"
                size={compact ? 'sm' : 'default'}
                className="w-full gap-2"
                onClick={handleOpenBank}
            >
                {opening ? <Loader2 className="h-4 w-4 animate-spin" /> : <ExternalLink className="h-4 w-4" />}
                {opening ? 'Открываем банк…' : `Оплатить ${formatRub(total)}`}
            </Button>

            {fallbackMode === 'closed' ? (
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="w-full gap-1.5 text-13-medium text-fg-secondary hover:text-fg-primary"
                    onClick={() => setFallbackMode('manual')}
                >
                    <QrCode className="size-4" />
                    Не открывается? QR-код и другие способы
                </Button>
            ) : (
                <div className="animate-fade-in-up space-y-3 pt-1">
                    <div className="flex items-start gap-2.5 rounded-2xl border border-gold/45 bg-warning-50 p-3 text-13-regular text-fg-primary">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
                        <div className="space-y-1">
                            <p className="text-13-semibold">
                                {fallbackMode === 'stuck'
                                    ? 'Страница банка не открылась?'
                                    : 'Другие способы открыть оплату'}
                            </p>
                            <p className="text-12-regular leading-relaxed text-fg-secondary">
                                {fallbackMode === 'stuck'
                                    ? 'Чаще всего мешает включённый VPN — отключите его и нажмите снова, либо оплатите по QR-коду или скопируйте ссылку ниже.'
                                    : manualHint}
                            </p>
                        </div>
                    </div>

                    <PaymentQrCard url={paymentUrl} total={total} method={method} compact={compact} />

                    <div className={cn('grid gap-2', canSendToTelegram ? 'sm:grid-cols-2' : 'grid-cols-1')}>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="w-full gap-1.5"
                            onClick={() => void handleCopy()}
                        >
                            {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
                            {copied ? 'Скопировано' : 'Скопировать ссылку'}
                        </Button>

                        {canSendToTelegram && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="w-full gap-1.5"
                                disabled={sendToTgMutation.isPending || tgSent}
                                onClick={handleSendToTelegram}
                            >
                                {sendToTgMutation.isPending ? (
                                    <Loader2 className="size-4 animate-spin" />
                                ) : tgSent ? (
                                    <Check className="size-4 text-success" />
                                ) : (
                                    <TelegramIcon className="size-4 text-telegram" />
                                )}
                                {tgSent ? 'Отправлено в чат' : 'Прислать в Telegram'}
                            </Button>
                        )}
                    </div>
                </div>
            )}

            {(onCancelPayment || onClose) && (
                <div className="flex flex-col gap-2 pt-1">
                    {onCancelPayment && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="w-full gap-1.5 text-13-medium text-fg-secondary hover:text-primary"
                            disabled={cancelPending}
                            onClick={onCancelPayment}
                        >
                            {cancelPending ? (
                                <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                                <RotateCcw className="size-3.5" />
                            )}
                            Отменить и выбрать другой способ
                        </Button>
                    )}
                    {onClose && (
                        <Button type="button" variant="outline" className="w-full" onClick={onClose}>
                            Закрыть
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
}
