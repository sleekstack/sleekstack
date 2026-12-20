import {
  AliasNode,
  type BinaryOperationNode,
  ColumnNode,
  type ColumnUpdateNode,
  type CommonTableExpressionNode,
  DefaultInsertValueNode,
  type DeleteQueryNode,
  IdentifierNode,
  type InsertQueryNode,
  type JoinNode,
  type OperationNode,
  OperationNodeTransformer,
  OperatorNode,
  ParensNode,
  PrimitiveValueListNode,
  type QueryId,
  type RawNode,
  ReferenceNode,
  type RootOperationNode,
  SelectAllNode,
  type SelectionNode,
  type SelectQueryNode,
  type SetOperationNode,
  TableNode,
  type UnknownRow,
  type UpdateQueryNode,
  ValueListNode,
  ValueNode,
  ValuesNode,
  type WithNode,
} from 'kysely'
import { type FieldCodec, fieldCodec } from './field-codecs.js'
import type { Field, ModelStatics } from './index.js'
import type { Dialect } from './server.js'

export type Models = Readonly<Record<string, ModelStatics>>
type Projection = { readonly codec: FieldCodec; readonly outer: boolean }
type Output = { readonly name?: string; readonly projection?: Projection; readonly wildcard?: string }
const unknownWidth = Symbol('opaque wildcard')
type Shape = ReadonlyArray<Output | typeof unknownWidth>
type StorageDefault = string | number
interface ModelTable {
  readonly shape: Shape
  readonly defaults: ReadonlyMap<string, StorageDefault>
}
interface Catalog {
  readonly aware: boolean
  readonly tables: ReadonlyMap<string, ModelTable>
}
interface Source {
  readonly name: string
  readonly schema?: string
  readonly table?: string
  readonly physical?: string
  readonly shape?: Shape
  readonly outer?: boolean
}
interface Scope {
  readonly sources: Source[]
  readonly ctes: Map<string, Shape | undefined>
  readonly prepared: Map<OperationNode, OperationNode>
  readonly parent?: Scope
}

const compare = new Set(['=', '!=', '<>', '<', '<=', '>', '>=', 'is distinct from', 'is not distinct from'])
const column = (node: OperationNode) => {
  const ref = ReferenceNode.is(node) ? node.column : node
  return ColumnNode.is(ref) ? ref.column.name : undefined
}
const hasCodec = (shape: Shape) => shape.some((entry) => entry !== unknownWidth && entry.projection !== undefined)
const sameCodec = (a: FieldCodec, b: FieldCodec) => a.type === b.type && a.schema === b.schema
const schemaName = (node: TableNode) => node.table.schema?.name
const tableName = (node: TableNode) => node.table.identifier.name
const scope = (parent?: Scope): Scope => ({ sources: [], ctes: new Map(parent?.ctes), prepared: new Map(), parent })

export const queryCatalog = (
  dialect: Dialect,
  own: ModelStatics,
  models: Models | undefined,
  identifier: (name: string) => string,
): Catalog => {
  let aware = models !== undefined
  const tables = new Map<string, ModelTable>()
  for (const model of [...Object.values(models ?? {}), own]) {
    const defaults = new Map<string, StorageDefault>()
    const shape = Object.entries<Field>(model.columns).map(([fieldName, field]) => {
      const name = identifier(fieldName)
      const codec = fieldCodec(dialect, `${model.table}.${fieldName}`, field)
      aware ||= codec !== undefined
      const value = field.column.default
      if (dialect === 'sqlite' && value !== undefined)
        defaults.set(name, typeof value === 'boolean' ? Number(value) : value)
      return { name, projection: codec ? { codec, outer: false } : undefined }
    })
    tables.set(identifier(model.table), { shape, defaults })
  }
  return { aware, tables }
}

/** Works on Kysely's identifiers after CamelCasePlugin, so projection keys match the driver row. */
export class RepositoryQuery extends OperationNodeTransformer {
  private scope = scope()
  private target: Source | undefined
  private inConflict = false
  private readonly shapes = new WeakMap<OperationNode, Shape>()
  private readonly projections = new Map<string, Projection>()
  changedBindings = false
  preserveKeys: ((key: string) => boolean) | undefined

  constructor(
    private readonly dialect: Dialect,
    private readonly catalog: Catalog,
  ) {
    super()
  }

  prepare(root: RootOperationNode): RootOperationNode {
    if (!this.catalog.aware) return root.kind === 'InsertQueryNode' ? this.insertValues(root) : root
    const query = this.transformNode(root)
    if ('explain' in root && root.explain) return query
    const shape = this.shape(query) ?? []
    const keys = new Map<string, Projection | undefined>()
    for (const entry of shape) {
      if (entry === unknownWidth || entry.name === undefined) continue
      const prior = keys.get(entry.name)
      if (keys.has(entry.name) && (prior || entry.projection)) this.ambiguous(entry.name)
      keys.set(entry.name, entry.projection)
    }
    for (const [name, projection] of keys) if (projection) this.projections.set(name, projection)
    if ([...this.projections.values()].some(({ codec }) => codec.type === 'json')) {
      this.preserveKeys = (name) => this.projections.get(name)?.codec.type === 'json'
    }
    return query
  }

  decode(row: UnknownRow): UnknownRow {
    if (!this.projections.size) return row
    const result = { ...row }
    for (const [key, { codec, outer }] of this.projections) {
      if (Object.hasOwn(result, key)) result[key] = codec.decode(result[key], outer)
    }
    return result
  }

  private missing(name: string): never {
    throw new Error(`Missing Model metadata for ${name}; supply the Model in Repository { models }`)
  }

  private ambiguous(name: string): never {
    throw new Error(`Ambiguous Model projection for ${name}; qualify or rename the result column`)
  }

  private qualified(table: TableNode): Source | undefined {
    for (let current: Scope | undefined = this.scope; current; current = current.parent) {
      const found = current.sources.find(
        (source) => source.name === tableName(table) && (!schemaName(table) || source.schema === schemaName(table)),
      )
      if (found) return found
    }
    return undefined
  }

  private lookup(name: string, source: Source): Output | undefined {
    const candidates = source.shape?.filter((entry): entry is Output => entry !== unknownWidth && entry.name === name)
    if (!candidates?.length) {
      if (source.table !== undefined) this.missing(`${source.table}.${name}`)
      return undefined
    }
    const entry = candidates.find(({ projection }) => projection)
    if (entry && (candidates.length > 1 || source.shape?.includes(unknownWidth))) this.ambiguous(name)
    return entry ?? candidates[0]
  }

  private resolve(node: OperationNode, name: string): Source | undefined {
    if (ReferenceNode.is(node) && node.table) {
      return this.qualified(node.table) ?? this.missing(`${tableName(node.table)}.${name}`)
    }
    for (let current: Scope | undefined = this.scope; current; current = current.parent) {
      const known = current.sources.filter((source) =>
        source.shape?.some((entry) => entry !== unknownWidth && entry.name === name),
      )
      if (known.length === 1) {
        const source = known[0]!
        const unknown = current.sources.find(
          (other) => other !== source && (!other.shape || other.shape.includes(unknownWidth)),
        )
        if (unknown && this.lookup(name, source)?.projection) {
          if (unknown.table) this.missing(`${unknown.table}.${name}`)
          this.ambiguous(name)
        }
        return source
      }
      if (known.length > 1) this.ambiguous(name)
      const missing = current.sources.find((source) => source.table !== undefined && !source.shape)
      if (missing) this.missing(`${missing.table}.${name}`)
      if (current.sources.some((source) => !source.shape || source.shape.includes(unknownWidth))) return undefined
    }
    const [source] = this.scope.sources
    if (source?.table) this.missing(`${source.table}.${name}`)
    return undefined
  }

  private shape(node: OperationNode): Shape | undefined {
    while (ParensNode.is(node)) node = node.node
    return this.shapes.get(node)
  }

  private source(node: OperationNode): Source {
    const table = AliasNode.is(node) ? node.node : node
    const alias = AliasNode.is(node) && IdentifierNode.is(node.alias) ? node.alias.name : undefined
    if (!TableNode.is(table)) return { name: alias ?? '', shape: this.shape(table) }
    const name = tableName(table)
    const schema = schemaName(table)
    if (!schema && this.scope.ctes.has(name)) return { name: alias ?? name, shape: this.scope.ctes.get(name) }
    return {
      name: alias ?? name,
      schema: alias ? undefined : schema,
      table: name,
      physical: schema ? `${schema}.${name}` : name,
      shape: this.catalog.tables.get(name)?.shape,
    }
  }

  override transformNode<T extends OperationNode | undefined>(node: T, queryId?: QueryId): T {
    const prepared = node && this.scope.prepared.get(node)
    return (prepared as T | undefined) ?? super.transformNode(node, queryId)
  }

  private prepareNode<T extends OperationNode>(node: T): T {
    const result = this.transformNode(node)
    this.scope.prepared.set(node, result)
    return result
  }

  private withScope<A>(
    tables: ReadonlyArray<OperationNode>,
    node: { readonly with?: WithNode; readonly joins?: ReadonlyArray<JoinNode> },
    write: boolean,
    f: () => A,
  ): A {
    const parent = this.scope
    const previousTarget = this.target
    this.scope = scope(parent)
    const { sources } = this.scope
    try {
      // WITH and FROM introduce columns that must be known before selections or predicates are visited.
      if (node.with) this.prepareNode(node.with)
      for (const table of tables) sources.push(this.source(this.prepareNode(table)))
      this.target = write ? sources[0] : undefined
      for (const join of node.joins ?? []) {
        const source = this.source(this.prepareNode(join.table))
        const { joinType } = join
        if (joinType === 'RightJoin' || joinType === 'FullJoin') {
          for (const [i, earlier] of sources.entries()) sources[i] = { ...earlier, outer: true }
        }
        sources.push({
          ...source,
          outer: joinType === 'LeftJoin' || joinType === 'FullJoin' || joinType === 'LateralLeftJoin',
        })
      }
      return f()
    } finally {
      this.scope = parent
      this.target = previousTarget
    }
  }

  protected override transformWith(node: WithNode): WithNode {
    if (node.recursive) for (const cte of node.expressions) this.scope.ctes.set(tableName(cte.name.table), undefined)
    return super.transformWith(node)
  }

  protected override transformCommonTableExpression(node: CommonTableExpressionNode): CommonTableExpressionNode {
    const next = super.transformCommonTableExpression(node)
    const name = tableName(node.name.table)
    const shape = this.shape(next.expression)
    const columns = node.name.columns
    if (shape && columns && !shape.includes(unknownWidth)) {
      if (hasCodec(shape) && shape.some((entry) => entry !== unknownWidth && entry.wildcard)) {
        this.ambiguous(`${name} column list over a wildcard; select the columns explicitly`)
      }
      // A CTE may rename only a prefix of its output columns on Postgres.
      this.scope.ctes.set(
        name,
        shape.map((entry, i) =>
          entry === unknownWidth ? entry : { ...entry, name: columns[i]?.column.name ?? entry.name },
        ),
      )
    } else this.scope.ctes.set(name, shape)
    return next
  }

  private select(selections: ReadonlyArray<SelectionNode> | undefined, all: ReadonlyArray<Source>): Shape {
    const shape: Array<Shape[number]> = []
    for (const { selection } of selections ?? []) {
      const node = AliasNode.is(selection) ? selection.node : selection
      const alias = AliasNode.is(selection) && IdentifierNode.is(selection.alias) ? selection.alias.name : undefined
      const name = column(node)
      if (name !== undefined) {
        const source = this.resolve(node, name)
        const projection = source && this.lookup(name, source)?.projection
        shape.push({
          name: alias ?? name,
          projection: projection && { ...projection, outer: projection.outer || !!source?.outer },
        })
      } else if (SelectAllNode.is(node) || (ReferenceNode.is(node) && SelectAllNode.is(node.column))) {
        const table = ReferenceNode.is(node) ? node.table : undefined
        const sources = table ? [this.qualified(table) ?? this.missing(tableName(table))] : all
        for (const source of sources) {
          if (source.table && !source.shape) this.missing(`${source.table}.*`)
          if (!source.shape) shape.push(unknownWidth)
          else
            for (const entry of source.shape)
              shape.push(
                entry === unknownWidth
                  ? entry
                  : {
                      ...entry,
                      wildcard: source.physical ?? entry.wildcard,
                      projection:
                        entry.projection && source.outer ? { ...entry.projection, outer: true } : entry.projection,
                    },
              )
        }
      } else shape.push({ name: alias })
    }
    if (shape.includes(unknownWidth) && hasCodec(shape)) this.ambiguous('a wildcard over an opaque source')
    return shape
  }

  private mergeSet(left: Shape, right: Shape | undefined): Shape {
    if (!hasCodec(left) && !(right && hasCodec(right))) return left
    const disagree = (column?: number) => {
      throw new Error(
        `Cannot determine Model codec for set operation${column === undefined ? ' with unknown output columns' : ` column ${column + 1}`}: branches must agree by position`,
      )
    }
    if (!right || right.length !== left.length || left.includes(unknownWidth) || right.includes(unknownWidth))
      return disagree()
    return left.map((entry, i) => {
      const other = right[i]
      if (entry === unknownWidth || other === unknownWidth) return disagree()
      // Physical column order can differ from Model declaration order. Match wildcards only over the same table.
      if (entry.wildcard !== other?.wildcard) return disagree(i)
      const a = entry.projection
      const b = other?.projection
      if (!a && !b) return entry
      if (!a || !b || !sameCodec(a.codec, b.codec)) return disagree(i)
      return { ...entry, projection: { codec: a.codec, outer: a.outer || b.outer || b.codec.nullable } }
    })
  }

  protected override transformSetOperation(node: SetOperationNode): SetOperationNode {
    const left = this.scope
    // An arm sees WITH and outer sources, not the preceding arm's FROM aliases.
    this.scope = { ...left, sources: [], prepared: new Map() }
    try {
      return super.transformSetOperation(node)
    } finally {
      this.scope = left
    }
  }

  protected override transformSelectQuery(node: SelectQueryNode): SelectQueryNode {
    return this.withScope(node.from?.froms ?? [], node, false, () => {
      const next = super.transformSelectQuery(node)
      let shape = this.select(node.selections, this.scope.sources)
      for (const arm of next.setOperations ?? []) shape = this.mergeSet(shape, this.shape(arm.expression))
      this.shapes.set(next, shape)
      return next
    })
  }

  private registerReturning(node: InsertQueryNode | UpdateQueryNode | DeleteQueryNode) {
    if (node.returning) this.shapes.set(node, this.select(node.returning.selections, this.target ? [this.target] : []))
  }

  private insertValues(node: InsertQueryNode): InsertQueryNode {
    const { columns, values, into } = node
    if (!into || !columns || !values || !ValuesNode.is(values)) return node
    const target = this.target
    const defaults = this.dialect === 'sqlite' ? this.catalog.tables.get(tableName(into))?.defaults : undefined
    const name = (i: number) => columns[i]!.column.name
    const codec = (i: number) => target && this.lookup(name(i), target)?.projection?.codec
    return {
      ...node,
      values: ValuesNode.create(
        values.values.map((row) => {
          if (PrimitiveValueListNode.is(row)) {
            return target
              ? PrimitiveValueListNode.create(row.values.map((value, i) => this.encode(codec(i), value)))
              : row
          }
          return ValueListNode.create(
            row.values.map((value, i) => {
              if (ValueNode.is(value)) return this.bind(codec(i), value)
              if (defaults && DefaultInsertValueNode.is(value)) {
                const stored = defaults.get(name(i))
                // SQLite has no per-value DEFAULT. This literal is already in its storage form.
                if (stored !== undefined) {
                  this.changedBindings = true
                  return ValueNode.create(stored)
                }
              }
              return value
            }),
          )
        }),
      ),
    }
  }

  protected override transformInsertQuery(node: InsertQueryNode): InsertQueryNode {
    return this.withScope(node.into ? [node.into] : [], node, true, () => {
      const next = this.insertValues(super.transformInsertQuery(node))
      this.registerReturning(next)
      return next
    })
  }

  protected override transformUpdateQuery(node: UpdateQueryNode): UpdateQueryNode {
    return this.withScope([...(node.table ? [node.table] : []), ...(node.from?.froms ?? [])], node, true, () => {
      const next = super.transformUpdateQuery(node)
      this.registerReturning(next)
      return next
    })
  }

  protected override transformDeleteQuery(node: DeleteQueryNode): DeleteQueryNode {
    return this.withScope([...node.from.froms, ...(node.using?.tables ?? [])], node, true, () => {
      const next = super.transformDeleteQuery(node)
      this.registerReturning(next)
      return next
    })
  }

  protected override transformColumnUpdate(node: ColumnUpdateNode): ColumnUpdateNode {
    const next = super.transformColumnUpdate(node)
    const name = column(node.column)
    if (!this.target || name === undefined || !ValueNode.is(next.value)) return next
    return { ...next, value: this.bind(this.lookup(name, this.target)?.projection?.codec, next.value) }
  }

  protected override transformRaw(node: RawNode): RawNode {
    return node
  }

  private encode(codec: FieldCodec | undefined, value: unknown): unknown {
    if (!codec) return value
    const encoded = codec.encode(value)
    this.changedBindings ||= !Object.is(value, encoded)
    return encoded
  }

  private bind(codec: FieldCodec | undefined, node: OperationNode): OperationNode {
    return codec && ValueNode.is(node) && !node.immediate ? ValueNode.create(this.encode(codec, node.value)) : node
  }

  protected override transformBinaryOperation(node: BinaryOperationNode): BinaryOperationNode {
    const next = super.transformBinaryOperation(node)
    if (!OperatorNode.is(node.operator)) return next
    const operator = node.operator.operator
    const comparison = compare.has(operator)
    const membership = operator === 'in' || operator === 'not in'
    if (!comparison && !membership) return next
    const rightOperand = this.operand(next.leftOperand, next.rightOperand, membership)
    const leftOperand = comparison ? this.operand(next.rightOperand, next.leftOperand, false) : next.leftOperand
    return { ...next, leftOperand, rightOperand }
  }

  private operand(ref: OperationNode, value: OperationNode, membership: boolean): OperationNode {
    const name = column(ref)
    if (name === undefined || !(ValueNode.is(value) || PrimitiveValueListNode.is(value) || ValueListNode.is(value)))
      return value
    // The upsert pseudo-table shares the insert target's columns.
    const source =
      ReferenceNode.is(ref) && ref.table?.table.identifier.name === 'excluded' && this.inConflict
        ? this.target
        : this.resolve(ref, name)
    const codec = source && this.lookup(name, source)?.projection?.codec
    if (!codec) return value
    if (PrimitiveValueListNode.is(value)) {
      if (membership) return PrimitiveValueListNode.create(value.values.map((item) => this.encode(codec, item)))
      // Kysely parses `column = []` as a list, but a JSON array is one bound value.
      if (codec.type === 'json') return ValueNode.create(this.encode(codec, value.values))
    }
    if (ValueListNode.is(value) && membership)
      return ValueListNode.create(value.values.map((item) => this.bind(codec, item)))
    return this.bind(codec, value)
  }

  protected override transformOnConflict(node: NonNullable<InsertQueryNode['onConflict']>) {
    const previous = this.inConflict
    this.inConflict = true
    try {
      return super.transformOnConflict(node)
    } finally {
      this.inConflict = previous
    }
  }
}
