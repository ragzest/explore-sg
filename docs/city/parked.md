# Kerbside parking

- **Source:** [URA Parking Lot](https://data.gov.sg/datasets/d_d959102fa76d58f2de276bfbb7e8f68e/view), Urban Redevelopment Authority, Singapore Open Data Licence.
- **Recorded:** the place, size and direction of 38,679 parking lots, and whether each is for cars (21,382), motorcycles, lorries, trailers or coaches. Checked against five streets in OpenStreetMap.
- **Made up:** which lots are taken (between 40% and 68%, by kind of lot), the vehicles in them, their colours, and the way they face. Beside a kerb they face the way the traffic goes.
- **Kept empty:** 11% of lots, because traffic runs through them, a building covers part of them, or another lot does. The lots are still painted.
- **Traffic:** `pipeline/city/traffic.py` treats lots like kerbs, so moving vehicles pass beside them.
- **How it is drawn:** this part paints the lots and lists what stands in them in `src/city/traffic/standing.ts`. The traffic part draws those together with the moving vehicles, in the same draw calls: the nearest 15 in full detail, cars beyond 140 m as simple shapes, nothing beyond 330 m. Another part can add its own parked vehicles the same way.
- **Gaps:** only URA's public parking. HDB car parks are a part of their own. Cars left on estate roads without lots are not recorded anywhere, so none are drawn.
- **Order:** run `traffic.py` first, then `parked.py`.
