import { messages } from '@sleekstack/i18n'

/** An article preview's words, in English and German. */
export const previewMessages = messages(
  'en',
  {
    readMore: 'Read more...',
    empty: 'No articles are here... yet.',
    favorite: { one: 'Favorite ({count} favorite)', other: 'Favorite ({count} favorites)' },
    unfavorite: { one: 'Unfavorite ({count} favorite)', other: 'Unfavorite ({count} favorites)' },
  },
  {
    de: {
      readMore: 'Weiterlesen...',
      empty: 'Hier gibt es noch keine Artikel.',
      favorite: { one: 'Favorisieren ({count} Favorit)', other: 'Favorisieren ({count} Favoriten)' },
      unfavorite: {
        one: 'Aus Favoriten entfernen ({count} Favorit)',
        other: 'Aus Favoriten entfernen ({count} Favoriten)',
      },
    },
  },
)
