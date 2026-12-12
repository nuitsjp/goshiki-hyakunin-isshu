import type { BetterAuthOptions } from 'better-auth'

// Google は本人確認だけに利用する。Google API にアクセスするためのトークンは残さない。
export function authOptions(env: Env) {
  return {
    appName: 'かるた日和',
    baseURL: env.APP_ORIGIN,
    database: env.DB,
    secret: env.BETTER_AUTH_SECRET,
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        prompt: 'select_account',
        disableDefaultScope: true,
        includeGrantedScopes: false,
        scope: ['openid', 'email'],
        mapProfileToUser: () => ({ name: '保護者', image: undefined }),
      },
    },
    session: { freshAge: 300 },
    user: { deleteUser: { enabled: true } },
    account: { updateAccountOnSignIn: false, accountLinking: { enabled: false } },
    databaseHooks: {
      account: {
        create: {
          before: async (account) => ({
            data: { ...account, accessToken: null, refreshToken: null, idToken: null },
          }),
        },
      },
      session: {
        create: {
          before: async (session) => ({ data: { ...session, ipAddress: null, userAgent: null } }),
        },
      },
    },
  } satisfies BetterAuthOptions
}
