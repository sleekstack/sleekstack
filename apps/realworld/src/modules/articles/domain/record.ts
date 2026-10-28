import { defineRecord, type RecordAdapter } from '@sleekstack/model'
import type { DecodeError, NetworkError } from '@sleekstack/start/client'
import { Context, Schema } from 'effect'
import type { NotFound, Unauthorized } from '../../../errors'
import { Article } from './model'

const fields = { id: Schema.String, ...Article.fields }
type ArticleWire = Schema.Struct.Encoded<typeof fields>

/** The Article record's wire form of `article`: its id is the slug. */
export const articleWire = (article: Article): ArticleWire => ({ ...article, id: article.slug })

/** The Article record's Record Adapter; `find` fails as `ArticlesApi.get` does (its errors and the client's). */
export class ArticleAdapter extends Context.Tag('realworld/articles/ArticleAdapter')<
  ArticleAdapter,
  RecordAdapter<ArticleWire, unknown, NotFound | Unauthorized | NetworkError | DecodeError>
>() {}

/** An article in the Identity Map, keyed by its slug; an article saves through `ArticlesApi`, never `commit`. */
export const ArticleRecord = defineRecord('article', { fields, adapter: ArticleAdapter })
