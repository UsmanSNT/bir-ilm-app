/** «Biz haqimizda» bo'limining ulashiladigan havolasi: /biz. */
import { tryGetDb } from "@/server/db/client";
import { getAbout } from "@/server/services/about";
import { clip, publicBase, sharePage } from "@/server/share-page";
import { DEFAULT_INTRO_VIDEO } from "@/shared/contract/about";

export async function GET(request: Request) {
  const base = publicBase(request);
  const db = await tryGetDb();
  const intro = db ? (await getAbout(db)).intro : "";
  return sharePage({
    title: "Bir Ilm — har shanba bitta kitob",
    description: clip(intro, 200) || "Kitobxonlar jamoasi: har hafta bitta kitobni birga o‘qiymiz va muhokama qilamiz.",
    url: `${base}/biz`,
    target: "/?sahifa=biz",
    image: { url: `${base}${DEFAULT_INTRO_VIDEO.poster}`, width: 720, height: 1280 },
  });
}
