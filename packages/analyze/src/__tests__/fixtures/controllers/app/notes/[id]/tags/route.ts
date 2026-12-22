import { TagsCollection } from '../../../../action-set'

// The Collection Controller's GET does not take the parent route's `id`.
export default class extends TagsCollection {} // @error ControllerParamsMismatch
