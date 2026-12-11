import { Articles } from '../modules/articles/services/articles'
import { accessors } from '@sleekstack/start'

/** The `Articles` methods as Effects that ask for the service, for a test that pipes them. */
export const articles = accessors(Articles)
