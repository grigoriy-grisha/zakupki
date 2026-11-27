import { isPurchasePaymentOpen } from '@zakupki/types';
import { InlineKeyboard } from 'grammy';

import type { ServiceContainer } from '../../container/service-container';
import type { CommandHandler } from '../../domain/handler';
import type { CustomContext } from '../../domain/types';
import { consentKeyboard, consentText } from '../../lib/consent';
import { awaitingLinksKeyboard, awaitingLinksText } from '../../lib/payment-texts';
import { isPrivateChat } from '../shared/is-private-chat';

/**
 * /pay — отображает клавиатуру закупок, которые можно оплатить.
 */
export class PayCommand implements CommandHandler {
    readonly command = 'pay';
    readonly requireAuth = true;

    constructor(private readonly container: ServiceContainer) {}

    async handle(ctx: CustomContext): Promise<void> {
        if (!isPrivateChat(ctx)) {
            await ctx.reply('Оплатить через бота можно только в личных сообщениях.');
            return;
        }

        const userId = ctx.session.userId!;
        const consented = await this.container.userService.hasPersonalDataConsent(userId);
        if (!consented) {
            const name = ctx.from?.first_name ?? 'Друг';
            await ctx.reply(consentText(name), { reply_markup: consentKeyboard() });
            return;
        }

        const payable = await this.container.paymentService.getPayablePurchases(userId);

        if (payable.length === 0) {
            const active = await this.container.orderService.getActivePurchases(userId);
            const waitingPayment = active.filter((p) => !isPurchasePaymentOpen(p.fulfillmentStatus as never));

            if (waitingPayment.length > 0) {
                await ctx.reply(
                    'Сейчас оплатить нельзя.\n' +
                        'По вашим закупкам ещё не открыт приём оплаты — следите за статусом в /orders.\n\n' +
                        'Когда наступит этап «Оплата заказов», используйте /pay или кнопку в заказе.',
                );
                return;
            }

            if (await this.container.paymentService.hasAwaitingLinks(userId)) {
                const links = await this.container.paymentService.getAwaitingLinks(userId);
                await ctx.reply(awaitingLinksText(links), {
                    parse_mode: 'HTML',
                    reply_markup: awaitingLinksKeyboard(links),
                });
                return;
            }

            await ctx.reply('Сейчас нечего оплачивать.\nВозможно, всё уже оплачено — см. /payments');
            return;
        }

        const keyboard = new InlineKeyboard();
        for (const p of payable) {
            const label = `${p.tag} — ${p.available.toLocaleString('ru-RU')} ₽`;
            keyboard.text(label.slice(0, 60), `pay:pick:${p.purchaseId}`).row();
        }

        await ctx.reply('Выберите закупку для оплаты:', { reply_markup: keyboard });
    }
}
