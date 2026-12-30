/** Ism/tahallus (yoki email) va parol bilan kirish. Urinishlar IP va hisob bo'yicha cheklanadi. */
import { defineRoute } from "@/server/http/handler";
import { clientIp } from "@/server/auth/link-codes";
import { issueSession } from "@/server/auth/issue-session";
import { clearAttempts, findLoginAccount, limitAttempt, loginWithPassword } from "@/server/auth/passwords";
import { startChallenge } from "@/server/auth/two-factor";
import { passwordLoginSchema, type PasswordLoginInput, type Session, type TwoFactorPending } from "@/shared/contract";

export const runtime = "edge";

export const POST = defineRoute<PasswordLoginInput, Session | TwoFactorPending>({
  schema: passwordLoginSchema,
  source: "body",
  handler: async (ctx) => {
    const account = await findLoginAccount(ctx.db, ctx.input.login);
    // Hisob bo'yicha kalit: ism, tahallus va email bilan navbatma-navbat urinib cheklovni aylanib o'tib bo'lmaydi.
    const accountKey = account.userId ? `user:${account.userId}` : `login:${ctx.input.login.toLowerCase()}`;
    limitAttempt("login", [`ip:${clientIp(ctx.request)}`, accountKey]);
    const userId = await loginWithPassword(ctx.db, account, ctx.input.password);
    clearAttempts("login", accountKey);
    const pending = await startChallenge(ctx.db, userId);
    if (pending) return pending;
    return issueSession(ctx, userId, ctx.input.wantToken);
  },
});

export const OPTIONS = POST;
