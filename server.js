const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Раздаём статические файлы (фронтенд)
app.use(express.static(path.join(__dirname, 'public')));

// Хранилище подключений
const clients = new Map();

wss.on('connection', (ws) => {
  const clientId = Math.random().toString(36).substring(7);
  clients.set(clientId, ws);
  
  console.log(`Клиент подключился: ${clientId}`);
  
  // Отправляем клиенту его ID
  ws.send(JSON.stringify({ type: 'id', clientId }));
  
  // Отправляем список всех онлайн пользователей
  const onlineUsers = Array.from(clients.keys());
  ws.send(JSON.stringify({ type: 'users', users: onlineUsers }));
  
  // Уведомляем других о новом пользователе
  wss.clients.forEach((client) => {
    if (client !== ws && client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify({ type: 'user-joined', userId: clientId }));
    }
  });

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      
      // Пересылаем WebRTC сигналы между пользователями
      if (data.type === 'offer' || data.type === 'answer' || data.type === 'ice-candidate') {
        const targetClient = clients.get(data.targetId);
        if (targetClient && targetClient.readyState === WebSocket.OPEN) {
          targetClient.send(JSON.stringify({
            ...data,
            senderId: clientId
          }));
        }
      }
      
      // Пересылаем текстовые сообщения
      if (data.type === 'message') {
        const targetClient = clients.get(data.targetId);
        if (targetClient && targetClient.readyState === WebSocket.OPEN) {
          targetClient.send(JSON.stringify({
            type: 'message',
            text: data.text,
            senderId: clientId,
            timestamp: Date.now()
          }));
        }
      }
    } catch (error) {
      console.error('Ошибка обработки сообщения:', error);
    }
  });

  ws.on('close', () => {
    clients.delete(clientId);
    console.log(`Клиент отключился: ${clientId}`);
    
    // Уведомляем других об отключении
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify({ type: 'user-left', userId: clientId }));
      }
    });
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Сервер запущен на порту ${PORT}`);
});
