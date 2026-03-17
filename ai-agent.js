/* =========================================
   AI-AGENT.JS v2 – Powered by Python Backend
   Falls back to local mode if server is down
   ========================================= */

const AI_SERVER = 'http://localhost:5001';
let serverOnline = false;

// Check server health once on load
async function checkServer() {
    try {
        const r = await fetch(`${AI_SERVER}/api/health`, { signal: AbortSignal.timeout(2500) });
        if (r.ok) {
            const data = await r.json();
            serverOnline = true;
            console.log(`[Max AI] Backend online — geocoding: ${data.geocoding}`);
        }
    } catch {
        serverOnline = false;
        console.warn('[Max AI] Backend offline — using local fallback mode.');
    }
}
checkServer();

/* ───────────────────────────────────────────────────────────
   LOCAL FALLBACK (used when Python server is not running)
   ─────────────────────────────────────────────────────────── */
const LocalAI = (function () {
    let state = { step: 'greeting', type: null, phone: null, location: null, candidate: null, candidateInfo: null };

    function greet() {
        return "Hi! 👋 I'm **Max**, your CityRide assistant. I can help you with:\n\n1. 🚖 **Taxi / Ride** (Get a driver)\n2. 🚗 **Car Rental** (Drive yourself)\n3. 👥 **Carpools** (Join a ride to an event)\n\nWhat are you looking for today?";
    }

    function respond(msg) {
        const lc = msg.trim().toLowerCase();

        if (state.step === 'greeting') {
            if (/\b(taxi|ride|driver|cab|get a driver)\b/.test(lc)) {
                state.type = 'taxi';
                state.step = 'ask_phone';
                return "Great! Let's get you a taxi 🚖\n\nPlease enter your **Phone Number**:";
            }
            if (/\b(rent|car|drive|personal|vehicle|drive yourself)\b/.test(lc)) {
                state.type = 'car';
                state.step = 'show_options';
                return "Sure! We have local cars available for hourly rental. 🚗\n\nWould you like to see the **available cars** or **carpool events**?";
            }
            if (/\b(pool|share|event|concert|Saturday)\b/.test(lc)) {
                state.type = 'pool';
                state.step = 'show_options';
                return "Looking for a carpool? 👥 We have shared rides available for major events.\n\nType **'list'** to see upcoming trips!";
            }
            if (/\b(yes|yeah|sure|ok|hi|hello|hey|help)\b/.test(lc)) return greet();
            if (/\b(no|nope|nah)\b/.test(lc)) return "No problem! Have a wonderful day! 😊";
            return "I'm not sure I understand. I can help with **Taxis**, **Car Rentals**, or **Carpools**. Which would you like?";
        }

        if (state.step === 'show_options') {
            if (/\b(car|rent|available)\b/.test(lc)) {
                const cars = DataStore.getCars().slice(0, 3);
                let list = "Here are some available cars: 🚗\n\n";
                cars.forEach(c => list += `• **${c.make} ${c.model}** - €${c.pricePerHour}/hr (at ${c.location})\n`);
                list += "\nWould you like to book one? Visit the [Drive Page](drive.html) for full details!";
                state.step = 'greeting';
                return list;
            }
            if (/\b(pool|list|trip|event)\b/.test(lc)) {
                const pools = DataStore.getCarpools();
                let list = "Upcoming Carpools: 👥\n\n";
                pools.forEach(p => list += `• **${p.destination}** - ${p.time} (€${p.pricePerPerson}/seat)\n`);
                list += "\nYou can join these on our [Carpool Page](drive.html?tab=pool)!";
                state.step = 'greeting';
                return list;
            }
            state.step = 'greeting';
            return greet();
        }

        if (state.step === 'ask_phone') {
            const phone = extractPhone(msg);
            if (phone) {
                state.phone = phone;
                state.step = 'ask_location';
                return `Perfect! Noted: **${phone}** 📞\n\nNow, please enter your **Pickup Location**:`;
            }
            return "I couldn't recognize that phone number. Please enter a valid phone number:";
        }

        if (state.step === 'ask_location') {
            if (msg.trim().length < 4) return "Please provide a more specific location.";
            state.location = msg.trim();
            const result = DataStore.findNearestTaxi(state.location);
            if (!result) {
                state.step = 'greeting';
                return "Sorry, no taxis available right now. Please call us at 📞 **+383 44 123 456**.";
            }
            state.candidate = result.taxi;
            state.candidateInfo = result;
            state.step = 'confirm';
            const t = result.taxi;
            return `Found a match! 🎉\n\n🚖 **Taxi ${t.id}** is ~${result.eta} min away.\n**Driver:** ${t.driver}\n**Pickup:** ${state.location}\n\nShall I **confirm** this ride? (Yes / No)`;
        }

        if (state.step === 'confirm') {
            if (/\b(yes|yeah|sure|ok|confirm|go|please|book)\b/.test(lc)) {
                const res = DataStore.addReservation({
                    taxiId: state.candidate.id, taxiDriver: state.candidate.driver,
                    phone: state.phone, pickup: state.location, source: 'AI Agent'
                });
                state = { step: 'greeting', phone: null, location: null, candidate: null, candidateInfo: null };
                return `✅ **Ride Confirmed!**\n\n📋 **ID:** ${res.id}\n🚖 **Taxi:** ${state.candidate.id}\n🌟 Your driver is on the way!`;
            }
            state = { step: 'greeting', phone: null, location: null, candidate: null, candidateInfo: null };
            return "No problem! Let me know if you need anything else. 😊";
        }

        state = { step: 'greeting', phone: null, location: null, candidate: null, candidateInfo: null };
        return greet();
    }

    function extractPhone(text) {
        const m = text.replace(/[\s\-\.\(\)]/g, '').match(/(\+?[\d]{7,15})/);
        return m ? m[1] : null;
    }

    function reset() {
        state = { step: 'greeting', phone: null, location: null, candidate: null, candidateInfo: null };
    }

    return { greet, respond, reset };
})();


/* ───────────────────────────────────────────────────────────
   PYTHON BACKEND CALLER
   ─────────────────────────────────────────────────────────── */
async function callPythonAI(message, agentState) {
    const taxis = DataStore.getTaxis();
    const resp = await fetch(`${AI_SERVER}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, state: agentState, taxis }),
        signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) throw new Error('Server error ' + resp.status);
    return await resp.json();
}


/* ───────────────────────────────────────────────────────────
   UI CONTROLLER
   ─────────────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.getElementById('aiChatToggle');
    const widget = document.getElementById('aiChatWidget');
    const messages = document.getElementById('aiMessages');
    const input = document.getElementById('aiInput');
    const sendBtn = document.getElementById('aiSendBtn');

    if (!toggle || !widget) return;

    let isOpen = false;
    let hasGreeted = false;

    // Persistent server-side conversation state
    let agentState = { step: 'greeting' };

    /* ── Open / Close ─────────────────────────────────────── */
    function openChat() {
        isOpen = true;
        widget.classList.add('open');
        toggle.classList.add('open');
        if (!hasGreeted) {
            hasGreeted = true;
            if (messages.children.length === 0) {
                const lang = localStorage.getItem('preferredLang') || 'en';
                const greeting = serverOnline
                    ? (lang === 'sq'
                        ? "Përshëndetje! 👋 Unë jam **Max**, AI i CityRide.\n\nMund të gjej taksinë më të afërt për ju. A dëshironi të gjej një taksi?"
                        : "Hi! 👋 I'm **Max**, the CityRide AI — powered by smart location matching.\n\nI can find the nearest available taxi based on your exact address. Would you like me to find you a taxi?")
                    : (lang === 'sq'
                        ? "Përshëndetje! 👋 Unë jam **Max**, asistenti AI i CityRide.\n\n*(Shënim: Serveri AI është offline — po punoj në modalitet bazë)*\n\nA dëshironi të gjej një taksi?"
                        : "Hi! 👋 I'm **Max**, the CityRide AI assistant.\n\n*(Note: AI server is offline — running in basic mode)*\n\nWould you like me to find you a taxi?");
                appendMessage('bot', greeting);

                if (serverOnline) {
                    updateServerBadge(true);
                }
            }
        }
        setTimeout(() => input.focus(), 300);
    }

    function closeChat() {
        isOpen = false;
        widget.classList.remove('open');
        toggle.classList.remove('open');
    }

    toggle.addEventListener('click', () => isOpen ? closeChat() : openChat());

    /* ── Render a message ─────────────────────────────────── */
    function appendMessage(type, text) {
        const el = document.createElement('div');
        el.className = `ai-msg ${type}`;
        el.innerHTML = parseMarkdown(text);
        messages.appendChild(el);
        messages.scrollTop = messages.scrollHeight;
        return el;
    }

    /* ── Typing indicator ─────────────────────────────────── */
    function showTyping() {
        const el = document.createElement('div');
        el.className = 'ai-msg typing';
        el.id = 'typingIndicator';
        el.innerHTML = `<div class="typing-dots"><span></span><span></span><span></span></div>`;
        messages.appendChild(el);
        messages.scrollTop = messages.scrollHeight;
    }
    function hideTyping() {
        const el = document.getElementById('typingIndicator');
        if (el) el.remove();
    }

    /* ── Send a message ───────────────────────────────────── */
    async function handleSend() {
        const text = input.value.trim();
        if (!text) return;

        input.value = '';
        input.disabled = true;
        sendBtn.disabled = true;
        appendMessage('user', text);
        showTyping();

        let responseText = '';
        let reservation = null;

        if (serverOnline) {
            try {
                const result = await callPythonAI(text, agentState);
                agentState = result.new_state || { step: 'greeting' };
                responseText = result.response || '(no response)';
                reservation = result.reservation || null;

                if (reservation) {
                    if (result.event) {
                        DataStore.addEventReservation(reservation);
                    } else {
                        DataStore.addReservation(reservation);
                    }
                }
            } catch (err) {
                serverOnline = false;
                updateServerBadge(false);
                responseText = LocalAI.respond(text);
            }
        } else {
            await new Promise(r => setTimeout(r, 600 + Math.random() * 500));
            responseText = LocalAI.respond(text);
        }

        hideTyping();
        appendMessage('bot', responseText);
        input.disabled = false;
        sendBtn.disabled = false;
        input.focus();
    }

    sendBtn.addEventListener('click', handleSend);
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
    });

    /* ── Server status badge on chat header ───────────────── */
    function updateServerBadge(online) {
        const p = document.querySelector('.ai-chat-header-info p');
        if (!p) return;
        if (online) {
            p.innerHTML = '● Online · Smart location AI';
            p.style.color = 'rgba(0,0,0,0.65)';
        } else {
            p.innerHTML = '● Basic mode (server offline)';
            p.style.color = 'rgba(0,0,0,0.45)';
        }
    }
});


/* ───────────────────────────────────────────────────────────
   MARKDOWN PARSER (light)
   ─────────────────────────────────────────────────────────── */
function parseMarkdown(text) {
    return text
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/`([^`]+)`/g, '<code style="background:rgba(255,255,255,0.12);padding:1px 6px;border-radius:4px;font-size:12px">$1</code>')
        .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g,
            '<a href="$2" target="_blank" style="color:var(--yellow);text-decoration:underline;">$1</a>')
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g,
            '<a href="$2" style="color:var(--yellow);text-decoration:underline;">$1</a>')
        .replace(/\n/g, '<br/>');
}
