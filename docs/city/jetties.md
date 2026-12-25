# Oil jetties

`pipeline/city/jetties.py` puts pipes, loading arms and light masts on the jetties of refineries and oil depots, `src/city/jetties` draws them. The decks and piles belong to [piers](piers.md), the tanks to [tanks](tanks.md).

- **Mapped:** where each jetty is, and where its deck widens into a platform or steps aside for one (OpenStreetMap through Overture Maps, ODbL 1.0).
- **Estimate:** which jetties carry oil or chemicals. A jetty counts when at least six large tanks are mapped within 700 m. The Tuas explosives jetty is left out.
- **Estimate:** loading arms stand on the side of a platform that faces open water, three or four each, with one light mast. Real numbers differ. The pipes along the trestle are a general model.
- **Checked:** four jetties against positions published by the port authority and by an operator. Those are rounded to a tenth of a minute, about 185 m.
- **Gaps:** mooring dolphins that are not mapped, gangway towers, and ships at the berths, because no open record says which berths are taken.
