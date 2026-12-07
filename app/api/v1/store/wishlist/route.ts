/** «Javonim»: do'kondagi saqlangan kitoblar (Bir Ilm javonidan alohida). */
import { defineRoute } from "@/server/http/handler";
import { listWishlist, setWishlist } from "@/server/services/store-account";
import { wishlistSchema, type WishlistInput, type WishlistItem } from "@/shared/contract";

export const runtime = "edge";

export const GET = defineRoute<undefined, { items: WishlistItem[] }>({
  handler: async ({ db, identity }) => ({ items: await listWishlist(db, identity.userId) }),
});

export const PUT = defineRoute<WishlistInput, { items: WishlistItem[] }>({
  schema: wishlistSchema,
  source: "body",
  handler: async ({ db, identity, input }) => ({ items: await setWishlist(db, identity.userId, input) }),
});

export const OPTIONS = GET;
