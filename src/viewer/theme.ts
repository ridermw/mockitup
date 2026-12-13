import type { DesignLanguage } from '../core/types';

export type ThemeName = 'light' | 'dark';
export type WorldName = DesignLanguage;

export const WORLDS: readonly WorldName[] = ['paper-drafting', 'cyanotype-blueprint', 'studio-slate'];

export const WORLD_LABELS: Record<WorldName, string> = {
  'paper-drafting': 'Paper',
  'cyanotype-blueprint': 'Cyanotype',
  'studio-slate': 'Slate',
};

export interface Palette {
  canvas: string;
  panel: string;
  border: string;
  ink: string;
  ink2: string;
  verified: string;
  planned: string;
  risk: string;
  fill: string;
  fillActive: string;
  plate: string;
  slab: string;
  slabSide: string;
  figure: string;
  shadow: string;
  /** Drafted grid line color on the slab and plates. Empty string means no grid. */
  grid: string;
}

/** Numeric material settings for a world and theme. These are not CSS variables. */
export interface WorldTuning {
  plateOpacity: number;
  shadowAlpha: number;
  /** 0 gives a soft contact shadow. 1 gives a tight, sharp contact shadow. */
  shadowSharpness: number;
  inkOpacity: number;
}

export const PALETTES: Record<WorldName, Record<ThemeName, Palette>> = {
  'paper-drafting': {
    light: {
      canvas: '#F6F4EF',
      panel: '#FFFFFF',
      border: '#D8D3C8',
      ink: '#171A1F',
      ink2: '#4E5563',
      verified: '#0F6B54',
      planned: '#1D54B5',
      risk: '#B44B1A',
      fill: '#ECE8DF',
      fillActive: '#FFFFFF',
      plate: '#E6E1D6',
      slab: '#DCD6C9',
      slabSide: '#C9C2B2',
      figure: '#F2F0EA',
      shadow: '#3A3428',
      grid: '',
    },
    dark: {
      canvas: '#11151B',
      panel: '#1A2029',
      border: '#2D3644',
      ink: '#ECEFF4',
      ink2: '#A3AEBF',
      verified: '#45C4A0',
      planned: '#6EA4FF',
      risk: '#F28B50',
      fill: '#2A3340',
      fillActive: '#3A475A',
      plate: '#1C232D',
      slab: '#1F2630',
      slabSide: '#171C24',
      figure: '#D5DAE2',
      shadow: '#000000',
      grid: '',
    },
  },
  'cyanotype-blueprint': {
    light: {
      canvas: '#092E7E',
      panel: '#06256C',
      border: '#3A64B8',
      ink: '#F4F9FF',
      ink2: '#C5D8F7',
      verified: '#86F0C8',
      planned: '#A6E8FF',
      risk: '#FFC46B',
      fill: '#1A4596',
      fillActive: '#2C5CB6',
      plate: '#0D3A93',
      slab: '#0A3283',
      slabSide: '#06235F',
      figure: '#E6F0FF',
      shadow: '#020A22',
      grid: '#4F7DD0',
    },
    dark: {
      canvas: '#031233',
      panel: '#061A45',
      border: '#24458A',
      ink: '#F4F9FF',
      ink2: '#B6CBEF',
      verified: '#72E4BA',
      planned: '#8FDBFF',
      risk: '#FFB84F',
      fill: '#0F2C66',
      fillActive: '#1C3F85',
      plate: '#071D4D',
      slab: '#061841',
      slabSide: '#03102D',
      figure: '#DCE8FF',
      shadow: '#000000',
      grid: '#2B53A3',
    },
  },
  'studio-slate': {
    light: {
      canvas: '#EEF0F2',
      panel: '#FFFFFF',
      border: '#CDD2D8',
      ink: '#15181D',
      ink2: '#4A525E',
      verified: '#1E6B63',
      planned: '#3B3FA8',
      risk: '#B5361E',
      fill: '#E2E5E9',
      fillActive: '#FFFFFF',
      plate: '#DDE1E6',
      slab: '#D3D8DE',
      slabSide: '#B7BEC7',
      figure: '#F4F5F7',
      shadow: '#141922',
      grid: '',
    },
    dark: {
      canvas: '#14171D',
      panel: '#1C2028',
      border: '#323845',
      ink: '#EDEFF2',
      ink2: '#A8B0BC',
      verified: '#5CC7B5',
      planned: '#A2A6FF',
      risk: '#FF7F61',
      fill: '#2A2F39',
      fillActive: '#3A4150',
      plate: '#1C2027',
      slab: '#21252D',
      slabSide: '#171A20',
      figure: '#D8DCE2',
      shadow: '#000000',
      grid: '',
    },
  },
};

export const TUNING: Record<WorldName, Record<ThemeName, WorldTuning>> = {
  'paper-drafting': {
    light: { plateOpacity: 0.55, shadowAlpha: 0.38, shadowSharpness: 0, inkOpacity: 1 },
    dark: { plateOpacity: 0.6, shadowAlpha: 0.38, shadowSharpness: 0, inkOpacity: 1 },
  },
  'cyanotype-blueprint': {
    light: { plateOpacity: 0.42, shadowAlpha: 0.45, shadowSharpness: 0.2, inkOpacity: 0.95 },
    dark: { plateOpacity: 0.45, shadowAlpha: 0.5, shadowSharpness: 0.2, inkOpacity: 0.95 },
  },
  'studio-slate': {
    light: { plateOpacity: 0.6, shadowAlpha: 0.6, shadowSharpness: 1, inkOpacity: 1 },
    dark: { plateOpacity: 0.65, shadowAlpha: 0.7, shadowSharpness: 1, inkOpacity: 1 },
  },
};

export function isWorld(v: unknown): v is WorldName {
  return typeof v === 'string' && (WORLDS as readonly string[]).includes(v);
}
