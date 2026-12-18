export type ColorThemeId =
  | 'orange'
  | 'pink'
  | 'rose'
  | 'violet'
  | 'burgundy'
  | 'peach'
  | 'lavender'
  | 'apricot'
  | 'sky'
  | 'cyan'
  | 'mint'
  | 'glacier'
  | 'matcha'
  | 'gold'
  | 'titanium'
  | 'crimson'
  | 'hazard'
  | 'cyber'
  | 'copper';

export type ColorThemeGroupId =
  | 'classic'
  | 'sensual'
  | 'cute'
  | 'fresh'
  | 'metal'
  | 'industrial';

export interface ColorThemeOption {
  id: ColorThemeId;
  name: string;
  group: ColorThemeGroupId;
  lightAccent: string;
  darkAccent: string;
}

export const COLOR_THEME_STORAGE_KEY = 'hexriff_color_theme';

export const COLOR_THEME_GROUPS: Array<{id: ColorThemeGroupId; label: string}> = [
  {id: 'classic', label: '经典系'},
  {id: 'sensual', label: '性感系'},
  {id: 'cute', label: '可爱系'},
  {id: 'fresh', label: '清新系'},
  {id: 'metal', label: '金属系'},
  {id: 'industrial', label: '工业系'},
];

export const COLOR_THEMES: ColorThemeOption[] = [
  // 经典系
  {
    id: 'orange',
    name: '炽橙色',
    group: 'classic',
    lightAccent: '#D94A2B',
    darkAccent: '#E85D3F',
  },
  // 性感系
  {
    id: 'pink',
    name: '粉红色',
    group: 'sensual',
    lightAccent: '#DF4F90',
    darkAccent: '#EC5A9D',
  },
  {
    id: 'rose',
    name: '玫红色',
    group: 'sensual',
    lightAccent: '#C81E68',
    darkAccent: '#E11D74',
  },
  {
    id: 'violet',
    name: '魅惑紫',
    group: 'sensual',
    lightAccent: '#9333EA',
    darkAccent: '#A855F7',
  },
  {
    id: 'burgundy',
    name: '酒红色',
    group: 'sensual',
    lightAccent: '#9F1239',
    darkAccent: '#BE123C',
  },
  // 可爱系
  {
    id: 'peach',
    name: '蜜桃珊瑚',
    group: 'cute',
    lightAccent: '#E65B73',
    darkAccent: '#F66D84',
  },
  {
    id: 'lavender',
    name: '香芋紫',
    group: 'cute',
    lightAccent: '#7C5CFA',
    darkAccent: '#9478FF',
  },
  {
    id: 'apricot',
    name: '奶油暖金',
    group: 'cute',
    lightAccent: '#D97706',
    darkAccent: '#EA9810',
  },
  // 清新系
  {
    id: 'sky',
    name: '天蓝色',
    group: 'fresh',
    lightAccent: '#0284C7',
    darkAccent: '#22A7F0',
  },
  {
    id: 'cyan',
    name: '天青色',
    group: 'fresh',
    lightAccent: '#0D9488',
    darkAccent: '#16B8A8',
  },
  {
    id: 'mint',
    name: '浅绿色',
    group: 'fresh',
    lightAccent: '#16A34A',
    darkAccent: '#22C55E',
  },
  {
    id: 'glacier',
    name: '冰川蓝',
    group: 'fresh',
    lightAccent: '#0891B2',
    darkAccent: '#06B6D4',
  },
  {
    id: 'matcha',
    name: '抹茶绿',
    group: 'fresh',
    lightAccent: '#5B8F0D',
    darkAccent: '#7AB61C',
  },
  // 金属系
  {
    id: 'gold',
    name: '熔金色',
    group: 'metal',
    lightAccent: '#B87A14',
    darkAccent: '#D99B26',
  },
  {
    id: 'titanium',
    name: '冷钛银',
    group: 'metal',
    lightAccent: '#475569',
    darkAccent: '#7B8BA3',
  },
  {
    id: 'crimson',
    name: '绯红焰',
    group: 'metal',
    lightAccent: '#C81E1E',
    darkAccent: '#DC2626',
  },
  // 工业系
  {
    id: 'hazard',
    name: '工业黄',
    group: 'industrial',
    lightAccent: '#B57B00',
    darkAccent: '#D69A06',
  },
  {
    id: 'cyber',
    name: '荧光电青',
    group: 'industrial',
    lightAccent: '#008CB3',
    darkAccent: '#00B4D8',
  },
  {
    id: 'copper',
    name: '铁锈铜',
    group: 'industrial',
    lightAccent: '#A44A10',
    darkAccent: '#C9611E',
  },
];

const VALID_THEME_IDS = new Set<string>(COLOR_THEMES.map((t) => t.id));

export function isValidColorTheme(value: unknown): value is ColorThemeId {
  return typeof value === 'string' && VALID_THEME_IDS.has(value);
}

export function getColorThemeOption(id: ColorThemeId): ColorThemeOption {
  return COLOR_THEMES.find((t) => t.id === id) ?? COLOR_THEMES[0];
}

export function readStoredColorTheme(): ColorThemeId {
  try {
    const raw = window.localStorage.getItem(COLOR_THEME_STORAGE_KEY);
    return isValidColorTheme(raw) ? raw : 'orange';
  } catch {
    return 'orange';
  }
}

export function applyColorThemeToDocument(themeId: ColorThemeId): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-color-theme', themeId);
  try {
    window.localStorage.setItem(COLOR_THEME_STORAGE_KEY, themeId);
  } catch {
    // ignore storage errors
  }
}
