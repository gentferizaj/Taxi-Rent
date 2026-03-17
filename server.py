"""
CityRide AI Backend Server
Run: python server.py
Requires: pip install flask flask-cors requests
"""

from flask import Flask, request, jsonify
from flask_cors import CORS
import requests
import re
import math
import os

app = Flask(__name__)
CORS(app)

# ── OPTIONAL: Set your Google Maps API key here or via environment ──────────
GOOGLE_MAPS_API_KEY = os.environ.get('GOOGLE_MAPS_API_KEY', '')


# ═══════════════════════════════════════════════════════════════
#  GEO UTILITIES
# ═══════════════════════════════════════════════════════════════

def haversine_km(lat1, lon1, lat2, lon2):
    """Straight-line distance in km between two lat/lng points."""
    R = 6371
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


def geocode_address(address):
    """
    Returns (lat, lng) for a given address string.
    Tries Google Maps first if API key set, otherwise Nominatim (free).
    Adds 'Prishtina, Kosovo' bias to help local results.
    """
    bias = ", Prishtina, Kosovo"
    search_query = address if "prishtina" in address.lower() else address + bias

    if GOOGLE_MAPS_API_KEY:
        try:
            r = requests.get(
                'https://maps.googleapis.com/maps/api/geocode/json',
                params={'address': search_query, 'key': GOOGLE_MAPS_API_KEY},
                timeout=5
            )
            data = r.json()
            if data.get('status') == 'OK':
                loc = data['results'][0]['geometry']['location']
                return loc['lat'], loc['lng']
        except Exception:
            pass

    try:
        r = requests.get(
            'https://nominatim.openstreetmap.org/search',
            params={'q': search_query, 'format': 'json', 'limit': 1},
            headers={'User-Agent': 'CityRideTaxi/2.0 contact@cityride.com'},
            timeout=6
        )
        results = r.json()
        if results:
            return float(results[0]['lat']), float(results[0]['lon'])
    except Exception:
        pass

    return None, None


def google_maps_eta_minutes(origin_lat, origin_lng, dest_lat, dest_lng):
    if GOOGLE_MAPS_API_KEY:
        try:
            r = requests.get(
                'https://maps.googleapis.com/maps/api/distancematrix/json',
                params={
                    'origins': f'{origin_lat},{origin_lng}',
                    'destinations': f'{dest_lat},{dest_lng}',
                    'mode': 'driving',
                    'key': GOOGLE_MAPS_API_KEY,
                },
                timeout=5
            )
            data = r.json()
            row = data['rows'][0]['elements'][0]
            if row['status'] == 'OK':
                return round(row['duration']['value'] / 60)
        except Exception:
            pass
    km = haversine_km(origin_lat, origin_lng, dest_lat, dest_lng)
    return max(2, round(km / 30 * 60))


def location_fuzzy_score(user_location, taxi_location):
    u_words = set(re.sub(r'[^a-z0-9 ]', '', user_location.lower()).split())
    t_words = set(re.sub(r'[^a-z0-9 ]', '', taxi_location.lower()).split())
    if not u_words: return 0
    overlap = u_words & t_words
    return len(overlap) / len(u_words)


def find_best_taxi(user_location, taxis):
    if not taxis: return None, None
    user_lat, user_lng = geocode_address(user_location)
    use_geo = user_lat is not None
    scored_available = []
    scored_busy = []

    for taxi in taxis:
        taxi_lat = taxi.get('lat') or 42.6629
        taxi_lng = taxi.get('lng') or 21.1655
        if use_geo:
            dist_km = haversine_km(user_lat, user_lng, taxi_lat, taxi_lng)
            score = -dist_km
        else:
            score = location_fuzzy_score(user_location, taxi.get('location', ''))
            dist_km = None
        if taxi.get('status') == 'available':
            scored_available.append((score, dist_km, taxi))
        else:
            scored_busy.append((score, dist_km, taxi))

    scored_available.sort(reverse=True, key=lambda x: x[0])
    scored_busy.sort(reverse=True, key=lambda x: x[0])

    if scored_available:
        score, dist_km, taxi = scored_available[0]
        taxi_lat = taxi.get('lat') or 42.6629
        taxi_lng = taxi.get('lng') or 21.1655
        eta = google_maps_eta_minutes(taxi_lat, taxi_lng, user_lat, user_lng) if use_geo else 5
        map_url = (f"https://www.google.com/maps/dir/?api=1&origin={taxi_lat},{taxi_lng}&destination={requests.utils.quote(user_location)}") if use_geo else f"https://www.google.com/maps/search/?api=1&query={requests.utils.quote(taxi.get('location', ''))}"
        
        # Ensure dist_km is treated as a float for rounding
        dist_val = float(dist_km) if dist_km is not None else 0.0
        rounded_dist = round(dist_val, 1)
        
        return taxi, {'type': 'available', 'eta_minutes': eta, 'distance_km': rounded_dist, 'map_url': map_url, 'geo_used': use_geo}

    if scored_busy:
        score, dist_km, taxi = scored_busy[0]
        dist_val = float(dist_km) if dist_km is not None else 0.0
        rounded_dist = round(dist_val, 1)
        return taxi, {'type': 'busy', 'eta_minutes': taxi.get('etaMinutes') or 10, 'distance_km': rounded_dist, 'map_url': None, 'geo_used': use_geo}
    return None, None


# ═══════════════════════════════════════════════════════════════
#  MESSAGE PARSING HELPERS
# ═══════════════════════════════════════════════════════════════

def extract_phone(text):
    cleaned = re.sub(r'[\s\-\.\(\)]', '', text)
    m = re.search(r'(\+?[\d]{7,15})', cleaned)
    return m.group(1) if m else None

AFFIRMATIVES = re.compile(r'\b(yes|yeah|yep|sure|ok|okay|yup|confirm|go ahead|please|do it|reserve|book|great|perfect|absolutely|definitely|of course|sounds good|let\'s go|deal)\b')
NEGATIVES = re.compile(r'\b(no|nope|nah|cancel|decline|don\'t|not|never|skip|stop|thanks but|no thanks|not now|maybe later|forget it|nevermind)\b')
def is_affirmative(text): return bool(AFFIRMATIVES.search(text.lower()))
def is_negative(text): return bool(NEGATIVES.search(text.lower()))
GREETING_TRIGGERS = re.compile(r'\b(hi|hello|hey|good morning|good evening|good afternoon|howdy)\b')
TAXI_TRIGGERS = re.compile(r'\b(taxi|cab|ride|book|reserve|pick me up|pickup|transport|car)\b')


# ═══════════════════════════════════════════════════════════════
#  MAIN CHAT STATE MACHINE
# ═══════════════════════════════════════════════════════════════

# ═══════════════════════════════════════════════════════════════
#  MAIN CHAT STATE MACHINE
# ═══════════════════════════════════════════════════════════════

def process_chat(message, state, taxis):
    step      = state.get('step', 'greeting')
    flow      = state.get('flow', 'unknown')
    msg_lc    = message.lower().strip()
    
    # ── GLOBAL COMMANDS ──────────────────────────────────────────
    if "start over" in msg_lc or "restart" in msg_lc:
        return {'response': "Sure! How can I help? Book a **Taxi** or an **Event**?", 'new_state': {'step': 'greeting'}}

    # ── GREETING / INTENT ───────────────────────────────────────
    if step == 'greeting':
        is_event = "event" in msg_lc or "wedding" in msg_lc or "party" in msg_lc or "corporate" in msg_lc
        is_taxi = TAXI_TRIGGERS.search(msg_lc)
        phone = extract_phone(message)
        
        # Determine if address is present
        clean_text = re.sub(r'\+?[\d]{7,15}', '', msg_lc) # remove phone
        clean_text = re.sub(r'\b(taxi|cab|ride|book|reserve|pick me up|pickup|transport|car|hi|hello|hey|the|at|to)\b', '', clean_text, flags=re.IGNORECASE).strip()
        has_address = len(clean_text) > 5

        if is_event:
            return {
                'response': "Planning an event? 📅 I can help! What's your **First and Last Name**?",
                'new_state': {'step': 'event_name', 'flow': 'event'}
            }
        
        if is_taxi or phone or has_address:
            # CASE 1: Both in one message
            if phone and has_address:
                taxi, info = find_best_taxi(clean_text, taxis)
                if taxi and info:
                    dist = info.get('distance_km', 0.1)
                    eta = info.get('eta_minutes', 5)
                    return {
                        'response': f"Found a taxi! 🚖\n\n🟢 **Taxi {taxi.get('id')}** is **{dist} km** away.\nETA: **~{eta} minutes**.\n\nConfirm with **'Yes'** to book it:",
                        'new_state': {
                            'step': 'confirm', 'flow': 'taxi', 'phone': phone, 
                            'location': clean_text, 'candidate': taxi, 'candidate_info': info
                        }
                    }
                return {
                    'response': "I couldn't find a taxi near that location. 😔 Please check the address or call us.",
                    'new_state': {'step': 'greeting'}
                }

            # CASE 2: Only phone or only intent
            if phone:
                return {
                    'response': f"Got it: **{phone}** 📞\nNow, where should the taxi pick you up?",
                    'new_state': {'step': 'ask_location', 'flow': 'taxi', 'phone': phone}
                }
            
            # CASE 3: Only address
            if has_address:
                return {
                    'response': "Noted! 📍 Now, what's your **Phone Number**?",
                    'new_state': {'step': 'ask_phone', 'flow': 'taxi', 'location': clean_text}
                }

            # CASE 4: Only intent
            return {
                'response': "Perfect! 🚖 Please provide your **Phone Number** first:",
                'new_state': {'step': 'ask_phone', 'flow': 'taxi'}
            }

        if GREETING_TRIGGERS.search(msg_lc):
            return {
                'response': "Hello! 👋 I'm **Max**. I can book a **Taxi** or an **Event** reservation.\nWhich do you need?",
                'new_state': {'step': 'greeting'}
            }
        
        return {
            'response': "I can help with **Taxi** or **Event** bookings. Which one should we do?",
            'new_state': {'step': 'greeting'}
        }

    # ── TAXI FLOW ──────────────────────────────────────────────
    if flow == 'taxi':
        if step == 'ask_phone':
            phone = extract_phone(message)
            if phone:
                saved_loc = state.get('location')
                if saved_loc:
                    # We have both now!
                    taxi, info = find_best_taxi(saved_loc, taxis)
                    if taxi and info:
                        dist = info.get('distance_km', 0.1)
                        eta = info.get('eta_minutes', 5)
                        return {
                            'response': f"Got it! 🚖\n\n🟢 **Taxi {taxi.get('id')}** is **{dist} km** away (~{eta} min).\n\nShall I book it? Reply **'Yes'** to confirm:",
                            'new_state': {
                                'step': 'confirm', 'flow': 'taxi', 'phone': phone, 
                                'location': saved_loc, 'candidate': taxi, 'candidate_info': info
                            }
                        }
                    return {'response': f"Got it: **{phone}** 📞\nI couldn't find a taxi at your saved location. Please provide a new address:", 'new_state': {'step': 'ask_location', 'flow': 'taxi', 'phone': phone}}
                return {
                    'response': f"Perfect: **{phone}** 📞\nNow, where is the pickup location?",
                    'new_state': {'step': 'ask_location', 'flow': 'taxi', 'phone': phone}
                }
            return {'response': "Please enter a valid phone number (e.g. +30 69...) :", 'new_state': state}

        if step == 'ask_location':
            loc = message.strip()
            if len(loc) < 3:
                return {'response': "Please provide a specific address.", 'new_state': state}
            
            taxi, info = find_best_taxi(loc, taxis)
            if not taxi or not info:
                return {'response': "No taxis nearby. 😔 Call us at **+1 (555) 123-4567**.", 'new_state': {'step': 'greeting'}}
            
            dist = info.get('distance_km', 0.1)
            eta = info.get('eta_minutes', 5)
            return {
                'response': f"Found one! 🚖\n\n🟢 **Taxi {taxi.get('id')}** is **{dist} km** away.\nEstimated arrival: **~{eta} minutes**.\n\nReply **'Yes'** to confirm booking:",
                'new_state': {
                    'step': 'confirm', 'flow': 'taxi', 'phone': state.get('phone'), 
                    'location': loc, 'candidate': taxi, 'candidate_info': info
                }
            }

        if step == 'confirm':
            # STRICT CONFIRMATION RULE: must be "Yes" (or affirmative)
            if msg_lc == "yes" or is_affirmative(msg_lc):
                candidate = state.get('candidate')
                if not candidate: return {'response': "Error: Lost taxi info.", 'new_state': {'step': 'greeting'}}
                
                res_data = {
                    'taxiId': candidate.get('id'),
                    'taxiDriver': candidate.get('driver'),
                    'phone': state.get('phone'),
                    'pickup': state.get('location'),
                    'source': 'AI Agent'
                }
                bid = f"TX-{abs(hash(str(state.get('phone'))+str(state.get('location')))) % 10000:04d}"
                return {
                    'response': f"✅ **Confirmed!** ID: `{bid}`. Driver {candidate.get('driver')} is on the way! 🌟",
                    'new_state': {'step': 'done'},
                    'reservation': res_data
                }
            
            # Anything other than Yes -> do not send
            return {'response': "Reservation cancelled. 🛑 Anything else I can do?", 'new_state': {'step': 'greeting'}}

    # ── EVENT FLOW ─────────────────────────────────────────────
    if flow == 'event':
        if step == 'event_name':
            if len(msg_lc.split()) < 2:
                return {'response': "Please provide both your **First and Last Name**:", 'new_state': state}
            names = message.strip().split()
            first, last = names[0], " ".join(names[1:])
            return {
                'response': f"Nice to meet you, {first}! 👋\n\nWhat is the **date** of your event?",
                'new_state': {'step': 'event_date', 'flow': 'event', 'first_name': first, 'last_name': last}
            }

        if step == 'event_date':
            # Basic date detection (very fuzzy for now)
            if len(message.strip()) < 5:
                return {'response': "Please tell me the date (e.g., 'Next Saturday' or 'June 15th'):", 'new_state': state}
            return {
                'response': "Got it! 📅 And where is the **destination** of the event?",
                'new_state': {**state, 'step': 'event_dest', 'date': message.strip()}
            }

        if step == 'event_dest':
            if len(message.strip()) < 3:
                return {'response': "Please provide a destination address:", 'new_state': state}
            return {
                'response': "Almost done! 📍 Finally, what's your **Phone Number** so our event manager can contact you?",
                'new_state': {**state, 'step': 'event_phone', 'destination': message.strip()}
            }

        if step == 'event_phone':
            phone = extract_phone(message)
            first_name = state.get('first_name', 'Guest')
            last_name = state.get('last_name', '')
            event_date = state.get('date', 'TBD')
            event_dest = state.get('destination', 'TBD')
            
            if phone:
                summary = (
                    f"Great! Here is your event request summary:\n\n"
                    f"👤 **Name:** {first_name} {last_name}\n"
                    f"📅 **Date:** {event_date}\n"
                    f"📍 **Destination:** {event_dest}\n"
                    f"📞 **Phone:** {phone}\n\n"
                    "Are you sure you want to send this reservation request?"
                )
                return {
                    'response': summary,
                    'new_state': {**state, 'step': 'event_confirm', 'phone': phone}
                }
            return {'response': "I couldn't catch that phone number. Please try again:", 'new_state': state}

        if step == 'event_confirm':
            if is_affirmative(msg_lc):
                res_data = {
                    'firstName': state.get('first_name'),
                    'lastName': state.get('last_name'),
                    'phone': state.get('phone'),
                    'date': state.get('date'),
                    'destination': state.get('destination'),
                    'type': 'event',
                    'source': 'AI Agent'
                }
                return {
                    'response': "✨ **Request Sent!** Our event manager will call you shortly to finalize details. Thank you!",
                    'new_state': {'step': 'done'},
                    'reservation': res_data,
                    'event': True
                }
            if is_negative(msg_lc):
                return {'response': "Okay, I've discarded the request. Want to try something else?", 'new_state': {'step': 'greeting'}}
            return {'response': "Please reply **Yes** to send the request or **No** to cancel.", 'new_state': state}

    return {'response': "I didn't quite get that. Would you like to book a **Taxi** or an **Event**?", 'new_state': {'step': 'greeting'}}


@app.route('/api/chat', methods=['POST'])
def chat():
    body = request.get_json(force=True) or {}
    message = body.get('message', '').strip()
    state = body.get('state', {})
    taxis = body.get('taxis', [])
    if not message: return jsonify({'error': 'No message provided'}), 400
    result = process_chat(message, state, taxis)
    return jsonify(result)

@app.route('/api/health', methods=['GET'])
def health():
    return jsonify({ 'status': 'ok', 'geocoding': 'Google Maps' if GOOGLE_MAPS_API_KEY else 'OpenStreetMap (Nominatim)', 'google_maps_key': bool(GOOGLE_MAPS_API_KEY) })

if __name__ == '__main__':
    app.run(port=5001, debug=False)
