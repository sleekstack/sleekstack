import { grants } from '@sleekstack/auth'

/** What each role may do. A moderator may delete any comment, and use the admin. */
export const access = grants({ moderator: ['comments.delete', 'admin.use'] })
