export declare const FIXTURE_ROOT: string;
export declare function fixturePath(rel: string): string;
export declare function readFixture(rel: string): Uint8Array;
export declare function manifest(): Record<string, Record<string, unknown> & { bytes: number }>;
