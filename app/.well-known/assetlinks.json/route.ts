/**
 * Android App Links: `birilm.uz` havolalari Bir Ilm ilovasida ochilishini tasdiqlaydi.
 *
 * Android ilova o'rnatilganda shu faylni o'qiydi va undagi sertifikat izini APK imzosi bilan solishtiradi.
 * Imzo kaliti almashsa, yangi izni ro'yxatga qo'shing (izni olish: docs/MOBILE.md, «Havolalar ilovada ochilishi»).
 */
const APP_ID = "uz.birilm.app";

const CERT_FINGERPRINTS = [
  "80:FF:3B:1D:0C:B5:60:E1:3E:6D:C6:6D:33:41:22:E6:73:19:FF:9B:CA:DB:DD:F2:DA:02:F0:DD:D2:D1:BC:4E",
  // Play yuklash kaliti: 1.9 dan boshlab APK shu bilan imzolanadi.
  "2A:FC:F1:C4:88:AC:F6:C4:13:9B:89:C3:52:69:96:46:9F:75:AB:46:57:28:00:0C:FF:B6:1F:B3:CB:1C:12:DA",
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
