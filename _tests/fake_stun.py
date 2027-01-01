"""Pretend STUN servers on this computer, for _tests/nat-type-test.html?fake

Each port plays one part. All of them answer with made-up addresses from the test ranges.
  3481  answers 192.0.2.10 and the port the request came from   (a router that keeps one port)
  3482  the same, so 3481 + 3482 = "same port"
  3483  answers 192.0.2.10 and a different port                 (a strict router)
  3484  answers 198.51.100.7 and the port the request came from (more than one public address)
  3485  never answers
Run:  py _tests/fake_stun.py   (Ctrl+C stops it)
"""
import socket, struct, threading

MAGIC = 0x2112A442


def reply(request, ip, port):
    xport = port ^ (MAGIC >> 16)
    xip = struct.unpack("!I", socket.inet_aton(ip))[0] ^ MAGIC
    attr = struct.pack("!HHBBHI", 0x0020, 8, 0, 1, xport, xip)
    return struct.pack("!HHI", 0x0101, len(attr), MAGIC) + request[8:20] + attr


def serve(listen, answer):
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.bind(("127.0.0.1", listen))
    while True:
        try:
            data, who = s.recvfrom(2048)
        except ConnectionResetError:      # Windows reports a closed browser socket this way
            continue
        if len(data) >= 20 and data[:2] == b"\x00\x01" and answer:
            s.sendto(reply(data, *answer(who[1])), who)


PARTS = {
    3481: lambda p: ("192.0.2.10", p),
    3482: lambda p: ("192.0.2.10", p),
    3483: lambda p: ("192.0.2.10", p + 1 if p < 65535 else 1024),
    3484: lambda p: ("198.51.100.7", p),
    3485: None,
}

if __name__ == "__main__":
    for listen, answer in PARTS.items():
        threading.Thread(target=serve, args=(listen, answer), daemon=True).start()
    print("fake STUN servers on 127.0.0.1:", *PARTS, flush=True)
    threading.Event().wait()
