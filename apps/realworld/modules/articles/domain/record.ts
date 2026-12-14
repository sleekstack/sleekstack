import { defineRecord, type RecordAdapter } from '@sleekstack/model'
import type { DecodeError, NetworkError } from '@sleekstack/start/client'
import { Context, Schema } from 'effect'
import type { NotFound, Unauthorized } from '../../../errors'
import { Article } from './model'

const fields = { id: Schema.String, ...Article.fields }
type ArticleWire = Schema.Struct.Encoded<typeof fields>
const encodeArticle = Schema.encodeSync(Article)

/** The Article record's wire form of `article`: its id is the slug. */
export const articleWire = (article: Article): ArticleWire => ({ ...encodeArticle(article), id: article.slug })

/** The Article record's Record Adapter; `find` fails as `ArticlesApi.get` does (its errors and the client's). */
export class ArticleAdapter extends Context.Service<
  ArticleAdapter,
  RecordAdapter<ArticleWire, NotFound | Unauthorized | NetworkError | DecodeError>
>()('realworld/articles/ArticleAdapter') {}

/** An article in the Identity Map, keyed by its slug; an article saves through `ArticlesApi`. */
export const ArticleRecord = defineRecord('article', { fields, adapter: ArticleAdapter })
