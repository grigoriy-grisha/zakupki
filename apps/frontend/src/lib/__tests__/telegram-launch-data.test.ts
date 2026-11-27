import { describe, expect, it } from 'vitest';

import { parseInitDataFromHash } from '../telegram-launch-data';

describe('parseInitDataFromHash', () => {
    const initData = 'query_id=AA1&user=%7B%22id%22%3A42%7D&auth_date=1795790000&hash=abc123';

    it('extracts and decodes tgWebAppData from the launch hash', () => {
        const hash = `#tgWebAppData=${encodeURIComponent(initData)}&tgWebAppVersion=8.0&tgWebAppPlatform=tdesktop`;
        expect(parseInitDataFromHash(hash)).toBe(initData);
    });

    it('returns null without tgWebAppData or hash signature', () => {
        expect(parseInitDataFromHash('')).toBeNull();
        expect(parseInitDataFromHash('#section')).toBeNull();
        expect(parseInitDataFromHash(`#tgWebAppData=${encodeURIComponent('user=1')}`)).toBeNull();
    });
});
