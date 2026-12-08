export function adsConfig(): { provider: 'off' | 'adsense'; client: string; slots: Record<string, string>; perch: Record<string, string> };
export function adsFor(app: 'site' | 'workspace'): { adsense: boolean; perch: boolean };
export function widenCsp(csp: string): string;
export function widenCspPerch(csp: string): string;
export function widenHeaders(text: string, opts?: { adsense?: boolean; perch?: boolean }): string;
