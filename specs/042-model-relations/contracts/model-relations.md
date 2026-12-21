# Model relations contract

- `one(target, foreignKey)`, `many(target, foreignKey)`, `through(join, from, to, target)` from `@sleekstack/model`; `target` and `join` are thunks of Model classes.
- `Model(…, { relations })`; the class exposes `relations`.
- `Repository.load(rows, names)`: `Effect<Array<Row & { [name]: Related }>, SqlError>`; `one` gives the instance or `null`, `many` and `through` arrays by the related primary key. No rows: no query.
- `all({ with })`, `filter(where, { with })`, `get(where, { with })`.
- The Repository needs `{ models }` that include the related Models, as for own queries over them.
