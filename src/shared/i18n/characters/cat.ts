// cat: character copy (EN and TR). Every key must exist in both; the parity test enforces it.
export const catEn = {
  name: 'Cat',
  tagline: 'The original companion',
  description: 'A curious, independent cat who naps in sunny spots, chases the occasional red dot and keeps you company on the desktop.',
  personality: 'Moody in a gentle way: cuddly when it wants to be, aloof when it does not.',
  interactions: 'Pet it, call it, play with it, shine the laser.',
};

export const catTr: typeof catEn = {
  name: 'Kedi',
  tagline: 'İlk arkadaşı',
  description: 'Güneşli köşelerde uyuklayan, ara sıra kırmızı noktayı kovalayan ve masaüstünde size eşlik eden meraklı, bağımsız bir kedi.',
  personality: 'Yumuşak huylu ama kendi keyfinde: canı isteyince sokulgan, istemeyince mesafeli.',
  interactions: 'Sevin, çağırın, onunla oynayın, lazeri tutun.',
};
