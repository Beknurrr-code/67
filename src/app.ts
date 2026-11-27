import { dict, type Lang, type Key } from './i18n';
import { CITY_IDS, type CityId } from './config';

const params = new URLSearchParams(location.search);
export const app = {
  lang: ((params.get('lang') as Lang) || localStorage.getItem('ks-lang') || 'ru') as Lang,
  theme: ((params.get('theme') as 'light' | 'dark') || localStorage.getItem('ks-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) as 'light' | 'dark',
  city: ((params.get('city') as CityId) || localStorage.getItem('ks-city') || 'astana') as CityId,
};
if (!CITY_IDS.includes(app.city)) app.city = 'astana';
export const t = (k: Key) => dict[app.lang][k];
export function setLang(l: Lang) { app.lang = l; localStorage.setItem('ks-lang', l); }
export function setTheme(th: 'light' | 'dark') { app.theme = th; localStorage.setItem('ks-theme', th); document.documentElement.dataset.theme = th; }
export function setCity(c: CityId) { app.city = c; localStorage.setItem('ks-city', c); }
export const go = (hash: string) => { location.hash = hash; };
type Listener = () => void;
const ls: Listener[] = [];
export const onChange = (f: Listener) => ls.push(f);
export const emit = () => ls.forEach((f) => f());
