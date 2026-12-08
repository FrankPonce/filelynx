export function adsConfig(): { provider: 'off' | 'adsense'; client: string; slots: Record<string, string> };
export function widenCsp(csp: string): string;
export function widenHeaders(text: string): string;
