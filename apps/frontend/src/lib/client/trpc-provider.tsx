'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { httpBatchLink } from '@trpc/client';
import { useSession } from 'next-auth/react';
import { useEffect, useRef, useState } from 'react';

import { getTelegramInitData } from '@/lib/telegram-launch-data';

import { trpc } from './trpc';

// Забираем initData из hash до того, как редирект по startapp его сотрёт.
getTelegramInitData();

function getBaseUrl() {
    if (typeof window !== 'undefined') return '';
    return `http://localhost:${process.env.PORT ?? 3000}`;
}

/** После входа перезапрашиваем данные: запросы, ушедшие до авторизации, остались с ошибкой. */
function RefetchOnLogin({ queryClient }: { queryClient: QueryClient }) {
    const { status } = useSession();
    const prev = useRef(status);
    useEffect(() => {
        if (prev.current === 'unauthenticated' && status === 'authenticated') {
            void queryClient.invalidateQueries();
        }
        prev.current = status;
    }, [status, queryClient]);
    return null;
}

export function TrpcProvider({ children }: { children: React.ReactNode }) {
    const [queryClient] = useState(
        () =>
            new QueryClient({
                defaultOptions: {
                    queries: {
                        staleTime: 10 * 1000,
                        refetchOnWindowFocus: false,
                    },
                },
            }),
    );
    const [trpcClient] = useState(() =>
        trpc.createClient({
            links: [
                httpBatchLink({
                    url: `${getBaseUrl()}/api/trpc`,
                    fetch(url, options) {
                        const telegramInitData = getTelegramInitData();
                        const headers: Record<string, string> = {};

                        if (options?.headers) {
                            if (options.headers instanceof Headers) {
                                options.headers.forEach((value, key) => {
                                    headers[key] = value;
                                });
                            } else {
                                Object.assign(headers, options.headers);
                            }
                        }

                        if (telegramInitData) {
                            headers.Authorization = `Bearer ${telegramInitData}`;
                        }

                        return fetch(url, { ...options, headers });
                    },
                }),
            ],
        }),
    );

    return (
        <trpc.Provider client={trpcClient} queryClient={queryClient}>
            <QueryClientProvider client={queryClient}>
                <RefetchOnLogin queryClient={queryClient} />
                {children}
            </QueryClientProvider>
        </trpc.Provider>
    );
}
