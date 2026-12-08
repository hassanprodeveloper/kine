// Icons (DL-48, DL-79): lucide-react with strokeWidth 1.75, mapped only through the SCREEN-MAP.md table.
// DL-79 adds fit, tidy, minus, mappin, package; A-V17-5 adds undo, redo. Any other reference glyph without a key stays Unspecified (Q16): no lookalike.
import {
  AlertTriangle, ArrowUp, AudioLines, BookOpen, Check, ChevronDown, ChevronRight, Clock, Copy, Download, Ellipsis, FileText, Film,
  Folder, FolderPlus, Home, Image, Info, KeyRound, Link, Loader2, Lock, MapPin, Maximize, Mic, Minus, Package, PanelLeft, PanelRight, Pause, Play, Plus, RefreshCw, Search, Settings,
  Redo2, SlidersHorizontal, Sparkles, Star, Trash2, Undo2, Upload, User, WifiOff, Workflow, X,
  type LucideIcon, type LucideProps,
} from 'lucide-react';

export const ICONS = {
  home: Home, skills: BookOpen, key: KeyRound, film: Film, image: Image, sparkle: Sparkles, search: Search, plus: Plus,
  x: X, check: Check, chevd: ChevronDown, chevr: ChevronRight, play: Play, pause: Pause, clock: Clock, loader: Loader2,
  alert: AlertTriangle, info: Info, star: Star, download: Download, upload: Upload, refresh: RefreshCw, trash: Trash2,
  settings: Settings, folder: Folder, folderplus: FolderPlus, sliders: SlidersHorizontal, mic: Mic, wave: AudioLines,
  arrowup: ArrowUp, lock: Lock, link: Link, copy: Copy, wifioff: WifiOff, script: FileText, user: User,
  fit: Maximize, tidy: Workflow, minus: Minus, mappin: MapPin, package: Package, panelleft: PanelLeft, panelright: PanelRight, more: Ellipsis, undo: Undo2, redo: Redo2,
} as const satisfies Record<string, LucideIcon>;

export type IconKey = keyof typeof ICONS;

export const ICON_STROKE = 1.75;

export interface IconProps extends Omit<LucideProps, 'ref'> {
  name: IconKey;
  size: number;
}

/** One SCREEN-MAP icon, `k-icon`, 1.75 stroke; decorative unless an aria-label is passed. The play triangle is filled. */
export function Icon({ name, size, className, strokeWidth = ICON_STROKE, ...rest }: IconProps) {
  const Glyph = ICONS[name];
  const decorative = rest['aria-label'] === undefined;
  return (
    <Glyph
      size={size}
      strokeWidth={strokeWidth}
      className={className === undefined ? 'k-icon' : `k-icon ${className}`}
      aria-hidden={decorative ? true : undefined}
      fill={name === 'play' ? 'currentColor' : 'none'}
      {...rest}
    />
  );
}
