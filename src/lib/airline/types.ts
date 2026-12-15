export type CabinClass = "economy" | "premium_economy" | "business" | "first";

export type TripType = "one_way" | "round_trip" | "multi_city";

export interface Airport {
  code: string;
  name: string;
  city: string;
  country: string;
  timezone?: string;
  /** Pre-normalized lowercase text used by airport autocomplete. */
  searchLabel?: string;
}

export interface Airline {
  id: string;
  name: string;
  code: string;
  /** Path under /public to the official logo asset, e.g. "/airlines/american-airlines.svg". */
  logoSrc: string;
  logoColor: string;
  rating: number;
  baggageAllowance: {
    carryOn: string;
    checked: string;
  };
  aircraftTypes: string[];
  cabins: CabinClass[];
  founded: number;
  hubAirport: string;
}

export interface FlightSegment {
  id: string;
  airline: Airline;
  flightNumber: string;
  originCode: string;
  destinationCode: string;
  departureTime: string; // ISO
  arrivalTime: string; // ISO
  durationMinutes: number;
  aircraft: string;
}

export interface Flight {
  /** Optional wording for the sample itinerary's route summary. */
  itineraryRouteLabel?: "Non-stop" | "1 stop" | "Layover";
  id: string;
  segments: FlightSegment[];
  stops: number;
  totalDurationMinutes: number;
  cabin: CabinClass;
  price: number;
  currency: string;
  availableSeats: number;
  refundable: boolean;
  baggageIncluded: string;
}

export interface PassengerCounts {
  adults: number;
  children: number;
  infants: number;
}

export interface FlightSearchParams {
  tripType: TripType;
  from: string;
  to: string;
  departureDate: string;
  returnDate?: string;
  multiCitySegments?: { from: string; to: string; date: string }[];
  passengers: PassengerCounts;
  cabin: CabinClass;
  preferredAirlineId?: string;
  customPrice?: number;
  customDepartureTime?: string;
  customArrivalTime?: string;
  customDurationMinutes?: number;
  returnDepartureTime?: string;
  returnArrivalTime?: string;
  returnDurationMinutes?: number;
}

export interface PassengerInfo {
  id: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  nationality: string;
  passportNumber: string;
  gender: "male" | "female" | "other";
  email: string;
  phone: string;
  type: "adult" | "child" | "infant";
}

export interface ExtrasSelection {
  extraBaggage: boolean;
  seatSelection: string | null;
  meal: string | null;
  travelInsurance: boolean;
  priorityBoarding: boolean;
}

export type BookingStatus =
  | "confirmed"
  | "checked_in"
  | "boarding"
  | "departed"
  | "completed"
  | "cancelled";

export interface Booking {
  demoTracking?: DemoFlightTracking | null;
  id: string;
  bookingReference: string;
  /** Opaque, unguessable secret paired with bookingReference to authorize QR verification access. */
  verificationToken: string;
  userId: string;
  flights: Flight[];
  passengers: PassengerInfo[];
  extras: ExtrasSelection;
  ticketPrice: number;
  totalPrice: number;
  currency: string;
  status: BookingStatus;
  createdAt: string;
  /** Server-maintained timestamp used to keep cached bookings from replacing newer records. */
  updatedAt?: string;
  rebookedAt?: string;
  seatAssignment: string | null;
  gate?: string;
  terminal?: string;
  boardingTime?: string;
}

export interface DemoFlightTracking {
  mode: "demo";
  source?: "manual" | "schedule";
  flightIndex: number;
  segmentIndex: number;
  legKey: string;
  status: "scheduled" | "boarding" | "in_air" | "landed" | "layover" | "delayed" | "cancelled";
  location: string;
  latitude: number | null;
  longitude: number | null;
  altitudeFeet: number | null;
  speedKnots: number | null;
  heading: number | null;
  progress: number;
  note: string;
  updatedAt: string;
}

export type BookingStatusSummary = Pick<Booking, "bookingReference" | "status" | "gate" | "terminal" | "boardingTime"> & {
  flights: Pick<Flight, "id" | "segments" | "stops" | "totalDurationMinutes" | "cabin" | "itineraryRouteLabel">[];
  demoTracking?: DemoFlightTracking | null;
  updatedAt?: string;
};

export interface RecentSearch {
  from: string;
  to: string;
  departureDate: string;
  cabin: CabinClass;
  tripType: TripType;
  preferredAirlineId?: string;
  customPrice?: number;
  customDepartureTime?: string;
  customArrivalTime?: string;
  customDurationMinutes?: number;
  returnDepartureTime?: string;
  returnArrivalTime?: string;
  returnDurationMinutes?: number;
  timestamp: number;
}
