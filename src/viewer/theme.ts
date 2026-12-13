export type ThemeName = 'light' | 'dark';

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
}

export const PALETTES: Record<ThemeName, Palette> = {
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
  },
};
