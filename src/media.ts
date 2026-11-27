// Медиа-слоты: реальные фото и иллюстрации из /workspace/kun-shatyr-assets (оптимизированы scripts/assets.mjs → public/media + src/media.json).
// Пока ассета нет — аккуратная заглушка-слот того же размера. Сгенерированное подписываем «иллюстрация», реальное фото — «фото» + автор/лицензия.
import manifest from './media.json';
type Item = { src: string; srcset?: string; avif?: string; w: number; h: number; kind: 'photo' | 'illustration' | 'screenshot'; alt: string; credit?: string; caption?: string };
const M = manifest as Record<string, Item>;
export const hasMedia = (key: string) => !!M[key];
export function figure(key: string, o: { ratio?: string; cls?: string; eager?: boolean; fallbackAlt?: string; slotLabel?: string; sizes?: string } = {}): string {
  const it = M[key];
  const ratio = o.ratio || (it ? `${it.w}/${it.h}` : '4/3');
  if (!it) return `<figure class="mslot ${o.cls || ''}" style="aspect-ratio:${ratio}" data-slot="${key}"><div class="mslot-in"><span>${o.slotLabel || 'Место для фото'}</span></div></figure>`;
  const label = it.kind === 'illustration' ? 'Иллюстрация' : it.kind === 'screenshot' ? 'Кадр из приложения' : 'Фото';
  const md = (x: string) => x.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const cap = md([it.credit && it.credit.startsWith(label) ? '' : label, it.caption, it.credit].filter(Boolean).join(' · '));
  const sizes = o.sizes || '(max-width: 900px) 100vw, 50vw';
  return `<figure class="mfig ${o.cls || ''}" data-media="${key}"><picture style="aspect-ratio:${ratio}">${it.avif ? `<source type="image/avif" srcset="${it.avif}" sizes="${sizes}">` : ''}<img src="${it.src}" ${it.srcset ? `srcset="${it.srcset}" sizes="${sizes}"` : ''} width="${it.w}" height="${it.h}" alt="${it.alt}" loading="${o.eager ? 'eager' : 'lazy'}" decoding="async"></picture><figcaption>${cap}</figcaption></figure>`;
}
