# Sounds of the city

What people hear around them while travelling. It follows the sound button and pause menu of the trip, draws nothing, and downloads nothing until a trip with sound begins.

## Sources

- [NEA Hawker Centres](https://data.gov.sg/datasets/d_4a086da0a5553be1d89383cd90d07ecd/view): 122 centres with status Existing.
- [LTA Traffic Signal Aspect](https://data.gov.sg/datasets/d_44cc2bba6131f9057fb92f367eba69ed/view): pedestrian signals, grouped into 2,462 crossings (signals within 40 m of each other).
- [HDB Under Construction Buildings](https://data.gov.sg/datasets/d_e4aaf26891bfe398666f7a96fe81a972/view): 856 blocks, grouped into 118 sites.
- OpenStreetMap through Overture: fountains and runways. Roads, forest, parks, water, sand and buildings come from the base map in `public/data`.
- Recordings from Wikimedia Commons, credited in the app and in `public/city/sounds/LICENCE.txt`:
  - [Asian koel](https://commons.wikimedia.org/wiki/File:Asian_Koel_warbles.ogg) by Jappalang, recorded in Singapore, CC BY-SA 3.0
  - [Oriental pied hornbill](https://commons.wikimedia.org/wiki/File:Anthracoceros-albirostris-oriental-pied-hornbill-calling.ogg) by Rushenb, recorded in Khao Yai, Thailand, CC BY-SA 4.0
  - [Cicadas](https://commons.wikimedia.org/wiki/File:Calling_of_Cicads_on_Ko_Tao,_Thailand_1.ogg) by Amada44, recorded on Ko Tao, Thailand, CC BY-SA 3.0

## Method

`pipeline/city/sounds.py` writes the places above and a 50 m map of the island (`map.bin`) with nine layers: traffic, sea, water, forest, garden, marsh, homes, shops, works.

- **Traffic noise** uses the published British method (Calculation of Road Traffic Noise, 1988) over every mapped road. It comes out between 65 and 79 dB(A) near main roads. Nights are 7 dB lower, as an older [survey in Singapore](https://www.ioa.org.uk/system/files/publications/RBW%20HENG%20THE%20NOISE%20PROBLEM%20IN%20HIGH%20DENSITY%20LIVING%20IN%20SINGAPORE.pdf) found (6 to 7 dB).
- **Crossings** have sound from 7 am to 9 pm, and [about 1,300 have it at all](https://www.mot.gov.sg/news-resources/newsroom/written-reply-to-parliamentary-question-on-installation-of-on-demand-audible-traffic-signals-at-pedestrian-crossings/). The app goes by how dark the sky is, not by the clock.
- **Mynas at dusk** gather on Orchard Road by Paragon ([field recording note](https://xeno-canto.org/462641)) and in Potong Pasir ([news report](https://wildsingaporenews.blogspot.com/2018/08/cacophony-of-mynah-birds-headache-for.html)). Only these two roosts are placed.
- **Recordings** are cut by `pipeline/city/recordings.py`, which keeps the clips in `pipeline/city/recordings/`. Each stays a file of its own, because the licence asks that changed versions are shared alike.
- **Hornbills** call where [NParks lists them](https://www.nparks.gov.sg/florafaunaweb/fauna/1/7/174): Pulau Ubin and Changi most, Sungei Buloh and the Central Catchment less.
- **Planes** pass under the approach of a mapped runway, on the usual 3 degree slope. Sembawang is left out because it is a helicopter base.
- **Trains** are heard where the `rail` part draws them (`src/city/live.ts`), louder with speed. Those underground or waiting at a platform are silent.
- **Vehicles** near by are heard one by one, at most four at a time: the same cars, lorries, buses and motorbikes that `solids.movers` moves. Each comes from its real side, gets higher as it nears and lower once it has passed, and a bus lets out air when it stops. The rest is the hum of the road.
- **Playgrounds, basketball courts and coffee shops** sound where the parts `play` and `shopfronts` draw them, so run `sounds.py` after those.
- **Weather** comes from `live.weather` (`src/city/live.ts`), which another part may fill. Rain is heard, tyres get louder on wet roads, birds and children go quiet, and bullfrogs call at night. None of that is heard in road tunnels and indoor bus interchanges. Thunder follows a flash by its distance over the speed of sound.
- **Side and distance:** single places are heard from their real direction. Area sounds lean to the side where the map has more of them.

## Made up

- **Most sounds themselves.** `pipeline/city/voices.py` makes them from sine waves and noise. Only the koel, hornbill and cicadas are recorded, and the last two not in Singapore: the insects may be another species than those here. `python pipeline/city/voices.py FOLDER` writes them as MP3.
- Which bird calls where and how often: species are matched to habitat (forest, garden, homes, marsh), not to sightings.
- Which playgrounds, courts and coffee shops are busy, and when.
- Vehicles per hour on each class of road, which 1,300 crossings have sound (the ones nearest to stations are used) and their tone, how often planes pass, and how loud things are against each other.

## Gaps

- Noise ignores the shadow of individual buildings and road tunnels.
- There is no sound on the map view, only on trips.
