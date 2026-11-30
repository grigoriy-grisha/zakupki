'use client';

import { Download, Loader2 } from 'lucide-react';
import QRCode from 'qrcode';
import { useId, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { formatRub } from '@/lib/format/money';
import { cn } from '@/lib/utils';

const QUIET_MODULES = 4;
const BRAND_BURGUNDY = '#8c0f06';
const BRAND_BURGUNDY_DEEP = '#7a110a';
const BRAND_ESPRESSO = '#2e1f1c';
const BRAND_CHARCOAL = '#382622';
const BRAND_GOLD = '#cca05b';

const BRAND_EMBLEM_PATHS = [
    'M90.0376 20.168C95.6068 20.168 100.122 15.6532 100.122 10.084C100.122 4.51475 95.6068 0 90.0376 0C84.4684 0 79.9536 4.51475 79.9536 10.084C79.9536 15.6532 84.4684 20.168 90.0376 20.168Z',
    'M102.678 9.69553V4.24075L107.403 6.96814L112.128 9.69553L107.403 12.4229L102.678 15.1503V9.69553Z',
    'M90.0684 98.3714L82.6529 83.2921L90.0684 68.2153L97.4864 83.2921L90.0684 98.3714Z',
    'M116.395 84.6684L108.557 69.8053L91.9986 66.9453L99.8393 81.8059L116.395 84.6684Z',
    'M63.7406 84.6684L71.5813 69.8053L88.1373 66.9453L80.2991 81.8059L63.7406 84.6684Z',
    'M88.5767 65.1973L71.001 35.0387C65.4848 22.3772 82.2595 13.969 88.5767 25.967',
    'M91.4967 65.1973L109.072 35.0387C114.589 22.3772 97.8139 13.969 91.4967 25.967',
] as const;

type FinderCorner = { x: number; y: number };

function isInFinder(row: number, col: number, size: number): boolean {
    const inTop = row < 7;
    const inBottom = row >= size - 7;
    const inLeft = col < 7;
    const inRight = col >= size - 7;
    return (inTop && inLeft) || (inTop && inRight) || (inBottom && inLeft);
}

function isInCenterHole(row: number, col: number, center: number, holeHalf: number): boolean {
    return Math.abs(col + 0.5 - center) < holeHalf && Math.abs(row + 0.5 - center) < holeHalf;
}

type QrArtwork = {
    size: number;
    viewBoxSize: number;
    center: number;
    holeHalf: number;
    finders: FinderCorner[];
    modulesPath: string;
};

const fmt = (n: number): string => String(Math.round(n * 1000) / 1000);

function buildFluidModulesPath(size: number, active: Set<string>): string {
    const r = 0.42;
    const eps = 0.015;
    const parts: string[] = [];

    for (let row = 0; row < size; row += 1) {
        for (let col = 0; col < size; col += 1) {
            if (!active.has(`${row}:${col}`)) continue;

            const hasTop = active.has(`${row - 1}:${col}`);
            const hasRight = active.has(`${row}:${col + 1}`);
            const hasBottom = active.has(`${row + 1}:${col}`);
            const hasLeft = active.has(`${row}:${col - 1}`);

            const x0 = QUIET_MODULES + col - (hasLeft ? eps : 0);
            const y0 = QUIET_MODULES + row - (hasTop ? eps : 0);
            const x1 = QUIET_MODULES + col + 1 + (hasRight ? eps : 0);
            const y1 = QUIET_MODULES + row + 1 + (hasBottom ? eps : 0);

            const roundTL = !hasTop && !hasLeft;
            const roundTR = !hasTop && !hasRight;
            const roundBR = !hasBottom && !hasRight;
            const roundBL = !hasBottom && !hasLeft;

            let d = roundTL ? `M${fmt(x0 + r)} ${fmt(y0)}` : `M${fmt(x0)} ${fmt(y0)}`;
            d += roundTR
                ? `L${fmt(x1 - r)} ${fmt(y0)}Q${fmt(x1)} ${fmt(y0)} ${fmt(x1)} ${fmt(y0 + r)}`
                : `L${fmt(x1)} ${fmt(y0)}`;
            d += roundBR
                ? `L${fmt(x1)} ${fmt(y1 - r)}Q${fmt(x1)} ${fmt(y1)} ${fmt(x1 - r)} ${fmt(y1)}`
                : `L${fmt(x1)} ${fmt(y1)}`;
            d += roundBL
                ? `L${fmt(x0 + r)} ${fmt(y1)}Q${fmt(x0)} ${fmt(y1)} ${fmt(x0)} ${fmt(y1 - r)}`
                : `L${fmt(x0)} ${fmt(y1)}`;
            d += roundTL
                ? `L${fmt(x0)} ${fmt(y0 + r)}Q${fmt(x0)} ${fmt(y0)} ${fmt(x0 + r)} ${fmt(y0)}Z`
                : `L${fmt(x0)} ${fmt(y0)}Z`;

            parts.push(d);
        }
    }

    return parts.join('');
}

function buildQrArtwork(url: string): QrArtwork | null {
    if (!url) return null;
    try {
        const qr = QRCode.create(url, { errorCorrectionLevel: 'H' });
        const size = qr.modules.size;
        const center = size / 2;
        const rawHole = Math.min(11, Math.max(7, Math.round(size * 0.2)));
        const holeModules = rawHole % 2 === 0 ? rawHole + 1 : rawHole;
        const holeHalf = holeModules / 2;

        const active = new Set<string>();
        for (let row = 0; row < size; row += 1) {
            for (let col = 0; col < size; col += 1) {
                if (isInFinder(row, col, size)) continue;
                if (isInCenterHole(row, col, center, holeHalf)) continue;
                if (qr.modules.get(row, col)) {
                    active.add(`${row}:${col}`);
                }
            }
        }

        return {
            size,
            viewBoxSize: size + QUIET_MODULES * 2,
            center: QUIET_MODULES + center,
            holeHalf,
            finders: [
                { x: QUIET_MODULES, y: QUIET_MODULES },
                { x: QUIET_MODULES + size - 7, y: QUIET_MODULES },
                { x: QUIET_MODULES, y: QUIET_MODULES + size - 7 },
            ],
            modulesPath: buildFluidModulesPath(size, active),
        };
    } catch {
        return null;
    }
}

function getEmblemTransform(center: number, holeHalf: number): string {
    const innerRadius = holeHalf - 0.95;
    const scale = (innerRadius * 1.55) / 98.4;
    return `translate(${fmt(center)} ${fmt(center)}) scale(${fmt(scale)}) translate(-90.07 -49.19)`;
}

function buildStandaloneQrSvg(artwork: QrArtwork): string {
    const gradId = 'qr-grad-export';
    const emblemTransform = getEmblemTransform(artwork.center, artwork.holeHalf);

    const findersSvg = artwork.finders
        .map(
            (f) =>
                `<rect x="${f.x}" y="${f.y}" width="7" height="7" rx="2" fill="${BRAND_BURGUNDY}"/>` +
                `<rect x="${f.x + 1}" y="${f.y + 1}" width="5" height="5" rx="1.25" fill="#ffffff"/>` +
                `<rect x="${f.x + 2}" y="${f.y + 2}" width="3" height="3" rx="0.95" fill="${BRAND_ESPRESSO}"/>`,
        )
        .join('');

    const emblemSvg = BRAND_EMBLEM_PATHS.map((d) => `<path d="${d}" fill="${BRAND_BURGUNDY}"/>`).join('');

    return (
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${artwork.viewBoxSize} ${artwork.viewBoxSize}" width="768" height="768">` +
        `<defs><linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">` +
        `<stop offset="0%" stop-color="${BRAND_ESPRESSO}"/>` +
        `<stop offset="50%" stop-color="${BRAND_BURGUNDY_DEEP}"/>` +
        `<stop offset="100%" stop-color="${BRAND_CHARCOAL}"/>` +
        `</linearGradient></defs>` +
        `<rect width="${artwork.viewBoxSize}" height="${artwork.viewBoxSize}" fill="#ffffff"/>` +
        `<path d="${artwork.modulesPath}" fill="url(#${gradId})"/>` +
        findersSvg +
        `<circle cx="${fmt(artwork.center)}" cy="${fmt(artwork.center)}" r="${fmt(artwork.holeHalf - 0.15)}" fill="#ffffff"/>` +
        `<circle cx="${fmt(artwork.center)}" cy="${fmt(artwork.center)}" r="${fmt(artwork.holeHalf - 0.45)}" fill="#fffdf9" stroke="${BRAND_GOLD}" stroke-width="0.28"/>` +
        `<g transform="${emblemTransform}">${emblemSvg}</g>` +
        `</svg>`
    );
}

async function renderQrPngBlob(artwork: QrArtwork): Promise<Blob | null> {
    const canvasSize = 768;
    const svgText = buildStandaloneQrSvg(artwork);
    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;

    const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => resolve(null);
        image.src = dataUrl;
    });
    if (!img) return null;

    const canvas = document.createElement('canvas');
    canvas.width = canvasSize;
    canvas.height = canvasSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasSize, canvasSize);
    ctx.drawImage(img, 0, 0, canvasSize, canvasSize);

    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}

export type PaymentQrCardProps = {
    url: string;
    total: number;
    method: string | null | undefined;
    compact?: boolean;
};

export function PaymentQrCard({ url, total, method, compact = false }: PaymentQrCardProps) {
    const [saving, setSaving] = useState(false);
    const gradId = useId().replace(/:/g, '');
    const artwork = useMemo(() => buildQrArtwork(url), [url]);

    if (!artwork) return null;

    const isSbp = method === 'TBANK_SBP';
    const badgeLabel = isSbp ? 'СБП · Оплата по QR' : 'Оплата по QR';
    const caption = isSbp
        ? 'Отсканируйте камерой или сохраните QR — в приложении банка выберите «Оплата по QR» → «Из галереи».'
        : 'Отсканируйте камерой телефона (без VPN), чтобы открыть страницу оплаты.';
    const emblemTransform = getEmblemTransform(artwork.center, artwork.holeHalf);

    async function handleSaveQr() {
        if (!artwork || saving) return;
        setSaving(true);
        try {
            const blob = await renderQrPngBlob(artwork);
            if (!blob) {
                toast.error('Не удалось подготовить QR-код');
                return;
            }
            const file = new File([blob], 'payment-qr.png', { type: 'image/png' });
            if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
                try {
                    await navigator.share({
                        files: [file],
                        title: 'QR-код для оплаты',
                    });
                    return;
                } catch (err) {
                    if (err instanceof Error && err.name === 'AbortError') return;
                }
            }
            const objectUrl = URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = objectUrl;
            anchor.download = 'payment-qr.png';
            document.body.appendChild(anchor);
            anchor.click();
            document.body.removeChild(anchor);
            window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
            toast.success('QR-код сохранён');
        } finally {
            setSaving(false);
        }
    }

    return (
        <div
            className={cn(
                'relative overflow-hidden rounded-2xl border border-gold/50 bg-gradient-to-b from-[#fffdf9] via-bg-card to-[#f6ecdc] shadow-xs',
                compact ? 'p-3.5' : 'p-4 sm:p-5',
            )}
        >
            <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/45 bg-white/85 px-2.5 py-1 text-11-semibold text-fg-primary shadow-2xs">
                    <span className="size-1.5 rounded-full bg-primary" />
                    {badgeLabel}
                </span>
                <span className="text-16-semibold tabular-nums text-primary">{formatRub(total)}</span>
            </div>

            <div className="mt-3.5 flex flex-col items-center">
                <div className={cn('relative w-full p-1.5', compact ? 'max-w-[200px]' : 'max-w-[236px]')}>
                    {/* Corner gold accents outside the white quiet zone */}
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute top-0 left-0 size-4 rounded-tl-xl border-t-2 border-l-2 border-gold/70"
                    />
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute top-0 right-0 size-4 rounded-tr-xl border-t-2 border-r-2 border-gold/70"
                    />
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-0 left-0 size-4 rounded-bl-xl border-b-2 border-l-2 border-gold/70"
                    />
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute right-0 bottom-0 size-4 rounded-br-xl border-r-2 border-b-2 border-gold/70"
                    />

                    <div className="rounded-2xl bg-white p-2.5 shadow-[0_10px_28px_-10px_rgba(140,15,6,0.18)] ring-1 ring-gold/30 sm:p-3">
                        <svg
                            viewBox={`0 0 ${artwork.viewBoxSize} ${artwork.viewBoxSize}`}
                            className="block h-auto w-full"
                            role="img"
                            aria-label={`QR-код на оплату ${formatRub(total)}`}
                        >
                            <defs>
                                <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                                    <stop offset="0%" stopColor={BRAND_ESPRESSO} />
                                    <stop offset="50%" stopColor={BRAND_BURGUNDY_DEEP} />
                                    <stop offset="100%" stopColor={BRAND_CHARCOAL} />
                                </linearGradient>
                            </defs>

                            <rect width={artwork.viewBoxSize} height={artwork.viewBoxSize} fill="#ffffff" />
                            <path d={artwork.modulesPath} fill={`url(#${gradId})`} />

                            {artwork.finders.map((finder, idx) => (
                                <g key={idx}>
                                    <rect
                                        x={finder.x}
                                        y={finder.y}
                                        width={7}
                                        height={7}
                                        rx={2}
                                        fill={BRAND_BURGUNDY}
                                    />
                                    <rect
                                        x={finder.x + 1}
                                        y={finder.y + 1}
                                        width={5}
                                        height={5}
                                        rx={1.25}
                                        fill="#ffffff"
                                    />
                                    <rect
                                        x={finder.x + 2}
                                        y={finder.y + 2}
                                        width={3}
                                        height={3}
                                        rx={0.95}
                                        fill={BRAND_ESPRESSO}
                                    />
                                </g>
                            ))}

                            <circle
                                cx={artwork.center}
                                cy={artwork.center}
                                r={artwork.holeHalf - 0.15}
                                fill="#ffffff"
                            />
                            <circle
                                cx={artwork.center}
                                cy={artwork.center}
                                r={artwork.holeHalf - 0.45}
                                fill="#fffdf9"
                                stroke={BRAND_GOLD}
                                strokeWidth={0.28}
                            />
                            <g transform={emblemTransform}>
                                {BRAND_EMBLEM_PATHS.map((d, idx) => (
                                    <path key={idx} d={d} fill={BRAND_BURGUNDY} />
                                ))}
                            </g>
                        </svg>
                    </div>
                </div>

                <p className="mt-3 text-center text-12-regular leading-relaxed text-fg-secondary">{caption}</p>

                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-2.5 h-8 gap-1.5 border-gold/50 bg-white/90 text-12-semibold hover:bg-white"
                    disabled={saving}
                    onClick={() => void handleSaveQr()}
                >
                    {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
                    Сохранить QR
                </Button>
            </div>
        </div>
    );
}
