#!/usr/bin/env python3
"""Забирает ассеты из /workspace/kun-shatyr-assets (ASSETS.md + originals) → public/media/*.webp|avif (800/1600) + src/media.json + CREDITS.md.
Повторный запуск безопасен: новые ассеты добавляются, ручные записи в media.json (app-*) сохраняются."""
import json, re, os, sys
from PIL import Image
SRC = '/workspace/kun-shatyr-assets'; ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public/media'); MJ = os.path.join(ROOT, 'src/media.json')
md = open(os.path.join(SRC, 'ASSETS.md'), encoding='utf-8').read()
media = json.load(open(MJ, encoding='utf-8')); credits = []
old_caps = {k: v.get('caption', '') for k, v in media.items()}
for line in md.splitlines():
    cells = [c.strip() for c in line.strip().strip('|').split('|')]
    if len(cells) < 5 or not cells[0].startswith('`'): continue
    rel = cells[0].strip('`'); what, where, typ, attr = cells[1], cells[2], cells[3], cells[4]
    extra = cells[5] if len(cells) > 5 else ''
    path = os.path.join(SRC, rel)
    if rel.startswith('logo/'): continue
    if not os.path.exists(path) or not re.search(r'\.(jpe?g|png|webp)$', rel, re.I): continue
    key = os.path.splitext(os.path.basename(rel))[0]
    gen = bool(re.search(r'сгенер|ИИ|AI', typ)); kind = 'photo' if ('фото' in typ.lower() and not gen) else 'illustration'
    im = Image.open(path).convert('RGB'); w, h = im.size; srcset = []; avif = []
    for tw2 in sorted({min(800, w), min(1600, w)}):
        r = im.resize((tw2, round(h * tw2 / w)), Image.LANCZOS)
        r.save(os.path.join(OUT, f'{key}-{tw2}.webp'), 'WEBP', quality=80, method=6)
        r.save(os.path.join(OUT, f'{key}-{tw2}.avif'), 'AVIF', quality=60)
        srcset.append(f'/media/{key}-{tw2}.webp {tw2}w'); avif.append(f'/media/{key}-{tw2}.avif {tw2}w')
    media[key] = {'src': srcset[-1].split(' ')[0], 'srcset': ', '.join(srcset), 'avif': ', '.join(avif), 'w': w, 'h': h, 'kind': kind,
                  'alt': what, 'credit': attr + (' (сгенерирована ИИ)' if gen and 'ИИ' not in attr else ''), 'caption': old_caps.get(key, '')}
    credits.append(f'| `{key}` | {what} | {"иллюстрация, сгенерирована ИИ" if gen else typ} | {attr} {extra} |')
import glob
seen = {c.split('`')[1] for c in credits}
for path in sorted(glob.glob(os.path.join(SRC, 'illustrations/originals/*.jpg'))):
    key = os.path.splitext(os.path.basename(path))[0]
    if key in seen: continue
    im = Image.open(path).convert('RGB'); w, h = im.size; srcset = []; avif = []
    for tw2 in sorted({min(800, w), min(1600, w)}):
        r = im.resize((tw2, round(h * tw2 / w)), Image.LANCZOS)
        r.save(os.path.join(OUT, f'{key}-{tw2}.webp'), 'WEBP', quality=80, method=6); r.save(os.path.join(OUT, f'{key}-{tw2}.avif'), 'AVIF', quality=60)
        srcset.append(f'/media/{key}-{tw2}.webp {tw2}w'); avif.append(f'/media/{key}-{tw2}.avif {tw2}w')
    media[key] = {'src': srcset[-1].split(' ')[0], 'srcset': ', '.join(srcset), 'avif': ', '.join(avif), 'w': w, 'h': h, 'kind': 'illustration', 'alt': key.replace('-', ' '), 'credit': 'Иллюстрация создана для проекта «Күн-шатыр» (сгенерирована ИИ)', 'caption': ''}
    credits.append(f'| `{key}` | {key} | иллюстрация, сгенерирована ИИ | Иллюстрация создана для проекта «Күн-шатыр» |')
json.dump(media, open(MJ, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
CR = os.path.join(ROOT, 'CREDITS.md'); cr = open(CR, encoding='utf-8').read()
block = ('<!-- media:start -->\n## Иллюстрации и фото (v5)\nСгенерированные ИИ изображения подписаны в интерфейсе «Иллюстрация» и не выдаются за реальные фото. Оригиналы и описание — `kun-shatyr-assets/ASSETS.md`.\n\n'
  '| Ключ | Что | Тип | Автор / лицензия |\n|---|---|---|---|\n' + '\n'.join(credits) + '\n<!-- media:end -->')
cr = re.sub(r'<!-- media:start -->.*?<!-- media:end -->', lambda m: block, cr, flags=re.S)
open(CR, 'w', encoding='utf-8').write(cr); open(os.path.join(ROOT, 'public/CREDITS.md'), 'w', encoding='utf-8').write(cr)
print(len(credits), 'ассетов →', OUT)
