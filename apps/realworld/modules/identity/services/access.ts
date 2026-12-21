import { grants } from '@sleekstack/auth'

/** What each role may do. A moderator may delete any comment. */
export const access = grants({ moderator: ['comments.delete'] })
