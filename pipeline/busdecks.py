"""Which bus services run single deckers only. Usage: python pipeline/busdecks.py, after bus.py

The Ministry of Transport counted 176 services with nothing but single deckers at peak times in August 2026, 79 of them
because of low headroom or tight turns. It gave no names. LTA's live feed has the kind of each bus, but needs a key.
"""
import json
import re

from placement import PUBLIC

COUNT = 176
# As reported by Land Transport Guru's "Fleet Restrictions", seen only in the excerpts of a web search in December 2026
REPORTED = "9B 11 26 27A 33A 34A 36 36A 40 56 77 95B 140 188e 300 410G 454 456 858 858A 858B 860 927 945 967 969A 970".split()


def main():
    trips = json.loads((PUBLIC / "bus/bus.json").read_text())["trips"]
    long, kind = {}, {}
    for no, _, what, _, _, _, km in trips:
        long[no], kind[no] = max(long.get(no, 0), km), what
    reported = [no for no in REPORTED if no in long]
    # City Direct services and those reported do not count among the ones to guess. A short trip of a service, such as 27A, goes with its parent
    parent = lambda no: re.sub(r"[A-Za-z]+$", "", no) or no
    main_ones = sorted((no for no in long if parent(no) == no and kind[no] == "TRUNK" and no not in reported), key=lambda no: (long[no], no))
    guess = set(main_ones[:COUNT - len(reported)])
    likely = [no for no in long if no not in reported and (kind[no] != "TRUNK" or no in guess or (parent(no) != no and (parent(no) in guess or parent(no) in reported)))]
    (PUBLIC / "bus/decks.json").write_text(json.dumps(dict(reported=reported, likely=sorted(likely)), separators=(",", ":")))
    print(len(reported), "reported,", len(guess), "guessed: the shortest, up to", max(long[no] for no in guess), "km, with short trips and City Direct", len(likely), "of", len(long))


if __name__ == "__main__":
    main()
