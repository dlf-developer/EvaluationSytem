import React from "react";
import * as logoAssets from "../../Pages/Reports/logoAssets";
import { isDLWS } from "../../Utils/env";

export function resolveSchoolHeader(backendHint) {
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

/**
 * Portal-aware school header banner displayed at the top of all Evaluation forms and reports.
 * Uses the Darbari Lal Foundation World School banner alone on DLWS portals,
 * and preserves the DLF Public School crest + banner on DLPS portals.
 */
function SchoolFormHeader({
  backendHint,
  subtitle = "",
  className = "mb-6",
  compact = false,
}) {
  const { showCrest, logoSrc, bannerSrc, schoolTitle } =
    resolveSchoolHeader(backendHint);

  return (
    <div
      data-testid="school-form-header"
      className={`bg-white rounded-2xl border border-stone-200 shadow-2xs flex flex-col items-center justify-center ${
        compact ? "px-4 py-3" : "px-6 py-4 md:py-5"
      } ${className}`}
    >
      <div className="flex items-center justify-center gap-4 sm:gap-6 flex-wrap">
        {showCrest && logoSrc ? (
          <img
            src={logoSrc}
            alt={schoolTitle}
            className="h-14 sm:h-16 w-auto object-contain"
          />
        ) : null}
        {bannerSrc ? (
          <img
            src={bannerSrc}
            alt={schoolTitle}
            className={`${
              showCrest ? "h-12 sm:h-14" : "h-14 sm:h-20"
            } w-auto max-w-full object-contain`}
          />
        ) : (
          <span className="text-lg font-bold text-[#1a4d2e]">{schoolTitle}</span>
        )}
      </div>
      {subtitle ? (
        <p className="text-xs font-medium text-[#5C5852] mt-2 text-center">
          {subtitle}
        </p>
      ) : null}
    </div>
  );
}

export default SchoolFormHeader;
