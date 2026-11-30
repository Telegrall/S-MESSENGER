const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static(path.join(__dirname, 'public')));

const clients = new Map(); // имя -> ws
const pending = new Map(); // имя -> [сообщения] (удаляются при доставке)

function send(ws, data) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}

function onlineList() { return Array.from(clients.keys()); }

wss.on('connection', (ws) => {
  let myName = null;

  ws.on('message', (raw) => {
    let data;
    try { data = JSON.parse(raw); } catch { return; }

    if (data.type === 'register') {
      myName = String(data.name || '').trim().slice(0, 24);
      if (!myName) return;
      const old = clients.get(myName);
      if (old && old !== ws) { try { old.close(); } catch (e) {} }
      clients.set(myName, ws);
      send(ws, { type: 'registered', name: myName, users: onlineList() });

      // Пользователь открыл мессенджер -> отдаём отложенные и УДАЛЯЕМ с сервера
      const queue = pending.get(myName);
      if (queue && queue.length) {
        queue.forEach(m => send(ws, m));
        pending.delete(myName);
      }

      wss.clients.forEach(c => {
        if (c !== ws) send(c, { type: 'presence', name: myName, online: true });
      });
      if (data.key) {
        wss.clients.forEach(c => {
          if (c !== ws) send(c, { type: 'pubkey', from: myName, key: data.key });
        });
      }
      return;
    }

    if (!myName) return;

    const relayTypes = ['message','ack','offer','answer','ice','call-end','decline','pubkey','pubkey-req'];
    if (relayTypes.includes(data.type)) {
      const target = clients.get(data.to);
      const packet = Object.assign({}, data, { from: myName });
      if (target) {
        send(target, packet);
        if (data.type === 'message') send(ws, { type: 'delivered', id: data.id, to: data.to });
      } else if (data.type === 'message') {
        if (!pending.has(data.to)) pending.set(data.to, []);
        pending.get(data.to).push(packet);
        send(ws, { type: 'queued', id: data.id, to: data.to });
      }
      return;
    }

    if (data.type === 'ping') send(ws, { type: 'pong' });
  });

  ws.on('close', () => {
    if (myName && clients.get(myName) === ws) {
      clients.delete(myName);
      wss.clients.forEach(c => send(c, { type: 'presence', name: myName, online: false }));
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Server running on port ' + PORT));
