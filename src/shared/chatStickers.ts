export interface ChatStickerItem {
  id: string;
  label: string;
  caption: string;
  bgFrom: string;
  bgTo: string;
  accent: string;
  badge: string;
}

export const JST_CHAT_STICKERS: ChatStickerItem[] = [
  {
    id: 'salam_jst',
    label: 'Salam JST',
    caption: 'SALAM!',
    bgFrom: '#EFF6FF',
    bgTo: '#DBEAFE',
    accent: '#1D4ED8',
    badge: '👋'
  },
  {
    id: 'mantap_jiwa',
    label: 'Mantap Jiwa',
    caption: 'MANTAP!',
    bgFrom: '#ECFDF5',
    bgTo: '#D1FAE5',
    accent: '#047857',
    badge: '👍'
  },
  {
    id: 'ngopi_dulu',
    label: 'Ngopi Dulu',
    caption: 'NGOPI BRO',
    bgFrom: '#FFFBEB',
    bgTo: '#FEF3C7',
    accent: '#B45309',
    badge: '☕'
  },
  {
    id: 'terobos_alam',
    label: 'Terobos Alam',
    caption: 'NAIK ALAM!',
    bgFrom: '#F5F3FF',
    bgTo: '#EDE9FE',
    accent: '#6D28D9',
    badge: '⚡'
  },
  {
    id: 'hormat_dao',
    label: 'Hormat Dao Surgawi',
    caption: 'HORMAT DAO',
    bgFrom: '#FEF2F2',
    bgTo: '#FEE2E2',
    accent: '#B91C1C',
    badge: '👑'
  },
  {
    id: 'gaspol',
    label: 'Gaspol Terus',
    caption: 'GASPOL!',
    bgFrom: '#FFF7ED',
    bgTo: '#FFEDD5',
    accent: '#C2410C',
    badge: '🚀'
  },
  {
    id: 'ngakak',
    label: 'Ketawa Ngakak',
    caption: 'WKWKWK',
    bgFrom: '#FEFCE8',
    bgTo: '#FEF08A',
    accent: '#A16207',
    badge: '😂'
  },
  {
    id: 'siap_komandan',
    label: 'Siap Laksanakan',
    caption: 'SIAP 86!',
    bgFrom: '#F0FDF4',
    bgTo: '#DCFCE7',
    accent: '#15803D',
    badge: '🫡'
  },
  {
    id: 'naga_emas',
    label: 'Aura Naga Emas',
    caption: 'NAGA EMAS',
    bgFrom: '#FFFBEB',
    bgTo: '#FDE68A',
    accent: '#92400E',
    badge: '🐉'
  },
  {
    id: 'api_phoenix',
    label: 'Api Phoenix',
    caption: 'MEMBARA!',
    bgFrom: '#FFF1F2',
    bgTo: '#FFE4E6',
    accent: '#BE123C',
    badge: '🔥'
  },
  {
    id: 'meditasi_qi',
    label: 'Kultivasi Tenang',
    caption: 'MEDITASI QI',
    bgFrom: '#ECFEFF',
    bgTo: '#CFFAFE',
    accent: '#0E7490',
    badge: '🪷'
  },
  {
    id: 'semangat_tim',
    label: 'Solidaritas JST',
    caption: 'SOLID BRO!',
    bgFrom: '#F8FAFC',
    bgTo: '#E2E8F0',
    accent: '#1E293B',
    badge: '🤝'
  }
];

export function getStickerById(id: string): ChatStickerItem | undefined {
  return JST_CHAT_STICKERS.find((s) => s.id === id);
}
