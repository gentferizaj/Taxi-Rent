/* ============================================
   WEATHER.JS - OpenWeather Integration
   ============================================ */

const WEATHER_API_KEY = '5f8849646b1070f6109961726a97f96b'; // Placeholder - normally move to server
const CITY = 'Prishtina';

async function initWeather() {
    const container = document.getElementById('weatherWidget');
    if (!container) return;

    try {
        const response = await fetch(`https://api.openweathermap.org/data/2.5/weather?q=${CITY}&units=metric&appid=${WEATHER_API_KEY}`);
        if (!response.ok) throw new Error('Weather API error');
        const data = await response.json();
        renderWeather(data);
    } catch (error) {
        console.warn('[Weather] API failed, using fallback:', error.message);

        // Dynamic fallback based on current time
        const hour = new Date().getHours();
        const isNight = hour < 6 || hour > 19;

        const mockData = {
            main: { temp: 12 },
            weather: [{
                main: 'Clear',
                description: 'clear sky',
                icon: isNight ? '01n' : '01d'
            }],
            dt: Math.floor(Date.now() / 1000)
        };
        renderWeather(mockData);
    }
}

function renderWeather(data) {
    const container = document.getElementById('weatherWidget');
    const temp = Math.round(data.main.temp);
    const condition = data.weather[0].main.toLowerCase();
    const desc = data.weather[0].description;
    const isNight = data.weather[0].icon.includes('n');

    // Icons mapping
    const icons = {
        clear: isNight ? '🌙' : '☀️',
        clouds: '☁️',
        rain: '🌧️',
        drizzle: '🌦️',
        thunderstorm: '⛈️',
        snow: '❄️',
        mist: '🌫️',
        fog: '🌫️'
    };

    // Creative demand messages
    let demandMessage = "Quick pickups available now";
    if (condition.includes('rain') || condition.includes('drizzle')) {
        demandMessage = "Rain in Prishtina - More taxis on standby! 🌧️";
    } else if (condition.includes('snow')) {
        demandMessage = "Snowy roads? We've got 4x4 Taxis ❄️";
    } else if (temp > 30) {
        demandMessage = "Beat the heat with AC-equipped rides! 🌡️";
    } else if (isNight) {
        demandMessage = "Night service active - Safe rides home 🌙";
    } else if (temp < 5) {
        demandMessage = "It's chilly! Stay warm in a CityRide 🧣";
    }

    const icon = icons[condition] || (isNight ? '🌙' : '☀️');
    const dayNightText = isNight ? 'Night' : 'Day';

    container.innerHTML = `
        <div class="weather-city">${CITY} · ${dayNightText}</div>
        <div class="weather-header">
            <div class="weather-temp">${temp}°C</div>
            <div class="weather-icon">${icon}</div>
        </div>
        <div class="weather-info">${desc.charAt(0).toUpperCase() + desc.slice(1)}</div>
        <div class="weather-demand">${demandMessage}</div>
    `;
}

// Initial load
document.addEventListener('DOMContentLoaded', initWeather);

// Refresh every 15 minutes
setInterval(initWeather, 15 * 60 * 1000);
