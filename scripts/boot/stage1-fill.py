import sys, zlib, re
raw = open(sys.argv[1],'rb').read(); obj = open(sys.argv[2],'rb').read()
uuid, path, out = sys.argv[3], sys.argv[4], sys.argv[5]
assert re.fullmatch(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', uuid)
magic = b"AURORA-S1-CFG01\0"; bb = len(magic)+244
assert raw.endswith(b"STACKBOT") and raw.count(magic) == 1
i = raw.index(magic); o = i+len(magic); assert raw[o:o+4] == b"\1\0\0\0"
body = b"\1\0\0\0" + (0).to_bytes(4,'little') + uuid.encode() + b"\0"*4
enc = (";"+path).encode(); body += enc + b"\0"*(192-len(enc)); assert len(body) == 240
body += zlib.crc32(body).to_bytes(4,'little')
filled = raw[:i] + magic + body + raw[i+bb:]; assert len(filled) == len(raw)
assert obj.count(raw) == 1, "macho does not carry this raw image exactly once"
j = obj.index(raw); res = obj[:j] + filled + obj[j+len(raw):]
open(out,'wb').write(res); print("filled at raw offset", i, "in macho at", j, "len", len(res))
