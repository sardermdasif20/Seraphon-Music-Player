import { searchCatalog } from './catalog';
import { matchText } from './model';

export async function liveSuggestions(text: string, blockedCreators: readonly string[], signal: AbortSignal) {
  const { tracks } = await searchCatalog(text, 'audius', { jamendoId: '', blockedCreators }, 0, signal);
  const suggestions = new Map<string, string>();
  for (const track of tracks) {
    const label = track.title.trim().slice(0, 120);
    const key = matchText(label);
    if (key && !suggestions.has(key)) suggestions.set(key, label);
    if (suggestions.size === 8) break;
  }
  return [...suggestions.values()];
}
