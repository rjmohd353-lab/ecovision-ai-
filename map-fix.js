/* =========================================================
   ECOVISION AI - MAP RENDER FIX
   ========================================================= */

"use strict";


function refreshEcoVisionMapHard() {
  if (
    typeof ecoMap === "undefined" ||
    !ecoMap
  ) {
    return;
  }

  setTimeout(() => {
    try {
      ecoMap.invalidateSize(true);
    } catch (error) {
      console.warn(
        "Map resize refresh failed:",
        error
      );
    }
  }, 100);

  setTimeout(() => {
    try {
      ecoMap.invalidateSize(true);

      if (
        typeof renderRealMapMarkers ===
        "function"
      ) {
        renderRealMapMarkers();
      }
    } catch (error) {
      console.warn(
        "Map marker refresh failed:",
        error
      );
    }
  }, 350);

  setTimeout(() => {
    try {
      ecoMap.invalidateSize(true);
    } catch (error) {
      console.warn(
        "Final map refresh failed:",
        error
      );
    }
  }, 700);
}


/* =========================================================
   WATCH MAP SCREEN
   ========================================================= */

const mapScreenObserver =
  new MutationObserver(() => {

    const mapScreen =
      document.getElementById(
        "mapScreen"
      );

    if (!mapScreen) {
      return;
    }

    if (
      mapScreen.classList.contains(
        "active-screen"
      )
    ) {
      refreshEcoVisionMapHard();
    }
  });


window.addEventListener(
  "load",
  () => {

    const mapScreen =
      document.getElementById(
        "mapScreen"
      );

    if (mapScreen) {
      mapScreenObserver.observe(
        mapScreen,
        {
          attributes: true,
          attributeFilter: [
            "class"
          ]
        }
      );
    }

    setTimeout(
      refreshEcoVisionMapHard,
      800
    );
  }
);


/* =========================================================
   WINDOW RESIZE
   ========================================================= */

window.addEventListener(
  "resize",
  () => {
    refreshEcoVisionMapHard();
  }
);


/* =========================================================
   ORIENTATION CHANGE
   ========================================================= */

window.addEventListener(
  "orientationchange",
  () => {
    setTimeout(
      refreshEcoVisionMapHard,
      500
    );
  }
);


/* =========================================================
   TAB RETURNS
   ========================================================= */

document.addEventListener(
  "visibilitychange",
  () => {
    if (
      document.visibilityState ===
      "visible"
    ) {
      refreshEcoVisionMapHard();
    }
  }
);


/* =========================================================
   EXPOSE
   ========================================================= */

window.refreshEcoVisionMapHard =
  refreshEcoVisionMapHard;

console.log(
  "EcoVision map rendering fix ready."
);