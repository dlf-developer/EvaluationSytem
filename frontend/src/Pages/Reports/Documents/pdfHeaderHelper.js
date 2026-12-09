import * as logoAssets from "../logoAssets";
import { isDLWS } from "../../../Utils/env";

export function resolvePdfSchoolHeader(backendHint) {
  if (typeof logoAssets.getSchoolHeaderAssets === "function") {
    return logoAssets.getSchoolHeaderAssets(backendHint);
  }
  const dlws = isDLWS(backendHint);
  return {
    isDlws: dlws,
    showCrest: !dlws,
    logoSrc: dlws ? null : logoAssets.LOGO_BASE64 || "",
    bannerSrc: dlws
      ? logoAssets.DLWS_BANNER_BASE64 || logoAssets.BANNER_BASE64 || ""
      : logoAssets.BANNER_BASE64 || "",
    schoolTitle: dlws
      ? "Darbari Lal Foundation World School"
      : "DLF Public School",
  };
}
