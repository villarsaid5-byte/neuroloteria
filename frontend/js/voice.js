
export function speakCard(card) {
    if (!("speechSynthesis" in window)) {
        alert("Tu navegador no admite lectura por voz.");
        return;
    }

    window.speechSynthesis.cancel();

    const announcement = new SpeechSynthesisUtterance(
        `${card.name}. ${card.description}`
    );

    announcement.lang = "es-MX";
    announcement.rate = 0.9;
    announcement.pitch = 1;
    announcement.volume = 1;

    window.speechSynthesis.speak(announcement);
}
