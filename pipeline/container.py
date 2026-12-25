"""Tiny binary container shared with src/data/container.ts.

gzip( uint32 headerLength | JSON header, space padded to 8 bytes | sections )
Each section is a typed array, 8-byte aligned. New datasets are new sections,
so the renderer can ignore anything it does not know.
"""
import gzip
import json
import struct

import numpy as np

TYPES = {"u1": "Uint8Array", "u2": "Uint16Array", "i2": "Int16Array",
         "u4": "Uint32Array", "i4": "Int32Array", "f4": "Float32Array"}


def pack(sections, meta=None):
    body, index, offset = [], {}, 0
    for name, (dtype, values) in sections.items():
        raw = np.asarray(values, dtype="<" + dtype).tobytes()
        index[name] = [dtype, offset, len(raw) // int(dtype[1])]
        raw += b"\0" * (-len(raw) % 8)
        body.append(raw)
        offset += len(raw)
    head = json.dumps({"meta": meta or {}, "sections": index}, separators=(",", ":")).encode()
    head += b" " * (-(len(head) + 4) % 8)
    return gzip.compress(struct.pack("<I", len(head)) + head + b"".join(body), 9, mtime=0)


def unpack(blob):
    raw = gzip.decompress(blob)
    n = struct.unpack_from("<I", raw)[0]
    head = json.loads(raw[4:4 + n])
    out = {k: np.frombuffer(raw, "<" + t, count, 4 + n + off)
           for k, (t, off, count) in head["sections"].items()}
    return head["meta"], out
