/** @jsxImportSource @sleekstack/ui */
import { Route } from '@sleekstack/router'
import { Sidebar } from '../../../../_home'

export default function* TagSidebar() {
  const { params } = yield* Route
  return <Sidebar tag={params.tag!} />
}
