import { admin, section } from '@sleekstack/admin'
import { Effect, Option } from 'effect'
import { ArticleRepository } from '../../articles/services/article-repository'
import { CommentRepository } from '../../comments/services/comment-repository'
import { Viewer } from '../../identity'
import { access } from '../../identity/services/access'
import { asViewer } from '../../identity/services/session'

/** Conduit's admin at `/admin`: articles and comments, for an account whose role grants `admin.use`. */
export const conduitAdmin = admin({
  path: '/admin',
  title: 'Conduit admin',
  allow: asViewer(
    Effect.map(Viewer, (viewer) =>
      Option.match(viewer, { onNone: () => false, onSome: ({ roles }) => access.has(roles, 'admin.use') }),
    ),
  ).pipe(Effect.orElseSucceed(() => false)),
  sections: {
    articles: section(ArticleRepository, {
      title: 'Articles',
      list: ['title', 'slug', 'createdAt'],
      search: 'title',
      edit: ['title', 'description', 'body'],
    }),
    comments: section(CommentRepository, {
      title: 'Comments',
      list: ['body', 'articleId', 'authorId', 'createdAt'],
      search: 'body',
      edit: ['body'],
    }),
  },
})

export type AdminRequires = Effect.Services<ReturnType<typeof conduitAdmin.serve>>
