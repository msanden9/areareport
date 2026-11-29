import type { LayerId } from '@areareport/core';

export const LAYER_ORDER: LayerId[] = ['commute', 'food', 'daily', 'crime', 'noise', 'parking'];

export const LAYER_META: Record<LayerId, { label: string; usesRadius: boolean; better: string; worse: string }> = {
  commute: { label: 'Commute', usesRadius: false, better: 'Quicker', worse: 'Slower' },
  food: { label: 'Food', usesRadius: true, better: 'More', worse: 'Fewer' },
  daily: { label: 'Daily needs', usesRadius: true, better: 'Closer', worse: 'Farther' },
  crime: { label: 'Crime', usesRadius: false, better: 'Fewer', worse: 'More' },
  noise: { label: 'Noise', usesRadius: false, better: 'Quieter', worse: 'Louder' },
  parking: { label: 'Parking', usesRadius: true, better: 'Closer', worse: 'Farther' },
};
