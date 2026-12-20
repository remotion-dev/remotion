# Flyover data sources

## Landscape

Use MapTiler for both layers:

- `terrain-quantized-mesh-v2`: elevation encoded as Cesium quantized-mesh terrain.
- `satellite-v2`: raster satellite imagery draped on that mesh.

CesiumJS renders the layers. MapTiler supplies the data. Replace `YOUR_API_KEY` in
both `api.maptiler.com` URLs in `../assets/CesiumFlythrough.tsx` with a MapTiler key.

If the user needs a key, direct them to their [MapTiler account](https://cloud.maptiler.com/account/keys/).

Official documentation:

- https://docs.maptiler.com/cesium/
- https://docs.maptiler.com/schema-raster/terrain-3d/

## City

Use Google Photorealistic 3D Tiles. Google supplies one high-resolution 3D mesh already textured
with imagery. Disable the Cesium globe and do not add MapTiler terrain or satellite beneath it.
Replace `YOUR_API_KEY` in the `tile.googleapis.com` URL in
`../assets/CesiumFlythrough.tsx` with a Google Map Tiles API key.

If the user needs a key, ask them to enable the Map Tiles API in a billing-enabled Google Cloud project.
They can create a key under **Google Maps Platform → Keys & Credentials** and restrict it to the Map Tiles API.
The application restriction must allow requests from the local headless Remotion browser.

Official documentation:

- https://developers.google.com/maps/documentation/tile/3d-tiles
- https://developers.google.com/maps/documentation/tile/policies

## Why not extruded buildings

OSM-, Overture- and vector-tile building products primarily provide footprints, approximate heights
and optional roof attributes. They are useful for analytical or stylized maps, but they do not
provide the textured architecture required for a cinematic city flyover.
