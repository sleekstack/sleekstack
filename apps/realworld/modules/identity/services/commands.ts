import type { AppCommand } from '@sleekstack/start'
import { Effect } from 'effect'
import { UserRepository } from './user-repository'

/** The account commands: `sleekstack run moderator <username> [--remove]`. */
export const accountCommands = {
  moderator: {
    summary: 'moderator <username> [--remove]: gives the account the moderator role, or takes it away',
    run: (args) =>
      Effect.gen(function* () {
        const [username] = args.filter((arg) => !arg.startsWith('--'))
        if (!username) return yield* Effect.fail(new Error('usage: moderator <username> [--remove]'))
        const users = yield* UserRepository
        const user = yield* users.get({ username }).pipe(Effect.orDie)
        if (!user) return yield* Effect.fail(new Error(`no account named ${username}`))
        const roles = args.includes('--remove')
          ? user.roles.filter((role) => role !== 'moderator')
          : [...new Set([...user.roles, 'moderator' as const])]
        yield* users.update({ id: user.id }, { roles }).pipe(Effect.orDie)
        return `${user.username}: ${roles.join(', ') || 'no roles'}`
      }),
  },
} satisfies Record<string, AppCommand<Error, UserRepository>>
