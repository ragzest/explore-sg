# Checks against official registers

`pipeline/tests/test_city.py` checks that a part follows the standards and lands near a few chosen places. `pipeline/tests/test_reference.py` goes further: it compares the finished map with whole registers. Both run in CI. `python pipeline/reference.py` refreshes the registers, which are kept small in `pipeline/tests/reference.json`.

All registers come from data.gov.sg under the Singapore Open Data Licence. Their links and dates are in that file.

| What | Compared with | Result on 26 December 2026 |
| --- | --- | --- |
| Which stations are open | LTA station exits | 6 stations wrong, 3 missing |
| Where stations are | URA rail station boxes, LTA exits | All within 120 m |
| Viaducts | Stations that URA has underground | None over an underground station |
| Buildings | 129 hawker centres, 129 community clubs, 21 fire stations, 468 hotels, 77 monuments | A building at 819 of 824 addresses. The rest are two small lodges and three monuments without a building, such as the Padang |
| Tower heights | Published heights of four towers | All within 8 m |
| Bus stops | LTA's survey of bus stops | Half within 0.04 m, 99% within 17 m. The survey's records date from August and September 2026, so stops that LTA moved later differ by up to 165 m |
| Land and sea | SLA National Map | Next to nothing lost. About 1.8% extra, nearly all land under reclamation |

**Not fully independent:** the exit signs are built from LTA station exits, and the boat map uses the SLA National Map. The land outlines and the stations themselves come from OpenStreetMap, so those two comparisons still count.

## Known errors

`KNOWN` in the test lists what is wrong today, so that nothing new slips in. Take a line out when it is fixed.

- **Drawn as not open, but open:** Hougang and Bright Hill. OpenStreetMap's outline reaches over the Cross Island Line site, so the station's point falls more than 120 m from the running track.
- **Drawn as not open, opening on 26 December 2026:** Bedok South, Sungei Bedok, Xilin ([LTA](https://www.lta.gov.sg/content/ltagov/en/newsroom/2026/11/news-releases/tel5-dtl3e-passenger-service-26-dec-2026.html)).
- **Drawn as open, but not:** Toh Guan. It is on the Jurong Region Line, whose first stage opens in 2028.
- **Missing from the list and from search:** Resorts World, Imbiah and Beach on the Sentosa Express.

Fixed since: Skywaters Residences, Newport Residences, Zyon Grand and Promenade Peak are still being built and were drawn finished. The part [sites](city/sites.md) now draws them, and every other mapped construction site, as unfinished.

## Not checked, because no open register exists

Deck heights, tree positions, the look of any building, and most heights of private buildings.
