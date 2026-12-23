import type { BoardThemeId } from '@/src/types/domain';

export interface BoardThemeDefinition {
  id: BoardThemeId;
  name: string;
  description: string;
  lightSquare: string;
  darkSquare: string;
  frame: string;
  coordOnLight: string;
  coordOnDark: string;
  lastMove: string;
  selected: string;
}

export const BOARD_THEMES: BoardThemeDefinition[] = [
  {
    id: 'slate_walnut',
    name: 'Deep Slate & Walnut',
    description: 'Warm walnut wood paired with cool slate stone.',
    lightSquare: '#C6C8CC',
    darkSquare: '#6E4F3A',
    frame: '#1E2026',
    coordOnLight: '#4A382C',
    coordOnDark: '#E4DCCE',
    lastMove: 'rgba(201, 162, 91, 0.36)',
    selected: 'rgba(201, 162, 91, 0.56)',
  },
  {
    id: 'club_forest',
    name: 'Club Forest & Cream',
    description: 'Classic tournament green with soft parchment squares.',
    lightSquare: '#DDD7C7',
    darkSquare: '#476A53',
    frame: '#1B221E',
    coordOnLight: '#334D3C',
    coordOnDark: '#EAE5D8',
    lastMove: 'rgba(218, 186, 98, 0.38)',
    selected: 'rgba(218, 186, 98, 0.58)',
  },
  {
    id: 'obsidian_stone',
    name: 'Obsidian & Brushed Stone',
    description: 'Low-glare charcoal slate tailored for long study sessions.',
    lightSquare: '#B4B9C2',
    darkSquare: '#474E5B',
    frame: '#17191E',
    coordOnLight: '#313640',
    coordOnDark: '#E2E5EB',
    lastMove: 'rgba(201, 162, 91, 0.35)',
    selected: 'rgba(201, 162, 91, 0.55)',
  },
];

export function getBoardTheme(id?: BoardThemeId): BoardThemeDefinition {
  return BOARD_THEMES.find((t) => t.id === id) ?? BOARD_THEMES[0];
}
