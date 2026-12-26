#!/usr/bin/env python3
"""Generate an SRG->official map for Mixin's refmap remapper from ForgeGradle's tsrg.

Usage: python gen_mixin_srg.py <official-1.20.1-obf.tsrg.gz> <out.srg>
The tsrg2 file's left namespace is official (Mojmap), right is SRG (m_/f_ names).
Mixin's RemappingReferenceMapper only looks at the simple names, so we emit
`MD: <srg> <desc> <official> <desc>` and `FD: <srg> <official>` lines.
"""
import gzip
import sys


def main(src, out):
    n = 0
    with open(out, "w", encoding="utf-8", newline="\n") as f, \
            gzip.open(src, "rt", encoding="utf-8", errors="replace") as g:
        for line in g:
            line = line.rstrip("\n")
            if not line.startswith("\t") or line.startswith("\t\t"):
                continue
            t = line[1:].split()
            if len(t) == 3 and t[1].startswith("("):
                name, desc, srg = t
                if srg != name and srg.startswith("m_"):
                    f.write("MD: %s %s %s %s\n" % (srg, desc, name, desc))
                    n += 1
            elif len(t) == 2:
                name, srg = t
                if srg != name and srg.startswith("f_"):
                    f.write("FD: %s %s\n" % (srg, name))
                    n += 1
    print("wrote %d entries to %s" % (n, out))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
