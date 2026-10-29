# Hawker trail catalogue

The catalogue contains 21 prototype routes with one to five stops. Every requested region has at least two routes with different difficulties. The eight compass regions are application browsing labels, not official URA planning regions. Existing trail identifiers remain available for stored history. The third Tanjong Pagar classics stop now points to Tanjong Pagar Plaza rather than Tekka Centre, correcting the previous route mismatch.

## Research and source provenance

Names, stable identifiers, addresses and coordinates were checked on 28 October 2026 through the existing NEA and GoWhere adapters. The selected fields are stored in trailLocations.ts. These are fixed trail destinations and do not assert current operating hours or closure status. No public merchant is automatically treated as a simulated payment merchant. The two GoWhere merchant stops accept location check ins. Only the existing Maxwell simulated merchant link supports purchase completion.

Sources used for destinations and themes.

* [NEA Hawker Centres GEOJSON](https://data.gov.sg/datasets/d_4a086da0a5553be1d89383cd90d07ecd/view), centre names, identifiers, coordinates and addresses.
* [GoWhere CDC merchant directory](https://www.gowhere.gov.sg/cdcvouchers), HAIG ROAD PUTU PIRING and CHONG PANG NASI LEMAK 447 SEMBAWANG. The existing compressed public merchant feed was read through server goWhere.ts.
* [NHB Jurong Heritage Trail](https://www.roots.gov.sg/places/places-landing/trails/Jurong%20Heritage%20Trail), inspiration for the Taman Jurong route. Its Yung Sheng food centre history informs the route description.
* [NHB Tampines Town Trail](https://www.roots.gov.sg/places/places-landing/trails/Tampines-Heritage-Trail-Tampines-Town-Trail), inspiration for the Tampines Round Market stop.
* [NHB Hougang fifth milestone](https://www.roots.gov.sg/places/places-landing/Places/landmarks/Hougang-Heritage-Trail/5th-Milestone), context for the Hainanese and Teochew community theme. The selected centres are our own route, not an official NHB itinerary.
* [NHB Geylang Serai Food Trail](https://www.roots.gov.sg/places/places-landing/trails/geylang-serai-food-trail), inspiration for Geylang Serai and Haig Road sweets.
* [NHB Singapore hawker culture](https://www.roots.gov.sg/stories-landing/stories/our-hawker-culture-built-for-great-taste), context for seaside hawker culture and East Coast Lagoon.
* [NTU CCDS campus update](https://www.ntu.edu.sg/computing/news-events/news/detail/ccds-in-motion--continuity--momentum--and-people-at-the-centre), confirmation that teaching laboratories remain in Block N4.
* [OneMap N4 address lookup](https://www.onemap.gov.sg/api/common/elastic/search?searchVal=NANYANG%20TECHNOLOGICAL%20UNIVERSITY%20N4&returnGeom=Y&getAddrDetails=Y&pageNum=1), N4 coordinate 1.346176586042716, 103.6821610515534.

The other routes combine verified destinations into our own neighbourhood outings. They do not claim to reproduce official heritage routes. Longer outings may require public transport. Their displayed distance is the sum of straight line legs, not a walking route or live directions estimate.

## Rewards and compatibility

Each stop awards 10 base points for Easy, 20 for Moderate or 30 for Hard. Each started kilometre from the previous ordered stop adds five points. The first stop has no distance bonus. Device location and travel to the first stop never change the award. Card totals are the sum of stop awards. A configured completion badge remains additional. A completed trail does not also award its former point total.

The trusted completion handler awards points for check ins and qualifying simulated purchases in the same transaction as progress. Persisted rewardedStopIds prevent a second award through request replay, concurrent requests, a second completion method, abandonment or restart. Legacy completed stop identifiers count as already rewarded. Existing points and completed trails are not rewritten. An unfinished legacy trail receives the new stop rate only for subsequent uncompleted stops. Historical points are not clawed back or topped up.

Expiry dates use Singapore local day boundaries. Two trails are already expired on 28 October 2026. Expired active records are marked expired when the user starts a different valid trail, so they cannot block a new outing.

## NTU presentation stop

The clearly labelled mock trail has one stop at the CCDS teaching laboratory block N4. Its check in radius is 200 metres to allow ordinary campus positioning variation. It uses the normal authenticated progress operation and a location verified check in, with no merchant purchase or bypass. Other trail stops retain the existing 500 metre radius. Indoor positioning accuracy and the chosen presentation room must be tested on the actual phone before presenting.

## Generated image assets

The built in Imagegen tool generated the following images. They illustrate themes and are not documentary photographs of individual stops. The JPEG assets are local, resized versions of the generated outputs. Generated image provenance remains documented here.

* assets/heritage-market.jpg. Final prompt, Create a wide landscape photographic image for a Singapore hawker heritage walking trail card. Natural morning light, authentic older Singapore neighbourhood hawker centre with open air seating, tiled tables, cheerful market stall awnings, shophouses and tropical trees nearby, warm grounded cream and pandan green visual palette. Eye level editorial travel photography, welcoming and believable. No readable text, no logos, no overlaid badges, no graphics, no captions. Main subject centred to support cropping into a three to one thumbnail. Save this image for a local website asset.
* assets/hawker-feast.jpg. Final prompt, Wide three to one landscape editorial photograph for a Singapore hawker food adventure thumbnail. A convincing spread of Singapore dishes on a clean hawker table, kaya toast with kopi in a traditional cup, chicken rice with chilli, a bowl of fishball noodles and small steamed putu piring on banana leaves. Natural daylight, attractive but ordinary real food, warm cream and green tiles, soft blur of hawker stall seating behind. No words, labels, logos, overlay graphics or captions. Keep main dishes in the central band for a wide thumbnail crop.
* assets/campus-walk.jpg. Final prompt, Wide three to one landscape editorial architectural illustration for a university campus walking trail demo card. Contemporary tropical Singapore university academic laboratory block with open concrete breezeways, pale terracotta accents, lush palms and shaded connecting walkways, daylight, empty foreground pathway leading into the building. Warm welcoming cream and pandan green tones. A generic conceptual campus inspired by NTU North Spine, explicitly avoid depicting iconic Hive towers. No words, no labels, no logos, no overlaid graphics. Clearly a tasteful architectural illustration rather than an exact site photograph. Main subject centred for a wide thumbnail crop.


## Explore presentation update

Expired trails sort last regardless of proximity. Distance or catalogue order still applies within the valid and expired groups. The grey expired cards remain openable. A native modal now shows the full trail briefing above the mounted list, preserving filters, focus and scroll position. The user requested removal of the simulated text specifically from point amounts. This changes labels only and does not change the prototype points or trusted award logic.


## Trail map and action feedback

The map fits all checkpoint locations and the returned route geometry after the modal is visible. Resize observation keeps the Leaflet tile grid aligned when the dialog or viewport changes size. Attribution and the OneMap logo appear beneath the map in smaller type. Walking is the default mode, with public transport and car alternatives through the authenticated routing callable. The [OneMap routing documentation](https://www.onemap.gov.sg/apidocs/routing) defines the public transport itinerary and geometry format. Each public transport section uses the current Singapore departure date and time. The displayed route sections are not a single timetable that includes time spent eating.

All five checkpoint positions have distinct colours shared by map pins and the numbered stop list. Completed checkpoints retain their number and add a tick. The location radius instruction appears once below the map. Validity is highlighted in green, and the image generation sentence has been removed from the detail banner at the user request.

Trail action controls use green for start, pause and resume, and red for abandonment. The initial action spans the full row and the active action pair has equal widths. Each submitted action has its own pending spinner. Confetti follows a confirmed start response. Reduced motion disables the decorative animation. Paused state hints are orange and ongoing hints are green. All four lifecycle actions use advanceChallengeTrailProgress and the signed in owner record in Firestore.
