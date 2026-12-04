import { createServer } from 'node:http';
import { Server, Room } from 'colyseus';
import { Client } from 'colyseus.js';

class TestRoom extends Room {
  onCreate() {
    this.onMessage('hi', (c, m) => c.send('yo', { got: m }));
  }
  onJoin(c) { c.send('hello', { id: c.sessionId }); }
}

const http = createServer((req, res) => { res.writeHead(200); res.end('ok'); });
const gameServer = new Server({ server: http });
gameServer.define('testroom', TestRoom);
await gameServer.listen(2599);
console.log('server up');
const client = new Client('http://localhost:2599');
const room = await client.joinOrCreate('testroom', { name: 'x' });
console.log('joined', room.roomId, 'state=', room.state);
room.onMessage('hello', (m) => console.log('hello msg', m));
room.onMessage('yo', (m) => { console.log('yo msg', m); process.exit(0); });
room.send('hi', { a: 1 });
setTimeout(() => { console.log('TIMEOUT'); process.exit(1); }, 4000);
