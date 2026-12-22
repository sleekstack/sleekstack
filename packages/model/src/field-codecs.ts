import { Schema } from 'effect'
import { canonicalJson, type Field, normalizeDatetime } from './index.js'
import type { Dialect } from './server.js'

export interface FieldCodec {
  readonly type: 'datetime' | 'boolean' | 'json'
  readonly nullable: boolean
  readonly schema?: Field['schema']
  encode(value: unknown): unknown
  decode(value: unknown, fromOuterJoin: boolean): unknown
}

export const fieldCodec = (dialect: Dialect, source: string, field: Field): FieldCodec | undefined => {
  const { type, null: nullable = false } = field.column
  const invalid = (direction: 'bound' | 'stored') => new Error(`Invalid ${direction} ${type} value for ${source}`)
  const pg = dialect === 'pg'
  switch (type) {
    case 'datetime':
      return {
        type,
        nullable,
        encode(value) {
          if (value === null && nullable) return null
          const utc = typeof value === 'string' ? normalizeDatetime(value) : undefined
          if (utc === undefined) throw invalid('bound')
          return utc
        },
        decode(value, fromOuterJoin) {
          if (value === null && (nullable || fromOuterJoin)) return null
          const text = pg && value instanceof Date && Number.isFinite(value.getTime()) ? value.toISOString() : value
          const utc = typeof text === 'string' ? normalizeDatetime(text) : undefined
          if (utc === undefined || (!pg && utc !== text)) throw invalid('stored')
          return utc
        },
      }
    case 'boolean':
      return {
        type,
        nullable,
        encode(value) {
          if (value === null && nullable) return null
          if (typeof value !== 'boolean') throw invalid('bound')
          return pg ? value : Number(value)
        },
        decode(value, fromOuterJoin) {
          if (value === null && (nullable || fromOuterJoin)) return null
          if (pg ? typeof value === 'boolean' : value === 0 || value === 1) return pg ? value : value === 1
          throw invalid('stored')
        },
      }
    case 'json': {
      const valid = Schema.is(field.schema)
      return {
        type,
        nullable,
        schema: field.schema,
        encode(value) {
          if (value === null && nullable) return null
          try {
            if (value !== null && valid(value)) return canonicalJson(value)
          } catch {
            // Schema and parser errors can contain the value.
          }
          throw invalid('bound')
        },
        decode(value, fromOuterJoin) {
          if (value === null && (nullable || fromOuterJoin)) return null
          try {
            const parsed: unknown = pg ? value : typeof value === 'string' ? JSON.parse(value) : null
            if (parsed !== null && valid(parsed)) return parsed
          } catch {
            // Do not attach parser or Schema errors to the defect.
          }
          throw invalid('stored')
        },
      }
    }
  }
}
