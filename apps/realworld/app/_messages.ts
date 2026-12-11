import { messages } from '@sleekstack/i18n'

/** The shell's words (the header, the footer, the home page) in English, the source, and German under `/de`. */
export const shell = messages(
  'en',
  {
    home: 'Home',
    newArticle: 'New Article',
    notifications: 'Notifications',
    notificationsUnread: 'Notifications ({count})',
    settings: 'Settings',
    signIn: 'Sign in',
    signUp: 'Sign up',
    attribution: 'An interactive learning project from',
    license: 'Code & design licensed under MIT.',
    tagline: 'A place to share your knowledge.',
    yourFeed: 'Your Feed',
    globalFeed: 'Global Feed',
    popularTags: 'Popular Tags',
    searchTags: 'Search tags',
    tagsFailed: 'Tags could not be loaded.',
    loadingArticles: 'Loading articles...',
    articlesFailed: 'Articles could not be loaded: try again.',
    tryAgain: 'Try again',
    published: 'Published {from} to {to}',
    publishedFrom: 'Published from',
    publishedUntil: 'Published until',
    yearAgo: 'any time',
    today: 'today',
  },
  {
    de: {
      home: 'Startseite',
      newArticle: 'Neuer Artikel',
      notifications: 'Benachrichtigungen',
      notificationsUnread: 'Benachrichtigungen ({count})',
      settings: 'Einstellungen',
      signIn: 'Anmelden',
      signUp: 'Registrieren',
      attribution: 'Ein interaktives Lernprojekt von',
      license: 'Code & Design unter MIT-Lizenz.',
      tagline: 'Ein Ort, um dein Wissen zu teilen.',
      yourFeed: 'Dein Feed',
      globalFeed: 'Alle Artikel',
      popularTags: 'Beliebte Tags',
      searchTags: 'Tags suchen',
      tagsFailed: 'Die Tags konnten nicht geladen werden.',
      loadingArticles: 'Artikel werden geladen...',
      articlesFailed: 'Die Artikel konnten nicht geladen werden: versuche es noch einmal.',
      tryAgain: 'Noch einmal versuchen',
      published: 'Veröffentlicht {from} bis {to}',
      publishedFrom: 'Veröffentlicht ab',
      publishedUntil: 'Veröffentlicht bis',
      yearAgo: 'jederzeit',
      today: 'heute',
    },
  },
)

/** The other language's home page, for the footer's switcher: named in its own language. */
export const otherLanguage = (locale: string) =>
  locale === 'de' ? { href: '/', lang: 'en', label: 'English' } : { href: '/de', lang: 'de', label: 'Deutsch' }
