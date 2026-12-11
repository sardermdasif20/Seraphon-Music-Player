export const blockedCreatorsByDefault: readonly string[];
export function normalizeArtwork(url: unknown, base?: string): string | undefined;
export function creatorHandle(value: unknown): string | undefined;
export function creatorKey(value: string): string;
export function creatorNames(...values: unknown[]): string[];
export function hasBlockedCreator(names: readonly string[], additional?: readonly string[]): boolean;
export function isBlockedTrack(track: { artist?: string; uploader?: string; creatorNames?: string[]; original?: boolean }, additional?: readonly string[]): boolean;
