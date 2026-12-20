import { Labels } from '../../../labels'

export default class extends Labels.collection() {
  /** Recent labels. */
  *list() {
    return ['recent']
  }
}
