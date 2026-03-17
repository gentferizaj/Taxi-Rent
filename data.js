const TAXIS_KEY = 'cityride_taxis';
const RESERVATIONS_KEY = 'cityride_reservations';
const EVENT_RESERVATIONS_KEY = 'cityride_event_reservations';
const HISTORY_KEY = 'cityride_history';
const CARS_KEY = 'cityride_cars';
const CARPOOL_KEY = 'cityride_carpool';
const CAR_BOOKINGS_KEY = 'cityride_car_bookings';

// Default fleet (pre-loaded on first run)
const DEFAULT_TAXIS = [
  { id: 'TX-001', driver: 'Carlos Mendez', status: 'available', location: 'Downtown Plaza', lat: 40.7128, lng: -74.0060, destination: null, etaMinutes: null },
  { id: 'TX-002', driver: 'Aisha Okonkwo', status: 'busy', location: 'Midtown East', lat: 40.7549, lng: -73.9840, destination: 'Central Park Hotel', etaMinutes: 8 },
  { id: 'TX-003', driver: 'James Hartley', status: 'available', location: 'South Station', lat: 40.6892, lng: -74.0445, destination: null, etaMinutes: null },
  { id: 'TX-004', driver: 'Lin Zhao', status: 'busy', location: 'North Bridge', lat: 40.7831, lng: -73.9712, destination: 'Airport Terminal 2', etaMinutes: 22 },
  { id: 'TX-005', driver: 'Diana Torres', status: 'available', location: 'Westside Mall', lat: 40.7282, lng: -74.0776, destination: null, etaMinutes: null },
];

const DEFAULT_CARS = [
  { id: 'C-001', owner: 'Besnik K.', make: 'VW', model: 'Golf 8', year: 2022, plate: '01-123-BK', color: 'Grey', pricePerHour: 15, rating: 4.8, location: 'Dardania', availableFrom: '08:00', availableTo: '20:00', img: 'https://images.unsplash.com/photo-1541899481282-d53bffe3c35d?w=400&q=80', description: 'Very clean car, economic drive, and perfect for city errands.' },
  { id: 'C-002', owner: 'Arta S.', make: 'Audi', model: 'A3', year: 2021, plate: '01-444-AS', color: 'White', pricePerHour: 18, rating: 4.9, location: 'Sunny Hill', availableFrom: '09:00', availableTo: '18:00', img: 'https://images.unsplash.com/photo-1606152424101-ad4e9bc360fb?w=400&q=80', description: 'Stylish and comfortable. Comes with premium sound system and sun-roof.' },
  { id: 'C-003', owner: 'Labinot G.', make: 'BMW', model: 'X5', year: 2023, plate: '01-777-LG', color: 'Black', pricePerHour: 35, rating: 5.0, location: 'Emshir', availableFrom: '07:00', availableTo: '23:00', img: 'https://images.unsplash.com/photo-1555215695-3004980ad54e?w=400&q=80', description: 'Luxury SUV for special occasions. Very powerful and safe.' },
];

const DEFAULT_CARPOOL = [
  { id: 'CP-001', driver: 'Driton P.', destination: 'Sunny Hill (Concert)', date: 'Saturday', time: '19:30', seats: 3, pricePerPerson: 5, car: 'Mercedes C-Class', plate: '01-888-DP', description: 'Going to the concert on Saturday. I have 3 free places!' },
  { id: 'CP-002', driver: 'Venera L.', destination: 'Airport', date: 'Sunday', time: '05:00', seats: 2, pricePerPerson: 10, car: 'Toyota Corolla', plate: '01-222-VL', description: 'Morning ride to the airport. Enough space for 2 suitcases.' },
];

const DataStore = {

  // ── TAXIS ────────────────────────────────────────────────────
  getTaxis() {
    try {
      const saved = localStorage.getItem(TAXIS_KEY);
      return saved ? JSON.parse(saved) : [...DEFAULT_TAXIS];
    } catch { return [...DEFAULT_TAXIS]; }
  },

  saveTaxis(taxis) {
    localStorage.setItem(TAXIS_KEY, JSON.stringify(taxis));
    window.dispatchEvent(new CustomEvent('taxisUpdated', { detail: taxis }));
  },

  getAvailableTaxis() {
    return this.getTaxis().filter(t => t.status === 'available');
  },

  addTaxi(taxi) {
    const taxis = this.getTaxis();
    taxis.push(taxi);
    this.saveTaxis(taxis);
    return taxi;
  },

  updateTaxi(id, updates) {
    const taxis = this.getTaxis();
    const idx = taxis.findIndex(t => t.id === id);
    if (idx === -1) return null;
    taxis[idx] = { ...taxis[idx], ...updates };
    this.saveTaxis(taxis);
    return taxis[idx];
  },

  removeTaxi(id) {
    const taxis = this.getTaxis().filter(t => t.id !== id);
    this.saveTaxis(taxis);
  },

  // ── PRIVATE CARS (DRIVE YOURSELF) ───────────────────────────
  getCars() {
    try {
      const saved = localStorage.getItem(CARS_KEY);
      return saved ? JSON.parse(saved) : [...DEFAULT_CARS];
    } catch { return [...DEFAULT_CARS]; }
  },

  saveCars(cars) {
    localStorage.setItem(CARS_KEY, JSON.stringify(cars));
    window.dispatchEvent(new CustomEvent('carsUpdated', { detail: cars }));
  },

  addCar(car) {
    const cars = this.getCars();
    car.id = car.id || 'C-' + Date.now();
    cars.push(car);
    this.saveCars(cars);
    return car;
  },

  removeCar(id) {
    const cars = this.getCars().filter(c => c.id !== id);
    this.saveCars(cars);
  },

  // ── CARPOOLING ──────────────────────────────────────────────
  getCarpools() {
    try {
      const saved = localStorage.getItem(CARPOOL_KEY);
      return saved ? JSON.parse(saved) : [...DEFAULT_CARPOOL];
    } catch { return [...DEFAULT_CARPOOL]; }
  },

  saveCarpools(pools) {
    localStorage.setItem(CARPOOL_KEY, JSON.stringify(pools));
    window.dispatchEvent(new CustomEvent('carpoolsUpdated', { detail: pools }));
  },

  addCarpool(pool) {
    const pools = this.getCarpools();
    pool.id = pool.id || 'CP-' + Date.now();
    pools.push(pool);
    this.saveCarpools(pools);
    return pool;
  },

  removeCarpool(id) {
    const pools = this.getCarpools().filter(p => p.id !== id);
    this.saveCarpools(pools);
  },

  // ── BOOKINGS (Universal) ────────────────────────────────────
  getReservations() {
    try {
      const saved = localStorage.getItem(RESERVATIONS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  },

  saveReservations(res) {
    localStorage.setItem(RESERVATIONS_KEY, JSON.stringify(res));
    window.dispatchEvent(new CustomEvent('reservationsUpdated', { detail: res }));
  },

  addReservation(reservation) {
    const existing = this.getReservations();
    const newRes = {
      id: reservation.id || ('RES-' + Date.now()),
      timestamp: new Date().toISOString(),
      status: 'pending',
      ...reservation,
    };
    const updated = [...existing, newRes];
    this.saveReservations(updated);

    // Auto-update taxi status if it's a taxi ride
    if (newRes.type === 'taxi' && newRes.taxiId) {
      this.updateTaxi(newRes.taxiId, { status: 'busy' });
    }
    return newRes;
  },

  getEventReservations() {
    try {
      const saved = localStorage.getItem(EVENT_RESERVATIONS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  },

  saveEventReservations(res) {
    localStorage.setItem(EVENT_RESERVATIONS_KEY, JSON.stringify(res));
    window.dispatchEvent(new CustomEvent('eventReservationsUpdated', { detail: res }));
  },

  addEventReservation(reservation) {
    const existing = this.getEventReservations();
    const newRes = { id: 'EVT-' + Date.now(), timestamp: new Date().toISOString(), status: 'pending', ...reservation };
    this.saveEventReservations([...existing, newRes]);
    return newRes;
  },

  // ── UTILITIES ────────────────────────────────────────────────
  findNearestTaxi(userLocation) {
    const taxis = this.getAvailableTaxis();
    if (taxis.length > 0) {
      return { taxi: taxis[Math.floor(Math.random() * taxis.length)], type: 'available', eta: Math.floor(Math.random() * 8) + 2 };
    }
    return null;
  },

  init() {
    const DATA_VERSION = '2';
    const storedVersion = localStorage.getItem('cityride_data_version');

    if (storedVersion !== DATA_VERSION) {
      // New schema version → reseed all defaults
      this.saveTaxis([...DEFAULT_TAXIS]);
      this.saveCars([...DEFAULT_CARS]);
      this.saveCarpools([...DEFAULT_CARPOOL]);
      // Keep existing reservations/bookings, just reset fleet & cars
      localStorage.setItem('cityride_data_version', DATA_VERSION);
      console.log('[DataStore] Data reseeded to v' + DATA_VERSION);
    } else {
      // Normal init: only seed if completely missing
      if (!localStorage.getItem(TAXIS_KEY)) this.saveTaxis([...DEFAULT_TAXIS]);
      if (!localStorage.getItem(CARS_KEY)) this.saveCars([...DEFAULT_CARS]);
      if (!localStorage.getItem(CARPOOL_KEY)) this.saveCarpools([...DEFAULT_CARPOOL]);
    }
  },
};

DataStore.init();
