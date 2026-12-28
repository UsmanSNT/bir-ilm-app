/**
 * Android App Links: `birilm.uz` havolalari Bir Ilm ilovasida ochilishini tasdiqlaydi.
 *
 * Android ilova o'rnatilganda shu faylni o'qiydi va undagi sertifikat izini APK imzosi bilan solishtiradi.
 * Imzo kaliti almashsa, yangi izni ro'yxatga qo'shing (izni olish: docs/MOBILE.md, «Havolalar ilovada ochilishi»).
 */
const APP_ID = "uz.birilm.app";

const CERT_FINGERPRINTS = [
  "80:FF:3B:1D:0C:B5:60:E1:3E:6D:C6:6D:33:41:22:E6:73:19:FF:9B:CA:DB:DD:F2:DA:02:F0:DD:D2:D1:BC:4E",
];

export function GET() {
  return Response.json(
    [{
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: APP_ID, sha256_cert_fingerprints: CERT_FINGERPRINTS },
    }],
    { headers: { "Cache-Control": "public, max-age=3600" } },
  );
}
