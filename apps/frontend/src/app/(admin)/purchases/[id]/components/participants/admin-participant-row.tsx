'use client';

import type { HandoffStatus } from '@zakupki/types';
import { ChevronDown, ChevronRight, CircleAlert, CircleCheck, CircleX, Clock, Trash2 } from 'lucide-react';
import { memo, useState } from 'react';

import { HandoffStatusSelect } from '@/components/admin/handoff-status-select';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Highlight } from '@/components/shared/highlight';
import { UserAvatar } from '@/components/shared/user-avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatPaidPercent, formatRub } from '@/lib/format/money';
import { summarizePaymentBreakdown } from '@/lib/payment-utils';
import { cn } from '@/lib/utils';

import { getPaymentStatus } from '../../../lib/payment-status';
import { useParticipantOrderActions } from '../../hooks';
import type { OrderComment } from '../../hooks/use-participants-data';
import type { PaymentRef } from '../../lib/types';
import { type PurchaseItemOption } from './admin-order-controls';
import { ParticipantCommentStrip } from './participant-comment-strip';
import { ParticipantOrdersPanel } from './participant-orders-panel';
import { ParticipantPaymentsPanel } from './participant-payments-panel';
import type { ParticipantOrder } from './types';

interface AdminParticipantRowProps {
    userId: number;
    name: string;
    username?: string;
    avatarUrl?: string | null;
    consentAt?: Date | null;
    purchaseId: number;
    onOpenProfile: (userId: number) => void;
    purchaseOrderId?: number | null;
    orderComment: OrderComment | null;
    handoffStatus: HandoffStatus | null;
    orders: ParticipantOrder[];
    payments: PaymentRef[];
    purchaseItems: PurchaseItemOption[];
    due: number;
    paid: number;
    pending: number;
    onPaymentClick: (id: number) => void;
    searchQuery?: string;
    defaultOpen?: boolean;
}

export const AdminParticipantRow = memo(function AdminParticipantRow({
    userId,
    name,
    username,
    avatarUrl,
    consentAt,
    purchaseId,
    onOpenProfile,
    purchaseOrderId,
    orderComment,
    handoffStatus,
    orders,
    payments,
    purchaseItems,
    due,
    paid,
    pending,
    onPaymentClick,
    searchQuery = '',
    defaultOpen = false,
}: AdminParticipantRowProps) {
    const [open, setOpen] = useState(defaultOpen);
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [deleteLineTarget, setDeleteLineTarget] = useState<{ purchaseItemId: number; name: string } | null>(null);

    const orderActions = useParticipantOrderActions(purchaseId);
    const actionPending =
        orderActions.adminAdjust.isPending ||
        orderActions.adminSetQuantity.isPending ||
        orderActions.adminAdjustPackage.isPending ||
        orderActions.deleteAllByUserItem.isPending;

    const paymentStatus = getPaymentStatus(due, paid);
    const isPaid = paymentStatus === 'paid';
    const hasPending = pending > 0 && !isPaid;
    const canComment = purchaseOrderId != null;
    const breakdown = summarizePaymentBreakdown(due, payments);

    const q = searchQuery.trim().toLowerCase().replace(/^@/, '');
    const nameMatched = q !== '' && name.toLowerCase().includes(q);
    const usernameMatched = q !== '' && (username ?? '').toLowerCase().includes(q);
    const participantComment = orderComment?.comment ?? '';
    const commentMatched = q !== '' && participantComment.toLowerCase().includes(q);
    const matchedItems =
        q === '' ? [] : orders.filter((o) => (o.purchaseItem?.adminComment ?? '').toLowerCase().includes(q));
    const showMatchStrips = q !== '' && !nameMatched && !usernameMatched && (commentMatched || matchedItems.length > 0);

    return (
        <div className="overflow-hidden rounded-2xl border-2 border-primary/15 bg-bg-soft">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:px-4">
                <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => setOpen((p) => !p)}
                    aria-label={open ? 'Скрыть детали' : 'Показать заказы и оплаты'}
                    aria-expanded={open}
                    className="size-7 shrink-0 rounded-full text-fg-secondary"
                >
                    {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                </Button>

                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        onOpenProfile(userId);
                    }}
                    title="Открыть профиль участника"
                    className={cn(
                        // Имя не сжимается в ноль: при нехватке места суммы и статусы переносятся на вторую строку.
                        'group flex min-w-[12rem] flex-1 basis-56 items-center gap-2 rounded-xl px-2 py-1.5 -mx-2 -my-1.5 text-left',
                        'transition-colors hover:bg-primary/10',
                    )}
                >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-12-semibold text-primary">
                        {avatarUrl ? <UserAvatar src={avatarUrl} className="size-8" /> : name.charAt(0)}
                    </div>
                    <div className="min-w-0">
                        <p className="truncate text-14-semibold text-fg-primary transition-colors group-hover:text-primary">
                            <Highlight text={name} query={searchQuery} />
                        </p>
                        {username && (
                            <p className="truncate text-12-regular text-fg-tertiary">
                                @<Highlight text={username} query={searchQuery} />
                            </p>
                        )}
                        <p
                            className={cn(
                                'mt-0.5 flex items-center gap-1 truncate text-12-regular',
                                consentAt ? 'text-success' : 'text-warning',
                            )}
                        >
                            {consentAt ? (
                                <CircleCheck className="size-3 shrink-0" aria-hidden />
                            ) : (
                                <CircleX className="size-3 shrink-0" aria-hidden />
                            )}
                            {consentAt
                                ? `Согласие ПД · ${consentAt.toLocaleString('ru-RU', {
                                      day: '2-digit',
                                      month: '2-digit',
                                      year: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                  })}`
                                : 'Согласие ПД не получено'}
                        </p>
                    </div>
                </button>

                <div className="hidden shrink-0 items-center gap-3 sm:flex">
                    <div className="w-[64px] text-center">
                        <p className="whitespace-nowrap text-13-medium tabular-nums text-fg-primary">
                            {purchaseOrderId != null ? `№ ${purchaseOrderId}` : '—'}
                        </p>
                    </div>

                    <div className="w-[60px] text-center">
                        <Badge type="subtle" variant="neutral" size="sm">
                            {orders.length} поз.
                        </Badge>
                    </div>

                    <div className="min-w-[116px] text-right">
                        <span className="text-12-regular text-fg-tertiary">К оплате</span>
                        <p className="text-14-semibold tabular-nums text-fg-primary">{formatRub(due)}</p>
                        {breakdown.hasPromo && (
                            <p className="whitespace-nowrap text-11-regular tabular-nums text-success">
                                со скидкой {formatRub(breakdown.effectiveDueCash)}
                            </p>
                        )}
                    </div>

                    <div className="min-w-[116px] text-right">
                        <div className="flex items-center justify-end gap-1">
                            <span className="text-12-regular text-fg-tertiary">Покрыто</span>
                            {due > 0 && (
                                <span
                                    className={cn(
                                        'text-12-medium tabular-nums',
                                        isPaid ? 'text-success' : paid > 0 ? 'text-warning' : 'text-fg-tertiary',
                                    )}
                                >
                                    {formatPaidPercent(paid, due)}
                                </span>
                            )}
                        </div>
                        <p className={cn('text-14-semibold tabular-nums', isPaid ? 'text-success' : 'text-fg-primary')}>
                            {paid > 0 ? `${formatRub(paid)}` : '—'}
                        </p>
                        {breakdown.hasPromo && paid > 0 && (
                            <p className="whitespace-nowrap text-11-regular tabular-nums text-fg-tertiary">
                                деньгами {formatRub(breakdown.confirmedCash)}
                            </p>
                        )}
                    </div>
                </div>

                <div className="ml-auto flex shrink-0 items-center gap-2">
                    {purchaseOrderId != null && (
                        <HandoffStatusSelect
                            value={handoffStatus}
                            disabled={orderActions.setHandoffStatus.isPending}
                            onSelect={(status) => {
                                orderActions.setHandoffStatus.mutate({ id: purchaseOrderId, status });
                            }}
                        />
                    )}
                    {paymentStatus === 'overpaid' ? (
                        <Badge type="subtle" variant="warning" size="sm">
                            <CircleAlert className="mr-1 size-3" /> Переплата +{formatRub(paid - due)}
                        </Badge>
                    ) : isPaid ? (
                        <Badge type="subtle" variant="success" size="sm">
                            <CircleCheck className="mr-1 size-3" /> Оплачено
                        </Badge>
                    ) : paymentStatus === 'partial' ? (
                        <Badge type="subtle" variant="warning" size="sm">
                            <Clock className="mr-1 size-3" /> Частично
                        </Badge>
                    ) : hasPending ? (
                        <Badge type="subtle" variant="warning" size="sm">
                            <Clock className="mr-1 size-3" /> Ждёт
                        </Badge>
                    ) : (
                        <Badge type="subtle" variant="critical" size="sm">
                            <CircleX className="mr-1 size-3" /> Не оплачено
                        </Badge>
                    )}
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Удалить участника"
                        onClick={(e) => {
                            e.stopPropagation();
                            setDeleteOpen(true);
                        }}
                        className="size-8 rounded-full text-fg-tertiary hover:text-error"
                    >
                        <Trash2 className="size-4" />
                    </Button>
                </div>
            </div>

            {showMatchStrips && (
                <div className="space-y-1 border-t border-border-soft bg-bg-base px-3 py-2 sm:px-4">
                    {commentMatched && (
                        <p className="line-clamp-2 text-12-regular text-fg-secondary">
                            <span className="text-fg-tertiary">Комментарий: </span>
                            <Highlight text={participantComment} query={searchQuery} />
                        </p>
                    )}
                    {matchedItems.slice(0, 3).map((o) => (
                        <p key={o.id} className="line-clamp-2 text-12-regular text-fg-secondary">
                            <span className="text-fg-tertiary">{o.purchaseItem?.product?.name ?? 'Товар'}: </span>
                            <Highlight text={o.purchaseItem?.adminComment ?? ''} query={searchQuery} />
                        </p>
                    ))}
                </div>
            )}

            <div
                className={cn(
                    'grid transition-all duration-300 ease-in-out',
                    open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
                )}
                inert={!open}
            >
                <div className="min-h-0 overflow-hidden">
                    <div className="space-y-3 border-t border-border-soft bg-bg-base p-3 sm:p-4">
                        {canComment && (
                            <ParticipantCommentStrip
                                purchaseOrderId={purchaseOrderId}
                                participantName={name}
                                initialComment={orderComment?.comment ?? null}
                                initialCommentAt={orderComment?.commentAt ?? null}
                                initialCommentAuthor={orderComment?.commentAuthor ?? null}
                                isPending={orderActions.setOrderComment.isPending}
                                onSave={(comment) => {
                                    orderActions.setOrderComment.mutate({ id: purchaseOrderId, comment });
                                }}
                            />
                        )}
                        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                            <ParticipantOrdersPanel
                                purchaseId={purchaseId}
                                userId={userId}
                                purchaseOrderId={purchaseOrderId}
                                orders={orders}
                                purchaseItems={purchaseItems}
                                due={due}
                                orderActions={{
                                    adminAdjust: ({ purchaseItemId, delta, userId: uid }) =>
                                        orderActions.adminAdjust.mutate({ purchaseItemId, userId: uid, delta }),
                                    adminSetQuantity: ({ purchaseItemId, qty, userId: uid }) =>
                                        orderActions.adminSetQuantity.mutate({
                                            purchaseItemId,
                                            userId: uid,
                                            qty,
                                        }),
                                    adminAdjustPackage: ({ purchaseItemId, delta, userId: uid }) =>
                                        orderActions.adminAdjustPackage.mutate({
                                            purchaseItemId,
                                            delta,
                                            userId: uid,
                                        }),
                                    deleteAllByUserItem: orderActions.deleteAllByUserItem,
                                    restoreUserItem: orderActions.restoreUserItem,
                                    adminAdjustIsPending: actionPending,
                                }}
                                onSetDeleteLineTarget={setDeleteLineTarget}
                            />
                            <ParticipantPaymentsPanel
                                userId={userId}
                                purchaseId={purchaseId}
                                payments={payments}
                                due={due}
                                onPaymentClick={onPaymentClick}
                            />
                        </div>
                    </div>
                </div>
            </div>

            <ConfirmDialog
                open={deleteOpen}
                onOpenChange={setDeleteOpen}
                title="Удалить участника из закупки?"
                description={
                    <>
                        {name} будет удалён из закупки
                        {purchaseOrderId != null ? ` (заказ №${purchaseOrderId})` : ''} со всеми позициями (
                        {orders.length}).
                        {due > 0 && <> К оплате было {formatRub(due)}.</>}
                    </>
                }
                loading={orderActions.removeParticipant.isPending}
                onConfirm={() =>
                    orderActions.removeParticipant.mutate(
                        { userId, purchaseId },
                        { onSuccess: () => setDeleteOpen(false) },
                    )
                }
            />

            <ConfirmDialog
                open={deleteLineTarget != null}
                onOpenChange={(o) => {
                    if (!o && !orderActions.deleteAllByUserItem.isPending) {
                        setDeleteLineTarget(null);
                    }
                }}
                title="Удалить товар из заказа?"
                description={
                    deleteLineTarget ? (
                        <>
                            «{deleteLineTarget.name}» уберётся из заказа {name}. Он останется внизу в списке «Удалённые»
                            — его можно будет вернуть.
                        </>
                    ) : null
                }
                confirmLabel="Удалить"
                loading={orderActions.deleteAllByUserItem.isPending}
                onConfirm={() => {
                    if (!deleteLineTarget) return;
                    orderActions.deleteAllByUserItem.mutate(
                        { purchaseItemId: deleteLineTarget.purchaseItemId, userId },
                        { onSuccess: () => setDeleteLineTarget(null) },
                    );
                }}
            />
        </div>
    );
});
