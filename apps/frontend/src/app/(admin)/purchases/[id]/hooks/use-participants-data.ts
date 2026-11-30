'use client';

import { type HandoffStatus, roundMoney } from '@zakupki/types';
import { useMemo } from 'react';

import { trpc } from '@/lib/client/trpc';
import { paymentTotal } from '@/lib/payment-utils';
import { safeNumber } from '@/lib/utils';
import { displayName } from '@/lib/utils/user';

import type { ParticipantOrderItem } from '../components/participants/types';
import type { OrderLineRef, PaymentRef, UserBrief } from '../lib/types';

/** PurchaseOrder в том виде, как его отдаёт orders.getAllByPurchase (см. order.repository.getByPurchase). */
export interface OrderComment {
    id: number;
    comment: string | null;
    commentAuthor: number | null;
    commentAt: string | null;
    handoffStatus?: HandoffStatus | null;
}

type OrderRow = OrderLineRef & {
    purchaseOrder?: OrderComment | null;
    user?: UserBrief;
    purchaseItem?: ParticipantOrderItem;
};

/**
 * Запись из orders.getPurchaseOrdersByPurchase (см. order.repository.findPurchaseOrdersByPurchase).
 */
interface PurchaseOrderRow {
    id: number;
    userId: number;
    comment: string | null;
    commentAuthor: number | null;
    commentAt: string | null;
    handoffStatus: HandoffStatus | null;
    user: {
        firstName: string;
        lastName: string | null;
        username: string | null;
        avatarUrl: string | null;
        personalDataConsentAt?: string | Date | null;
        telegramCredential: { username: string | null; avatarUrl: string | null } | null;
        vkCredential: { avatarUrl: string | null } | null;
    } | null;
}

const emptyMaps = () => ({
    userIds: [] as number[],
    userMap: new Map<number, { name: string; username?: string; avatarUrl: string | null; consentAt: Date | null }>(),
    userOrders: new Map<number, OrderRow[]>(),
    userPayments: new Map<number, PaymentRef[]>(),
    paidByUser: new Map<number, number>(),
    pendingByUser: new Map<number, number>(),
    // Денормализованная карта «участник → комментарий» — comment привязан
    // к PurchaseOrder, а не к OrderLine, поэтому одна запись на userId.
    orderComments: new Map<number, OrderComment>(),
    handoffByUser: new Map<number, HandoffStatus | null>(),
    totalDue: 0,
    totalPaid: 0,
    totalCashPaid: 0,
    totalPromoDiscount: 0,
    totalPending: 0,
    totalRemaining: 0,
});

export function useParticipantsData(purchaseId: number) {
    const { data: orders, isLoading: ordersLoading } = trpc.orders.getAllByPurchase.useQuery({ purchaseId });
    const { data: purchaseOrders, isLoading: poLoading } = trpc.orders.getPurchaseOrdersByPurchase.useQuery({
        purchaseId,
    });
    const { data: payments, isLoading: paymentsLoading } = trpc.payments.getByPurchase.useQuery({ purchaseId });

    const isLoading = ordersLoading || paymentsLoading || poLoading;

    const aggregated = useMemo(() => {
        const typedOrders = (orders ?? []) as unknown as OrderRow[];
        const typedPurchaseOrders = (purchaseOrders ?? []) as unknown as PurchaseOrderRow[];
        const typedPayments = (payments ?? []) as unknown as PaymentRef[];

        const userMap = new Map<
            number,
            { name: string; username?: string; avatarUrl: string | null; consentAt: Date | null }
        >();
        const userOrders = new Map<number, OrderRow[]>();
        const orderComments = new Map<number, OrderComment>();
        const handoffByUser = new Map<number, HandoffStatus | null>();

        // 1) PurchaseOrder — заполняем userMap и orderComments из заголовков.
        for (const po of typedPurchaseOrders) {
            if (po.user) {
                // username приоритетно из telegramCredential, затем из user.username.
                const uname = po.user.telegramCredential?.username ?? po.user.username ?? undefined;
                if (!userMap.has(po.userId)) {
                    userMap.set(po.userId, {
                        name: displayName({
                            firstName: po.user.firstName,
                            lastName: po.user.lastName ?? null,
                        }),
                        username: uname,
                        avatarUrl:
                            po.user.avatarUrl ??
                            po.user.telegramCredential?.avatarUrl ??
                            po.user.vkCredential?.avatarUrl ??
                            null,
                        consentAt:
                            po.user.personalDataConsentAt != null ? new Date(po.user.personalDataConsentAt) : null,
                    });
                }
            }
            if (!orderComments.has(po.userId)) {
                orderComments.set(po.userId, {
                    id: po.id,
                    comment: po.comment,
                    commentAuthor: po.commentAuthor,
                    commentAt: po.commentAt,
                    handoffStatus: po.handoffStatus,
                });
            }
            if (!handoffByUser.has(po.userId)) {
                handoffByUser.set(po.userId, po.handoffStatus);
            }
        }

        // 2) OrderLine — заказы (россыпь/упаковки) и дополнение userMap.
        typedOrders.forEach((o) => {
            if (!userMap.has(o.userId) && o.user) {
                userMap.set(o.userId, {
                    name: displayName({ firstName: o.user.firstName, lastName: o.user.lastName ?? null }),
                    username: o.user.username,
                    avatarUrl: o.user.avatarUrl ?? null,
                    consentAt: null,
                });
            }
            if (!userOrders.has(o.userId)) userOrders.set(o.userId, []);
            userOrders.get(o.userId)!.push(o);
            // Запасной путь: если PurchaseOrder-запрос ещё не вернулся/пуст,
            // берём purchaseOrder из строки (инвариант: одна запись на userId).
            if (o.purchaseOrder && !orderComments.has(o.userId)) {
                orderComments.set(o.userId, o.purchaseOrder);
            }
            if (o.purchaseOrder && !handoffByUser.has(o.userId)) {
                handoffByUser.set(o.userId, o.purchaseOrder.handoffStatus ?? null);
            }
        });

        // userIds — все участники закупки: с заказами и без. Участник, у которого
        // админ удалил все товары, остаётся в списке — видно его оплаты и
        // удалённые позиции, которые можно вернуть. Убрать его совсем можно
        // только кнопкой «Удалить участника».
        const userIdSet = new Set<number>(userOrders.keys());
        for (const po of typedPurchaseOrders) userIdSet.add(po.userId);
        const userIds = Array.from(userIdSet);

        // Пусто только если нет ни одного участника.
        if (userIds.length === 0) {
            return { isEmpty: true as const, ...emptyMaps() };
        }

        // Итоги («Покрыто», «Ожидает») и бейджи считаем только по участникам из
        // списка — иначе платежи пользователей без заказов попадают в сумму, но
        // не видны ни в одном фильтре (плашка «Ожидает 375 ₽» при «Ожидает оплаты 0»).
        const participantPayments = typedPayments.filter((p) => userIdSet.has(p.userId));

        const userPayments = new Map<number, PaymentRef[]>();
        participantPayments.forEach((p) => {
            if (!userPayments.has(p.userId)) userPayments.set(p.userId, []);
            userPayments.get(p.userId)!.push(p);
        });

        const paidByUser = new Map<number, number>();
        const pendingByUser = new Map<number, number>();
        participantPayments.forEach((p) => {
            const total = paymentTotal(p);
            if (p.status === 'CONFIRMED') {
                paidByUser.set(p.userId, (paidByUser.get(p.userId) ?? 0) + total);
            }
            if (p.status === 'PENDING') {
                pendingByUser.set(p.userId, (pendingByUser.get(p.userId) ?? 0) + total);
            }
        });

        const totalDue = typedOrders.reduce((sum, o) => sum + safeNumber(o.amountDue), 0);
        // «Покрыто» — только подтверждённые платежи (CONFIRMED), в согласовании с
        // paidByUser, который питает бейдж «Оплачено». Раньше здесь не было фильтра
        // по статусу, поэтому PENDING/REJECTED платежи завышали «Покрыто» — особенно
        // заметно с промокодом: paymentTotal восстанавливает полную сумму (родитель +
        // дочерний промокод-платёж), и «Покрыто» приравнивалось к «К оплате» сразу
        // при отправке, хотя платёж ещё не подтверждён (бейдж при этом верно показывал
        // «Не оплачено»/«Ждёт»).
        const confirmedPayments = participantPayments.filter((p) => p.status === 'CONFIRMED');
        const totalPaid = confirmedPayments.reduce((sum, p) => sum + paymentTotal(p), 0);
        const totalCashPaid = confirmedPayments.reduce((sum, p) => sum + safeNumber(p.amount), 0);
        const totalPromoDiscount = confirmedPayments.reduce(
            (sum, p) => sum + (p.children ?? []).reduce((cSum, c) => cSum + safeNumber(c.amount), 0),
            0,
        );
        const totalPending = participantPayments
            .filter((p) => p.status === 'PENDING')
            .reduce((sum, p) => sum + paymentTotal(p), 0);

        // «Осталось» считаем по каждому участнику: переплата одного не гасит долг другого.
        const dueByUser = new Map<number, number>();
        typedOrders.forEach((o) => dueByUser.set(o.userId, (dueByUser.get(o.userId) ?? 0) + safeNumber(o.amountDue)));
        let totalRemaining = 0;
        for (const [userId, due] of dueByUser) {
            totalRemaining += Math.max(0, roundMoney(due - (paidByUser.get(userId) ?? 0)));
        }

        return {
            isEmpty: false as const,
            userIds,
            userMap,
            userOrders,
            userPayments,
            paidByUser,
            pendingByUser,
            orderComments,
            handoffByUser,
            totalDue: roundMoney(totalDue),
            totalPaid: roundMoney(totalPaid),
            totalCashPaid: roundMoney(totalCashPaid),
            totalPromoDiscount: roundMoney(totalPromoDiscount),
            totalPending: roundMoney(totalPending),
            totalRemaining: roundMoney(totalRemaining),
        };
    }, [orders, purchaseOrders, payments]);

    const { isEmpty: aggregatedEmpty, ...participantData } = aggregated;

    const avatarByUser = useMemo(() => {
        const map = new Map<number, string | null>();
        for (const [userId, info] of participantData.userMap) map.set(userId, info.avatarUrl);
        return map;
    }, [participantData.userMap]);

    return {
        isLoading,
        isEmpty: !isLoading && aggregatedEmpty,
        payments: (payments ?? []) as unknown as PaymentRef[],
        avatarByUser,
        ...participantData,
    };
}
