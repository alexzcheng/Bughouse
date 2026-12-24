"""Just enough of RFC 6455 to serve browsers: text frames, fragmentation,
ping/pong and close, over an asyncio stream."""
import asyncio
import base64
import hashlib
import struct

GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
MAX_MESSAGE = 16 * 1024
MAX_BACKLOG = 200


class Closed(Exception):
    pass


def accept_key(key):
    return base64.b64encode(hashlib.sha1((key + GUID).encode()).digest()).decode()


class WebSocket:
    def __init__(self, reader, writer):
        self.reader, self.writer = reader, writer
        self.out = asyncio.Queue()
        self.closed = False
        self.sender = asyncio.create_task(self._send_loop())

    # -- sending: a queue per client, so one slow phone never stalls a room --
    def send(self, text):
        self._put(0x1, text.encode())

    def ping(self):
        self._put(0x9, b"")

    def _put(self, op, data):
        if self.closed:
            return
        if self.out.qsize() > MAX_BACKLOG:
            self.abort()
            return
        n = len(data)
        head = bytes([0x80 | op])
        if n < 126:
            head += bytes([n])
        elif n < 65536:
            head += b"\x7e" + struct.pack(">H", n)
        else:
            head += b"\x7f" + struct.pack(">Q", n)
        self.out.put_nowait(head + data)

    async def _send_loop(self):
        try:
            while True:
                self.writer.write(await self.out.get())
                await self.writer.drain()
        except (ConnectionError, OSError):
            self.abort()

    def abort(self):
        self.closed = True
        self.writer.close()

    async def close(self):
        """Flush what is queued, say goodbye, hang up."""
        if not self.closed:
            self._put(0x8, struct.pack(">H", 1000))
            for _ in range(20):
                if self.out.empty():
                    break
                await asyncio.sleep(0.02)
        self.sender.cancel()
        self.abort()

    # -- receiving ---------------------------------------------------------
    async def recv(self):
        """Next text message; raises Closed when the peer is gone."""
        parts, size = [], 0
        try:
            while True:
                b0, b1 = await self.reader.readexactly(2)
                fin, op, n = b0 & 0x80, b0 & 0x0F, b1 & 0x7F
                if n == 126:
                    n = struct.unpack(">H", await self.reader.readexactly(2))[0]
                elif n == 127:
                    n = struct.unpack(">Q", await self.reader.readexactly(8))[0]
                size += n
                if not b1 & 0x80 or b0 & 0x70 or size > MAX_MESSAGE:
                    raise Closed
                mask = await self.reader.readexactly(4)
                raw = await self.reader.readexactly(n)
                data = bytes(c ^ mask[i & 3] for i, c in enumerate(raw))
                if op == 0x8:
                    raise Closed
                if op == 0x9:
                    self._put(0xA, data)
                    size -= n
                elif op == 0xA:
                    size -= n
                elif op in (0x0, 0x1):
                    parts.append(data)
                    if fin:
                        return b"".join(parts).decode("utf-8")
                else:
                    raise Closed
        except (asyncio.IncompleteReadError, ConnectionError, OSError, UnicodeDecodeError):
            raise Closed
