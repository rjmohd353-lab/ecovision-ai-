/* =========================================================
   ECOVISION AI V3.3
   Shared Server Sync
   Hotspots + Recycle Marketplace
   ========================================================= */

"use strict";


/* =========================================================
   GENERIC API HELPER
   ========================================================= */

async function ecoApi(
  url,
  options = {}
) {
  const response =
    await fetch(
      url,
      {
        ...options,

        headers: {
          "Content-Type":
            "application/json",

          ...(options.headers || {})
        }
      }
    );

  let data = {};

  try {
    data =
      await response.json();
  } catch {
    data = {};
  }

  if (!response.ok) {
    throw new Error(
      data.error ||
      `Server request failed (${response.status})`
    );
  }

  return data;
}


/* =========================================================
   HOTSPOT SERVER SYNC
   ========================================================= */

async function loadServerHotspots() {
  try {
    const data =
      await ecoApi(
        "/api/hotspots"
      );

    if (
      Array.isArray(
        data.hotspots
      )
    ) {
      state.hotspots =
        data.hotspots;

      saveState();

      if (
        typeof renderHotspots ===
        "function"
      ) {
        renderHotspots();
      }

      if (
        typeof renderRealMapMarkers ===
        "function" &&
        ecoMap
      ) {
        renderRealMapMarkers();
      }
    }

  } catch (error) {
    console.warn(
      "Hotspot server sync unavailable:",
      error
    );
  }
}


async function saveHotspotToServer(
  hotspot
) {
  return ecoApi(
    "/api/hotspots",
    {
      method:
        "POST",

      body:
        JSON.stringify({
          title:
            hotspot.title,

          description:
            hotspot.description,

          severity:
            hotspot.severity,

          location:
            hotspot.location,

          coordinates:
            hotspot.coordinates
        })
    }
  );
}


async function deleteHotspotFromServer(
  id
) {
  return ecoApi(
    `/api/hotspots/${encodeURIComponent(
      id
    )}`,
    {
      method:
        "DELETE"
    }
  );
}


/* =========================================================
   REPLACE HOTSPOT SAVE FUNCTION
   ========================================================= */

window.saveHotspotReport =
  async function () {

    const title =
      document
        .getElementById(
          "hotspotTitleInput"
        )
        ?.value.trim();

    const description =
      document
        .getElementById(
          "hotspotDescriptionInput"
        )
        ?.value.trim() ||
      "";

    const severity =
      document
        .getElementById(
          "hotspotSeverityInput"
        )
        ?.value ||
      "Medium";

    const location =
      document
        .getElementById(
          "hotspotLocationInput"
        )
        ?.value.trim();

    if (!title) {
      showToast(
        "Enter a hotspot name.",
        "warning"
      );

      return;
    }

    if (!location) {
      showToast(
        "Enter a location description.",
        "warning"
      );

      return;
    }

    const draft = {
      title,
      description,
      severity,
      location,

      coordinates:
        hotspotDraftCoordinates
          ? {
              latitude:
                Number(
                  hotspotDraftCoordinates
                    .latitude
                ),

              longitude:
                Number(
                  hotspotDraftCoordinates
                    .longitude
                )
            }
          : null
    };

    try {
      showToast(
        "Saving hotspot to EcoVision server...",
        "info"
      );

      const data =
        await saveHotspotToServer(
          draft
        );

      if (!data.hotspot) {
        throw new Error(
          "Server did not return the hotspot."
        );
      }

      state.hotspots.unshift(
        data.hotspot
      );

      if (
        typeof addActivity ===
        "function"
      ) {
        addActivity({
          type:
            "hotspot",

          title:
            `Hotspot reported: ${title}`,

          description:
            `${severity} severity • ${location}`,

          points:
            0
        });
      }

      hotspotDraftCoordinates =
        null;

      if (
        typeof clearHotspotForm ===
        "function"
      ) {
        clearHotspotForm();
      }

      if (
        typeof closeHotspotForm ===
        "function"
      ) {
        closeHotspotForm();
      }

      saveState();

      renderHotspots();

      if (
        typeof renderActivity ===
        "function"
      ) {
        renderActivity();
      }

      showToast(
        "Hotspot saved to shared server.",
        "success"
      );

    } catch (error) {
      console.error(
        "Hotspot server save failed:",
        error
      );

      showToast(
        error.message ||
        "Could not save hotspot.",
        "error"
      );
    }
  };


/* =========================================================
   REPLACE HOTSPOT DELETE FUNCTION
   ========================================================= */

window.deleteHotspot =
  async function (
    id
  ) {

    const confirmed =
      window.confirm(
        "Delete this hotspot report?"
      );

    if (!confirmed) {
      return;
    }

    try {
      await deleteHotspotFromServer(
        id
      );

      state.hotspots =
        state.hotspots.filter(
          (item) =>
            item.id !== id
        );

      saveState();

      renderHotspots();

      showToast(
        "Hotspot deleted from server.",
        "success"
      );

    } catch (error) {
      console.error(
        "Hotspot delete failed:",
        error
      );

      showToast(
        error.message ||
        "Could not delete hotspot.",
        "error"
      );
    }
  };


/* =========================================================
   MARKETPLACE SERVER SYNC
   ========================================================= */

async function loadServerMarketplace() {
  try {
    const data =
      await ecoApi(
        "/api/marketplace"
      );

    if (
      Array.isArray(
        data.listings
      )
    ) {
      state.recyclerListings =
        data.listings;

      saveState();

      if (
        typeof renderRecyclerListings ===
        "function"
      ) {
        renderRecyclerListings();
      }
    }

  } catch (error) {
    console.warn(
      "Marketplace server sync unavailable:",
      error
    );
  }
}


async function createMarketplaceListingOnServer(
  listing
) {
  return ecoApi(
    "/api/marketplace",
    {
      method:
        "POST",

      body:
        JSON.stringify({
          item:
            listing.item,

          category:
            listing.category,

          quantity:
            listing.quantity,

          description:
            listing.description
        })
    }
  );
}


async function updateMarketplaceListingOnServer(
  id,
  status
) {
  return ecoApi(
    `/api/marketplace/${encodeURIComponent(
      id
    )}`,
    {
      method:
        "PATCH",

      body:
        JSON.stringify({
          status
        })
    }
  );
}


async function deleteMarketplaceListingFromServer(
  id
) {
  return ecoApi(
    `/api/marketplace/${encodeURIComponent(
      id
    )}`,
    {
      method:
        "DELETE"
    }
  );
}


/* =========================================================
   REPLACE CREATE LISTING FUNCTION
   ========================================================= */

window.createRecyclerListing =
  async function () {

    const item =
      document
        .getElementById(
          "recyclerItemInput"
        )
        ?.value.trim();

    const category =
      document
        .getElementById(
          "recyclerCategoryInput"
        )
        ?.value ||
      "Mixed";

    const quantity =
      document
        .getElementById(
          "recyclerQuantityInput"
        )
        ?.value.trim();

    const description =
      document
        .getElementById(
          "recyclerDescriptionInput"
        )
        ?.value.trim() ||
      "";

    if (!item) {
      showToast(
        "Enter an item name.",
        "warning"
      );

      return;
    }

    if (!quantity) {
      showToast(
        "Enter an approximate quantity.",
        "warning"
      );

      return;
    }

    const draft = {
      item,
      category,
      quantity,
      description
    };

    try {
      showToast(
        "Publishing marketplace listing...",
        "info"
      );

      const data =
        await createMarketplaceListingOnServer(
          draft
        );

      if (!data.listing) {
        throw new Error(
          "Server did not return the listing."
        );
      }

      state.recyclerListings.unshift(
        data.listing
      );

      if (
        typeof addActivity ===
        "function"
      ) {
        addActivity({
          type:
            "listing",

          title:
            `${item} listed for recycling`,

          description:
            `${category} • ${quantity}`,

          points:
            0
        });
      }

      if (
        typeof clearRecyclerForm ===
        "function"
      ) {
        clearRecyclerForm();
      }

      if (
        typeof toggleRecyclerForm ===
        "function"
      ) {
        toggleRecyclerForm(
          false
        );
      }

      saveState();

      renderRecyclerListings();

      if (
        typeof renderActivity ===
        "function"
      ) {
        renderActivity();
      }

      showToast(
        "Listing published to shared server.",
        "success"
      );

    } catch (error) {
      console.error(
        "Marketplace save failed:",
        error
      );

      showToast(
        error.message ||
        "Could not create listing.",
        "error"
      );
    }
  };


/* =========================================================
   REPLACE CLAIM FUNCTION
   ========================================================= */

window.toggleListingClaimed =
  async function (
    id
  ) {

    const listing =
      state.recyclerListings.find(
        (item) =>
          item.id === id
      );

    if (!listing) {
      showToast(
        "Listing not found.",
        "error"
      );

      return;
    }

    const newStatus =
      listing.status ===
        "claimed"
        ? "available"
        : "claimed";

    try {
      const data =
        await updateMarketplaceListingOnServer(
          id,
          newStatus
        );

      if (
        data.listing
      ) {
        Object.assign(
          listing,
          data.listing
        );
      } else {
        listing.status =
          newStatus;
      }

      saveState();

      renderRecyclerListings();

      showToast(
        newStatus ===
          "claimed"
          ? "Listing marked as claimed."
          : "Listing marked available again.",
        "success"
      );

    } catch (error) {
      console.error(
        "Marketplace status update failed:",
        error
      );

      showToast(
        error.message ||
        "Could not update listing.",
        "error"
      );
    }
  };


/* =========================================================
   REPLACE DELETE LISTING FUNCTION
   ========================================================= */

window.deleteRecyclerListing =
  async function (
    id
  ) {

    const confirmed =
      window.confirm(
        "Delete this marketplace listing?"
      );

    if (!confirmed) {
      return;
    }

    try {
      await deleteMarketplaceListingFromServer(
        id
      );

      state.recyclerListings =
        state.recyclerListings.filter(
          (item) =>
            item.id !== id
        );

      saveState();

      renderRecyclerListings();

      showToast(
        "Marketplace listing deleted.",
        "success"
      );

    } catch (error) {
      console.error(
        "Marketplace delete failed:",
        error
      );

      showToast(
        error.message ||
        "Could not delete listing.",
        "error"
      );
    }
  };


/* =========================================================
   SHARED DATA REFRESH
   ========================================================= */

async function refreshEcoVisionSharedData() {
  await Promise.all([
    loadServerHotspots(),
    loadServerMarketplace()
  ]);
}


/* =========================================================
   INITIAL SERVER SYNC
   ========================================================= */

window.addEventListener(
  "load",
  () => {
    setTimeout(
      refreshEcoVisionSharedData,
      500
    );
  }
);


/* =========================================================
   PERIODIC LIGHT REFRESH
   Every 30 seconds while app is open.
   ========================================================= */

setInterval(
  () => {
    if (
      document.visibilityState ===
      "visible"
    ) {
      refreshEcoVisionSharedData();
    }
  },
  30000
);


/* =========================================================
   REFRESH WHEN TAB RETURNS
   ========================================================= */

document.addEventListener(
  "visibilitychange",
  () => {
    if (
      document.visibilityState ===
      "visible"
    ) {
      refreshEcoVisionSharedData();
    }
  }
);


/* =========================================================
   EXPORT
   ========================================================= */

window.refreshEcoVisionSharedData =
  refreshEcoVisionSharedData;

console.log(
  "EcoVision shared server sync ready."
);