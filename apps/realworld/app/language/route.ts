import { Controller, type Cookies, type Gen, type Request } from '@sleekstack/start'
import { language } from '../../modules/shared/services/language'

export default class extends Controller() {
  *POST(): Gen<Response, never, Cookies | Request> {
    return yield* language.switchLanguage
  }
}
