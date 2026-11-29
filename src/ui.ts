import { createIcons, Sun, Moon, Map, House, LayoutDashboard, Info, Search, Locate, Compass, Plus, Minus, Box, Square, PersonStanding, Satellite, PenLine, Check, X, Zap, Wallet, Timer, Leaf, Flame, Droplets, Building2, Wrench, Landmark, ArrowRight, Save, Send, Sparkles, Trash2, Download, LogOut, User, ChevronRight, MapPin, Factory, Wind, CloudRain, ExternalLink, Layers, Settings2, CircleAlert, Eye, Users, BadgeCheck, Play, Loader, FileText, Share2, BarChart3, ListOrdered, Printer, Link, Copy, Clapperboard, MapPinned, ArrowLeft, MessageCircle, ListChecks, ArrowUp, Ruler, Mountain, ChevronDown, Pentagon, MoveRight, Building, Gauge, LayoutGrid, Pause, LogIn, ShoppingBag, BatteryCharging, BookOpen, CircleHelp, CloudSun, Trees, QrCode, Sprout, Snowflake, Undo2, RotateCcw, Mic } from 'lucide';

const icons = { Sun, Moon, Map, House, LayoutDashboard, Info, Search, Locate, Compass, Plus, Minus, Box, Square, PersonStanding, Satellite, PenLine, Check, X, Zap, Wallet, Timer, Leaf, Flame, Droplets, Building2, Wrench, Landmark, ArrowRight, Save, Send, Sparkles, Trash2, Download, LogOut, User, ChevronRight, MapPin, Factory, Wind, CloudRain, ExternalLink, Layers, Settings2, CircleAlert, Eye, Users, BadgeCheck, Play, Loader, FileText, Share2, BarChart3, ListOrdered, Printer, Link, Copy, Clapperboard, MapPinned, ArrowLeft, MessageCircle, ListChecks, ArrowUp, Ruler, Mountain, ChevronDown, Pentagon, MoveRight, Building, Gauge, LayoutGrid, Pause, LogIn, ShoppingBag, BatteryCharging, BookOpen, CircleHelp, CloudSun, Trees, QrCode, Sprout, Snowflake, Undo2, RotateCcw, Mic };
export const ic = (name: string, cls = '') => `<i data-lucide="${name}" class="ic ${cls}"></i>`;
export const hydrateIcons = () => createIcons({ icons, attrs: { 'stroke-width': 1.8 } });
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
export const fmt = (x: number, d = 0) => (isFinite(x) ? x.toLocaleString('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d }) : '—');

let toastT: any;
export function toast(msg: string) {
  let el = document.querySelector('#toast') as HTMLElement | null;
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.innerHTML = `${ic('check')} <span>${esc(msg)}</span>`; hydrateIcons();
  el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el!.classList.remove('show'), 2600);
}
