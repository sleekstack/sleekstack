import { TagsView } from '../../../../views'

// A collection view under a param: its GET declares no `id`.
export default class extends TagsView {} // @error ControllerParamsMismatch
