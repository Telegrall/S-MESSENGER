// Глобальные переменные
let socket;
let myId = null;
let myName = null;
let currentChatUser = null;
let peerConnection = null;
let localStream = null;
let isVideoCall = false;

// Элементы DOM
const loginScreen = document.getElementById('loginScreen');
const mainApp = document.getElementById('mainApp');
const usernameInput = document.getElementById('usernameInput');
const joinBtn = document.getElementById('joinBtn');
const usersList = document.getElementById('usersList');
const noChat = document.getElementById('noChat');
const chatArea = document.getElementById('chatArea');
const messagesContainer = document.getElementById('messagesContainer');
const messageInput = document.getElementById('messageInput');
const sendBtn = document.getElementById('sendBtn');
const chatUserName = document.getElementById('chatUserName');
const chatAvatar = document.getElementById('chatAvatar');
const callModal = document.getElementById('callModal');
const callUserName = document.getElementById('callUserName');
const callAvatarLarge = document.getElementById('callAvatarLarge');
const callStatus = document.getElementById('callStatus');
const audioCallBtn = document.getElementById('audioCallBtn');
const videoCallBtn = document.getElementById('videoCallBtn');
const endCallBtn = document.getElementById('endCallBtn');
const muteBtn = document.getElementById('muteBtn');
const speakerBtn = document.getElementById('speakerBtn');
const remoteVideo = document.getElementById('remoteVideo');
const localVideo = document.getElementById('localVideo');
const remoteAudio = document.getElementById('remoteAudio');
const videoContainer = document.getElementById('videoContainer');
const myAvatar = document.getElementById('myAvatar');
const myNameEl = document.getElementById('myName');

// Конфигурация WebRTC
const rtcConfig = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
    ]
};

// Подключение к серверу
function connectToServer(name) {
    myName = name;
    myNameEl.textContent = name;
    myAvatar.textContent = name.charAt(0).toUpperCase();

    const protocol = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
    socket = new WebSocket(protocol + window.location.host);

    socket.onopen = () => {
        console.log('Подключено к серверу');
        socket.send(JSON.stringify({ type: 'register', name: myName }));
    };

    socket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        handleMessage(data);
    };

    socket.onclose = () => {
        console.log('Отключено от сервера');
    };
}

// Обработка сообщений от сервера
function handleMessage(data) {
    switch (data.type) {
        case 'id':
            myId = data.clientId;
            break;

        case 'users':
            updateUsersList(data.users);
            break;

        case 'user-joined':
            if (data.userId !== myId) {
                addSystemMessage(`Пользователь ${data.name || data.userId} присоединился`);
            }
            break;

        case 'user-left':
            addSystemMessage('Пользователь отключился');
            break;

        case 'message':
            if (data.senderId === currentChatUser) {
                addMessage(data.text, 'incoming');
            }
            break;

        // WebRTC сигналы
        case 'offer':
            handleOffer(data);
            break;

        case 'answer':
            handleAnswer(data);
            break;

        case 'ice-candidate':
            handleIceCandidate(data);
            break;

        case 'call-ended':
            endCall();
            break;
    }
}

// Обновление списка пользователей
function updateUsersList(users) {
    usersList.innerHTML = '';
    users.forEach(userId => {
        if (userId !== myId) {
            const userEl = document.createElement('div');
            userEl.className = 'user-item';
            userEl.innerHTML = `
                <div class="avatar">${userId.charAt(0).toUpperCase()}</div>
                <div class="user-item-name">Пользователь</div>
                <div class="status-indicator online"></div>
            `;
            userEl.onclick = () => selectUser(userId);
            usersList.appendChild(userEl);
        }
    });
}

// Выбор пользователя для чата
function selectUser(userId) {
    currentChatUser = userId;
    noChat.style.display = 'none';
    chatArea.style.display = 'flex';
    chatUserName.textContent = 'Пользователь';
    chatAvatar.textContent = userId.charAt(0).toUpperCase();
    messagesContainer.innerHTML = '';
}

// Отправка сообщения
function sendMessage() {
    const text = messageInput.value.trim();
    if (text && currentChatUser && socket) {
        socket.send(JSON.stringify({
            type: 'message',
            text: text,
            targetId: currentChatUser
        }));
        addMessage(text, 'outgoing');
        messageInput.value = '';
    }
}

// Добавление сообщения в чат
function addMessage(text, type) {
    const messageEl = document.createElement('div');
    messageEl.className = `message ${type}`;
    const time = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    messageEl.innerHTML = `
        <div class="message-text">${escapeHtml(text)}</div>
        <div class="message-time">${time}</div>
    `;
    messagesContainer.appendChild(messageEl);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// Системное сообщение
function addSystemMessage(text) {
    const messageEl = document.createElement('div');
    messageEl.style.cssText = 'text-align: center; color: #64748b; font-size: 13px; padding: 8px;';
    messageEl.textContent = text;
    messagesContainer.appendChild(messageEl);
}

// Экранирование HTML
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// === ЗВОНКИ ===

// Начать звонок
async function startCall(isVideo) {
    if (!currentChatUser) return;

    isVideoCall = isVideo;
    callModal.style.display = 'flex';
    callUserName.textContent = 'Пользователь';
    callAvatarLarge.textContent = currentChatUser.charAt(0).toUpperCase();
    callStatus.textContent = 'Вызов...';

    try {
        const constraints = {
            audio: true,
            video: isVideo
        };

        localStream = await navigator.mediaDevices.getUserMedia(constraints);

        if (isVideo) {
            videoContainer.style.display = 'block';
            localVideo.srcObject = localStream;
        }

        peerConnection = new RTCPeerConnection(rtcConfig);

        localStream.getTracks().forEach(track => {
            peerConnection.addTrack(track, localStream);
        });

        peerConnection.ontrack = (event) => {
            if (isVideo) {
                remoteVideo.srcObject = event.streams[0];
            } else {
                remoteAudio.srcObject = event.streams[0];
            }
            callStatus.textContent = 'В разговоре';
        };

        peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                socket.send(JSON.stringify({
                    type: 'ice-candidate',
                    candidate: event.candidate,
                    targetId: currentChatUser
                }));
            }
        };

        const offer = await peerConnection.createOffer();
        await peerConnection.setLocalDescription(offer);

        socket.send(JSON.stringify({
            type: 'offer',
            offer: offer,
            targetId: currentChatUser,
            isVideo: isVideo
        }));

    } catch (error) {
        console.error('Ошибка доступа к медиа:', error);
        callStatus.textContent = 'Нет доступа к камере/микрофону';
        setTimeout(endCall, 2000);
    }
}

// Обработка входящего offer
async function handleOffer(data) {
    if (!peerConnection) {
        isVideoCall = data.isVideo;
        callModal.style.display = 'flex';
        callUserName.textContent = 'Входящий звонок';
        callStatus.textContent = 'Отвечаем...';

        if (isVideo) {
            videoContainer.style.display = 'block';
        }

        try {
            const constraints = {
                audio: true,
                video: isVideo
            };

            localStream = await navigator.mediaDevices.getUserMedia(constraints);

            if (isVideo) {
                localVideo.srcObject = localStream;
            }

            peerConnection = new RTCPeerConnection(rtcConfig);

            localStream.getTracks().forEach(track => {
                peerConnection.addTrack(track, localStream);
            });

            peerConnection.ontrack = (event) => {
                if (isVideo) {
                    remoteVideo.srcObject = event.streams[0];
                } else {
                    remoteAudio.srcObject = event.streams[0];
                }
                callStatus.textContent = 'В разговоре';
            };

            peerConnection.onicecandidate = (event) => {
                if (event.candidate) {
                    socket.send(JSON.stringify({
                        type: 'ice-candidate',
                        candidate: event.candidate,
                        targetId: data.senderId
                    }));
                }
            };

            await peerConnection.setRemoteDescription(new RTCSessionDescription(data.offer));

            const answer = await peerConnection.createAnswer();
            await peerConnection.setLocalDescription(answer);

            socket.send(JSON.stringify({
                type: 'answer',
                answer: answer,
                targetId: data.senderId
            }));

        } catch (error) {
            console.error('Ошибка ответа на звонок:', error);
            endCall();
        }
    }
}

// Обработка answer
async function handleAnswer(data) {
    if (peerConnection) {
        await peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
    }
}

// Обработка ICE кандидатов
async function handleIceCandidate(data) {
    if (peerConnection) {
        await peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
    }
}

// Завершить звонок
function endCall() {
    if (socket && currentChatUser) {
        socket.send(JSON.stringify({
            type: 'call-ended',
            targetId: currentChatUser
        }));
    }

    if (peerConnection) {
        peerConnection.close();
        peerConnection = null;
    }

    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
        localStream = null;
    }

    callModal.style.display = 'none';
    videoContainer.style.display = 'none';
    callStatus.textContent = 'Вызов...';
}

// === СОБЫТИЯ ===

joinBtn.addEventListener('click', () => {
    const name = usernameInput.value.trim();
    if (name) {
        loginScreen.style.display = 'none';
        mainApp.style.display = 'flex';
        connectToServer(name);
    }
});

usernameInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        joinBtn.click();
    }
});

sendBtn.addEventListener('click', sendMessage);

messageInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        sendMessage();
    }
});

audioCallBtn.addEventListener('click', () => startCall(false));
videoCallBtn.addEventListener('click', () => startCall(true));
endCallBtn.addEventListener('click', endCall);

muteBtn.addEventListener('click', () => {
    if (localStream) {
        const audioTrack = localStream.getAudioTracks()[0];
        if (audioTrack) {
            audioTrack.enabled = !audioTrack.enabled;
            muteBtn.style.opacity = audioTrack.enabled ? '1' : '0.5';
        }
    }
});
