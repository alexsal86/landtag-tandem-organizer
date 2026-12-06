export interface ReportedCalendarChange {
  /** Vom Büro gemeldete neue Startzeit (ISO). */
  newStartTime?: string;
  /** Vom Büro gemeldeter neuer Ort. */
  newLocation?: string;
  /** Freie Hinweise zum Termin. */
  notes: string[];
}

export const privateAppointmentFrequencies = ["once", "daily", "weekly", "biweekly", "monthly", "yearly"] as const;

export interface PrivateAppointmentDetails {
  id: string;
  title: string;
  description: string;
  location: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  frequency: typeof privateAppointmentFrequencies[number];
  repeatUntil: string | null;
}

export interface CalendarEvent {
  id: string;
  title: string;
  hasCollision?: boolean;
  privateAppointment?: true;
  privateDetails?: PrivateAppointmentDetails;
  description?: string;
  time: string;
  duration: string;
  date: Date;
  endTime?: Date;
  location?: string;
  attendees?: number;
  participants?: Array<{
    id: string;
    name: string;
    role: string;
  }>;
  type: "meeting" | "appointment" | "deadline" | "session" | "blocked" | "veranstaltung" | "vacation" | "vacation_request" | "birthday";
  priority: "low" | "medium" | "high";
  category_color?: string;
  is_all_day?: boolean;
  allDay?: boolean;
  category?: {
    color: string;
  };
  /** Bezeichnung der Terminkategorie aus appointment_categories (z. B. „Ausschuss“). */
  categoryLabel?: string;
  /** Fahrtzeit in Minuten aus appointments.travel_minutes (nur Vor-Ort-Termine). */
  travel_minutes?: number | null;
  /** Abfahrtspuffer in Minuten aus appointments.departure_buffer_minutes. */
  departure_buffer_minutes?: number | null;
  /** Verkehrsmittel aus appointments.travel_mode („car“ | „train“). */
  travel_mode?: string | null;
  _isExternal?: boolean;
  _isRecurring?: boolean;
  _originalId?: string;
  /** Zuletzt gemeldete Zeit-/Ortsänderung des Büros. */
  reportedChange?: ReportedCalendarChange;
  sourceScope?: "internal" | "external" | "system";
  sourceId?: string;
}

export const getEventTypeColor = (type: CalendarEvent["type"]) => {
  switch (type) {
    case "session":
      return "bg-primary text-primary-foreground";
    case "meeting":
      return "bg-government-blue text-white";
    case "appointment":
      return "bg-secondary text-secondary-foreground";
    case "deadline":
      return "bg-destructive text-destructive-foreground";
    case "blocked":
      return "bg-palette-orange text-white";
    case "vacation":
      return "bg-palette-green text-white";
    case "vacation_request":
      return "bg-palette-yellow text-black";
    case "veranstaltung":
      return "bg-palette-purple text-white";
    case "birthday":
      return "bg-palette-pink text-white";
    default:
      return "bg-muted text-muted-foreground";
  }
};

export const getPriorityIndicator = (priority: CalendarEvent["priority"]) => {
  switch (priority) {
    case "high":
      return "border-l-4 border-l-destructive";
    case "medium":
      return "border-l-4 border-l-government-gold";
    case "low":
      return "border-l-4 border-l-muted-foreground";
  }
};
