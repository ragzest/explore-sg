import json

import heights as H
import malls
import styles as S
from config import OUT
from container import unpack


def test_names_match_without_the_words_every_mall_has():
    assert malls.key("Far East Shopping Centre") == malls.key("Far East Shopping Center") == "fareast"
    assert malls.key("JEM Tower") != malls.key("Jem")


def test_towers_over_a_mall_keep_their_own_look():
    assert malls.mall_style(H.CONDO, "Junction 10", 110) is None
    assert malls.mall_style(H.HOTEL, "Peninsula Hotel", 20) is None
    assert malls.mall_style(H.OFFICE, "ION Orchard", 20) == (S.MALL, H.RETAIL)


def test_well_known_malls_are_malls():
    index, want = json.loads((OUT / "index.json").read_text()), {"ION Orchard", "Wisma Atria", "Plaza Singapura", "Tampines Mall", "Paragon"}
    for i in range(len(index["tiles"])):
        meta = json.loads((OUT / "tiles" / f"{i}.json").read_text())
        ids = {k: m["n"] for k, m in enumerate(meta) if m.get("n") in want}
        if ids:
            s = unpack((OUT / "tiles" / f"{i}.bin").read_bytes())[1]
            for b, style in zip(s["b_id"].tolist(), s["b_style"].tolist()):
                if b in ids and style == S.MALL:
                    want.discard(ids[b])
    assert not want, "run pipeline/malls.py"
