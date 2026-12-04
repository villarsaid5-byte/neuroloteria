import { speakCard } from "./voice.js";

const socketServerUrl =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1"
        ? window.location.origin
        : "https://neuroloteria.onrender.com";

if (!window.io) {
    await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = `${socketServerUrl}/socket.io/socket.io.js`;
        script.onload = resolve;
        script.onerror = () => reject(new Error("No se pudo cargar Socket.IO."));
        document.head.appendChild(script);
    });
}

const socket = window.io(socketServerUrl, {
    transports: ["polling", "websocket"]
});
const playerNameInput = document.getElementById("player-name");
const roomCodeInput = document.getElementById("room-code-input");
const createRoomButton = document.getElementById("create-room");
const joinRoomButton = document.getElementById("join-room");
const startGameButton = document.getElementById("start-game");
const drawButton = document.getElementById("draw-card");
const repeatButton = document.getElementById("repeat-card");
const copyInviteButton = document.getElementById("copy-invite");
const leaveRoomButton = document.getElementById("leave-room");

const connectionStatus = document.getElementById("connection-status");
const roomPanel = document.getElementById("room-panel");
const roomCodeDisplay = document.getElementById("room-code");
const roomStatus = document.getElementById("room-status");
const playerList = document.getElementById("player-list");
const boardsContainer = document.getElementById("boards");
const currentCardContainer = document.getElementById("current-card");
const historyContainer = document.getElementById("history");
const message = document.getElementById("message");

let roomState = null;
let currentRoomCode = null;
let roomRequestInFlight = false;

const queryRoomCode = new URLSearchParams(window.location.search).get("room");
if (queryRoomCode) {
    roomCodeInput.value = queryRoomCode.toUpperCase();
}

playerNameInput.value = localStorage.getItem("neuro-loteria-player-name") || "";

function showMessage(text) {
    message.textContent = text;
}

function updateSetupControls() {
    const hasRoom = Boolean(roomState);
    createRoomButton.disabled = hasRoom || roomRequestInFlight || !socket.connected;
    joinRoomButton.disabled = hasRoom || roomRequestInFlight || !socket.connected;
    playerNameInput.disabled = hasRoom;
    roomCodeInput.disabled = hasRoom;
}

function renderBoards() {
    boardsContainer.innerHTML = "";

    if (!roomState?.self || roomState.status === "waiting") {
        const waitingText = document.createElement("p");
        waitingText.textContent = roomState
            ? "Tu tablero aparecerá cuando comience la partida."
            : "Únete a una sala para recibir tu tablero.";
        boardsContainer.appendChild(waitingText);
        return;
    }

    const section = document.createElement("section");
    section.className = "player-board";

    const title = document.createElement("h3");
    title.textContent = roomState.self.name;

    const grid = document.createElement("div");
    grid.className = "board-grid";

    roomState.self.board.forEach(card => {
        const button = document.createElement("button");
        button.className = "loteria-card";
        button.type = "button";
        button.disabled = roomState.status !== "playing";

        const emoji = document.createElement("span");
        emoji.textContent = card.emoji;

        const name = document.createElement("small");
        name.textContent = card.name;

        button.append(emoji, name);

        if (roomState.self.marked.includes(card.id)) {
            button.classList.add("marked");
            button.setAttribute("aria-pressed", "true");
            button.disabled = true;
        } else {
            button.setAttribute("aria-pressed", "false");
        }

        button.addEventListener("click", () => {
            socket.emit("mark-card", { cardId: card.id }, response => {
                if (!response?.ok) {
                    showMessage(response?.error || "No se pudo marcar la carta.");
                }
            });
        });

        grid.appendChild(button);
    });

    section.append(title, grid);
    boardsContainer.appendChild(section);
}

function renderCurrentCard() {
    currentCardContainer.innerHTML = "";

    if (!roomState?.currentCard) {
        const placeholder = document.createElement("span");
        placeholder.className = "placeholder";
        placeholder.textContent = "🎴";

        const text = document.createElement("p");
        text.textContent = roomState?.status === "waiting"
            ? "Esperando a que inicie la partida..."
            : "Esperando la primera carta...";

        currentCardContainer.append(placeholder, text);
        return;
    }

    const card = roomState.currentCard;
    const emoji = document.createElement("div");
    emoji.className = "card-emoji";
    emoji.textContent = card.emoji;

    const title = document.createElement("h2");
    title.textContent = card.name;

    const description = document.createElement("p");
    description.textContent = card.description;

    const category = document.createElement("strong");
    category.textContent = card.category;

    currentCardContainer.append(emoji, title, description, category);
}

function renderHistory() {
    historyContainer.innerHTML = "";

    (roomState?.drawnCards || []).forEach(card => {
        const item = document.createElement("span");
        item.textContent = `${card.emoji} ${card.name}`;
        historyContainer.appendChild(item);
    });
}

function renderRoom() {
    if (!roomState) {
        roomPanel.hidden = true;
        boardsContainer.innerHTML = "<p>Únete a una sala para recibir tu tablero.</p>";
        currentCardContainer.innerHTML =
            "<span class='placeholder'>🎴</span><p>Esperando una partida...</p>";
        historyContainer.innerHTML = "";
        document.getElementById("player-count").textContent = "0";
        document.getElementById("remaining").textContent = "24";
        startGameButton.hidden = true;
        drawButton.disabled = true;
        drawButton.hidden = true;
        repeatButton.disabled = true;
        repeatButton.hidden = true;
        updateSetupControls();
        return;
    }

    roomPanel.hidden = false;
    roomCodeDisplay.textContent = roomState.code;
    document.getElementById("player-count").textContent =
        roomState.players.length;
    document.getElementById("remaining").textContent = roomState.remaining;

    const connectedPlayers = roomState.players.filter(player => player.connected).length;
    const isWaiting = roomState.status === "waiting";
    const isPlaying = roomState.status === "playing";

    if (isWaiting) {
        roomStatus.textContent = roomState.isHost
            ? "Comparte el código. Se necesitan al menos 2 jugadores conectados."
            : "Esperando a que quien creó la sala inicie la partida.";
    } else if (isPlaying) {
        roomStatus.textContent = "Partida en curso. Marca en tu tablero las cartas anunciadas.";
    } else {
        roomStatus.textContent = `¡Lotería! ${roomState.winnerName} ganó la partida.`;
    }

    playerList.innerHTML = "";
    roomState.players.forEach(player => {
        const item = document.createElement("li");
        const hostLabel = player.isHost ? " · anfitrión" : "";
        const progress = isPlaying || roomState.status === "finished"
            ? ` · ${player.markedCount}/16`
            : "";
        item.textContent =
            `${player.name}${hostLabel}${progress} · ${player.connected ? "conectado" : "desconectado"}`;
        playerList.appendChild(item);
    });

    startGameButton.hidden = !roomState.isHost || !isWaiting;
    startGameButton.disabled = connectedPlayers < 2;
    drawButton.hidden = !roomState.isHost || !isPlaying;
    drawButton.disabled = !socket.connected || roomState.remaining === 0;
    repeatButton.hidden = !roomState.currentCard;
    repeatButton.disabled = !socket.connected;

    if (roomState.status === "finished") {
        showMessage(`¡LOTERÍA! ${roomState.winnerName} ha ganado la partida.`);
    }

    renderBoards();
    renderCurrentCard();
    renderHistory();
    updateSetupControls();
}

function saveRoomSession(code, playerToken) {
    currentRoomCode = code;
    localStorage.setItem("neuro-loteria-room", code);
    localStorage.setItem(`neuro-loteria-token-${code}`, playerToken);
    localStorage.setItem("neuro-loteria-player-name", playerNameInput.value.trim());
    roomCodeInput.value = code;
}

function showActionResult(response) {
    if (response && !response.ok) {
        showMessage(response.error || "No se pudo completar la acción.");
    }
}

createRoomButton.addEventListener("click", () => {
    if (roomRequestInFlight || roomState) return;
    const name = playerNameInput.value.trim();
    if (!name) {
        showMessage("Escribe tu nombre antes de crear una sala.");
        playerNameInput.focus();
        return;
    }

    roomRequestInFlight = true;
    updateSetupControls();
    socket.emit("create-room", { name }, response => {
        roomRequestInFlight = false;
        if (!response?.ok) {
            showActionResult(response);
            updateSetupControls();
            return;
        }

        saveRoomSession(response.code, response.playerToken);
        showMessage("Sala creada. Comparte el código para invitar a tus jugadores.");
    });
});

function joinRoom() {
    if (roomRequestInFlight || roomState) return;
    const name = playerNameInput.value.trim();
    const code = roomCodeInput.value.trim().toUpperCase();

    if (!name) {
        showMessage("Escribe tu nombre antes de unirte a una sala.");
        playerNameInput.focus();
        return;
    }

    if (!code) {
        showMessage("Escribe el código de la sala.");
        roomCodeInput.focus();
        return;
    }

    const playerToken = localStorage.getItem(`neuro-loteria-token-${code}`);
    roomRequestInFlight = true;
    updateSetupControls();
    socket.emit("join-room", { name, code, playerToken }, response => {
        roomRequestInFlight = false;
        if (!response?.ok) {
            showActionResult(response);
            updateSetupControls();
            return;
        }

        saveRoomSession(response.code, response.playerToken);
        showMessage("Te uniste a la sala.");
    });
}

joinRoomButton.addEventListener("click", joinRoom);
roomCodeInput.addEventListener("keydown", event => {
    if (event.key === "Enter") joinRoom();
});

startGameButton.addEventListener("click", () => {
    socket.emit("start-game", showActionResult);
});

drawButton.addEventListener("click", () => {
    socket.emit("draw-card", showActionResult);
});

repeatButton.addEventListener("click", () => {
    if (roomState?.currentCard) speakCard(roomState.currentCard);
});

copyInviteButton.addEventListener("click", async () => {
    const inviteUrl = new URL(window.location.href);
    inviteUrl.searchParams.set("room", currentRoomCode);

    try {
        await navigator.clipboard.writeText(inviteUrl.toString());
        showMessage("¡Enlace de invitación copiado!");
    } catch {
        showMessage(`Comparte el código ${currentRoomCode} para invitar a tus jugadores.`);
    }
});

leaveRoomButton.addEventListener("click", () => {
    const roomCode = currentRoomCode;
    socket.emit("leave-room", response => {
        if (!response?.ok) {
            showActionResult(response);
            return;
        }

        localStorage.removeItem(`neuro-loteria-token-${roomCode}`);
        if (localStorage.getItem("neuro-loteria-room") === roomCode) {
            localStorage.removeItem("neuro-loteria-room");
        }
        roomState = null;
        currentRoomCode = null;
        renderRoom();
        showMessage("Saliste de la sala. Puedes crear o unirte a otra partida.");
    });
});

socket.on("connect", () => {
    connectionStatus.textContent = "Conectado al servidor";
    updateSetupControls();

    const savedCode = currentRoomCode || localStorage.getItem("neuro-loteria-room");
    const savedToken = savedCode
        ? localStorage.getItem(`neuro-loteria-token-${savedCode}`)
        : null;

    if (savedCode && savedToken) {
        socket.emit("join-room", {
            code: savedCode,
            playerToken: savedToken,
            name: playerNameInput.value.trim() || "Jugador"
        }, response => {
            if (response?.ok) {
                currentRoomCode = response.code;
                roomCodeInput.value = response.code;
            } else {
                localStorage.removeItem(`neuro-loteria-token-${savedCode}`);
                localStorage.removeItem("neuro-loteria-room");
                roomState = null;
                currentRoomCode = null;
                renderRoom();
                showActionResult(response);
            }
        });
    }
});

socket.on("disconnect", () => {
    connectionStatus.textContent = "Conexión perdida. Intentando reconectar...";
    roomRequestInFlight = false;
    drawButton.disabled = true;
    repeatButton.disabled = true;
    updateSetupControls();
});

socket.on("room-state", state => {
    roomState = state;
    currentRoomCode = state.code;
    renderRoom();
});

socket.on("game-error", error => {
    showMessage(error);
});

renderRoom();
