// Знак «Күн-шатыр»: шанырак (купол юрты) как солнце — кольцо, решётка кульдиков и 8 лучей-уыков. Только геометрия, без орнамента.
export const shanyrak = (size = 32, color = 'currentColor', ring = 'var(--pri)') => `<svg class="shanyrak" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
<g stroke="${ring}" stroke-linecap="round" stroke-width="3.2"><path d="M32 5v6M32 53v6M5 32h6M53 32h6M12.9 12.9l4.3 4.3M46.8 46.8l4.3 4.3M12.9 51.1l4.3-4.3M46.8 17.2l4.3-4.3"/></g>
<circle cx="32" cy="32" r="14.5" fill="none" stroke="${ring}" stroke-width="3.2"/>
<g fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round"><path d="M20 26.5h24M18.2 32h27.6M20 37.5h24M26.5 20v24M32 18.2v27.6M37.5 20v24"/></g></svg>`;
