
import { cards } from "./cards.js";

export let players = [];
export let drawnCards = [];
export let currentCard = null;
export let gameFinished = false;

function shuffle(array) {
    const result = [...array];

    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }

    return result;
}

export function startGame(numberOfPlayers) {
    if (!Number.isInteger(numberOfPlayers) ||
        numberOfPlayers < 2 ||
        numberOfPlayers > 8) {
        throw new Error("El número de jugadores debe ser de 2 a 8.");
    }

    players = Array.from({ length: numberOfPlayers }, (_, index) => ({
        id: index + 1,
        name: `Jugador ${index + 1}`,
        board: shuffle(cards).slice(0, 16),
        marked: []
    }));

    drawnCards = [];
    currentCard = null;
    gameFinished = false;

    return players;
}

export function drawCard() {
    if (gameFinished) return null;

    const remainingCards = cards.filter(
        card => !drawnCards.some(drawn => drawn.id === card.id)
    );

    if (remainingCards.length === 0) {
        return null;
    }

    const selected = remainingCards[
        Math.floor(Math.random() * remainingCards.length)
    ];

    currentCard = selected;
    drawnCards.push(selected);

    return selected;
}

export function markCard(playerId, cardId) {
    if (gameFinished) return false;

    const player = players.find(p => p.id === playerId);

    if (!player) return false;

    const wasDrawn = drawnCards.some(card => card.id === cardId);
    const belongsToBoard = player.board.some(card => card.id === cardId);
    const alreadyMarked = player.marked.includes(cardId);

    if (!wasDrawn || !belongsToBoard || alreadyMarked) {
        return false;
    }

    player.marked.push(cardId);

    if (player.marked.length === 16) {
        gameFinished = true;
        return true;
    }

    return true;
}
