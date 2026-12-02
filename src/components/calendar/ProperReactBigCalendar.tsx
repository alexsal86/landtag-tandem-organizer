import React, { useMemo, useCallback, useEffect, useRef } from 'react';
import { debugConsole } from '@/utils/debugConsole';
import { Calendar, dateFnsLocalizer, Views, type View, type EventProps } from 'react-big-calendar';
import * as dragAndDropModule from 'react-big-calendar/lib/addons/dragAndDrop';
import { resolveCjsDefault } from '@/lib/cjsInterop';
import { format, parse, startOfWeek, getDay, isSameDay } from 'date-fns';
import type { Locale } from 'date-fns';
import { de } from 'date-fns/locale';
import 'react-big-calendar/lib/css/react-big-calendar.css';
import 'react-big-calendar/lib/addons/dragAndDrop/styles.css';
import { CalendarEventAdapter, type RBCEvent } from './CalendarEventAdapter';
import { shiftEndWithStart } from '@/features/appointments/change-alerts/changeModel';
import type { CalendarEvent } from './types';

interface CalendarEventViewModel extends RBCEvent {
  resource: CalendarEvent;
}

const toCalendarEventViewModel = (event: RBCEvent): CalendarEventViewModel | null => {
  const resource = event.resource;
  if (!resource || typeof resource !== 'object') {
    return null;
  }

  return event as CalendarEventViewModel;
};

/* ── Compact month event component ── */
const MonthEvent = ({ event }: { event: RBCEvent }) => {
  const rbcEvent = event;
  const resource = toCalendarEventViewModel(event)?.resource;
  const reportedStart = resource?.reportedChange?.newStartTime ? new Date(resource.reportedChange.newStartTime) : null;
  const timeStr = rbcEvent.allDay ? '' : format(rbcEvent.start, 'HH:mm', { locale: de });

  return (
    <div className="flex items-center gap-1 truncate text-[0.65rem] leading-tight">
      {timeStr && (
        <span className="font-semibold opacity-90">
          {reportedStart ? (
            <>
              <span className="line-through opacity-70">{timeStr}</span>{' '}
              <span>{format(reportedStart, 'HH:mm', { locale: de })}</span>
            </>
          ) : timeStr}
        </span>
      )}
      {toCalendarEventViewModel(event)?.resource.hasCollision && <span className="rounded bg-destructive text-white px-1 font-bold" title="Terminkollision – Details für Lösungen öffnen" aria-label="Terminkollision">⚠</span>}
      <span className="truncate">{rbcEvent.title}</span>
    </div>
  );
};

/* ── Week/Day/Agenda event component with reported office changes ── */
const TimeGridEvent = ({ event, title }: EventProps<RBCEvent>) => {
  const resource = toCalendarEventViewModel(event)?.resource;
  const reported = resource?.reportedChange;
  const reportedStart = reported?.newStartTime ? new Date(reported.newStartTime) : null;
  const reportedEndIso = reportedStart && resource
    ? shiftEndWithStart(resource.date.toISOString(), resource.endTime?.toISOString(), reportedStart.toISOString())
    : null;
  const reportedEnd = reportedEndIso ? new Date(reportedEndIso) : null;
  const reportedLocation = reported?.newLocation?.trim() || null;
  const text = title ?? resource?.title ?? '';

  if (event.allDay) {
    return <div className="rbc-event-content">{text}</div>;
  }

  const start = event.start as Date;
  const endLabel = reportedEnd
    ? (isSameDay(reportedStart!, reportedEnd) ? format(reportedEnd, 'HH:mm', { locale: de }) : format(reportedEnd, 'd.MM. HH:mm', { locale: de }))
    : null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-0.5 overflow-hidden">
      {reportedStart && (
        <div className="rbc-event-label">
          <span className="inline-flex flex-wrap items-baseline gap-1">
            <span className="line-through opacity-70">{format(start, 'HH:mm', { locale: de })}</span>
            <span className="font-semibold">{format(reportedStart, 'HH:mm', { locale: de })}</span>
            {endLabel && <><span aria-hidden="true">–</span><span>{endLabel}</span></>}
          </span>
        </div>
      )}
      <div className="rbc-event-content">{text}</div>
      {reportedLocation && (
        <div className="truncate text-[0.65rem] leading-tight opacity-90">
          <span className="line-through">{resource?.location}</span>{' '}
          <span className="font-semibold">{reportedLocation}</span>
        </div>
      )}
    </div>
  );
};

interface ProperReactBigCalendarProps {
  events: CalendarEvent[];
  focusEventId?: string;
  onEventSelect?: (event: CalendarEvent) => void;
  onEventDrop?: (event: CalendarEvent, start: Date, end: Date) => void;
  onEventResize?: (event: CalendarEvent, start: Date, end: Date) => void;
  onSelectSlot?: (slotInfo: { start: Date; end: Date; slots: Date[] }) => void;
  view?: string;
  date?: Date;
  onNavigate?: (date: Date) => void;
  onView?: (view: string) => void;
}

// Set up date-fns localizer with German locale
const locales = { 'de': de };
const localizer = dateFnsLocalizer({
  format: (date: Date, formatStr: string, options?: { locale?: Locale }) =>
    format(date, formatStr, { ...options, locale: de }),
  parse: (dateStr: string, formatStr: string, backupDate: Date) =>
    parse(dateStr, formatStr, backupDate, { locale: de }),
  startOfWeek: () => startOfWeek(new Date(), { locale: de }),
  getDay,
  locales,
});

// Create DnD Calendar with drag and drop support.
// The add-on ships only as CommonJS; depending on how Vite pre-bundles it the
// default export can arrive wrapped once or twice, so unwrap it defensively.
const withDragAndDrop = resolveCjsDefault<typeof dragAndDropModule.default>(dragAndDropModule);
const DnDCalendar = withDragAndDrop(Calendar);

const WeekHeader = ({ date }: { date: Date }) => {
  const isToday = isSameDay(date, new Date());
  const weekdayLabel = format(date, 'EEE', { locale: de }).replace(/\.$/, '').toUpperCase();

  return (
    <div className="rbc-custom-week-header">
      <span className="rbc-custom-weekday">{weekdayLabel}</span>
      <span className={isToday ? 'rbc-custom-day rbc-custom-day--today' : 'rbc-custom-day'}>
        {format(date, 'd', { locale: de })}
      </span>
    </div>
  );
};

// German messages for React Big Calendar
const messages = {
  allDay: 'Ganztägig',
  previous: 'Zurück',
  next: 'Weiter',
  today: 'Heute',
  month: 'Monat',
  week: 'Woche',
  day: 'Tag',
  agenda: 'Agenda',
  date: 'Datum',
  time: 'Zeit',
  event: 'Termin',
  noEventsInRange: 'Keine Termine in diesem Zeitraum.',
  showMore: (total: number) => `+ ${total} weitere`
};

// German date formats using date-fns tokens
const formats = {
  monthHeaderFormat: 'MMMM yyyy',
  dayHeaderFormat: 'EEEE, dd. MMMM yyyy',
  dayRangeHeaderFormat: ({ start, end }: { start: Date; end: Date }) =>
    `${format(start, 'dd. MMM', { locale: de })} – ${format(end, 'dd. MMM yyyy', { locale: de })}`,
  timeGutterFormat: 'HH:mm',
  eventTimeRangeFormat: ({ start, end }: { start: Date; end: Date }) =>
    `${format(start, 'HH:mm', { locale: de })} – ${format(end, 'HH:mm', { locale: de })}`,
  dayFormat: 'dd',
  dateFormat: 'dd',
  weekdayFormat: 'EEEE',
  agendaHeaderFormat: ({ start, end }: { start: Date; end: Date }) =>
    `${format(start, 'dd. MMMM', { locale: de })} – ${format(end, 'dd. MMMM yyyy', { locale: de })}`,
  agendaDateFormat: 'EEEE, dd. MMMM',
  agendaTimeFormat: 'HH:mm',
  agendaTimeRangeFormat: ({ start, end }: { start: Date; end: Date }) =>
    `${format(start, 'HH:mm', { locale: de })} – ${format(end, 'HH:mm', { locale: de })}`,
  selectRangeFormat: ({ start, end }: { start: Date; end: Date }) =>
    `${format(start, 'dd. MMM', { locale: de })} – ${format(end, 'dd. MMM', { locale: de })}`
};

const ProperReactBigCalendar: React.FC<ProperReactBigCalendarProps> = ({
  events,
  focusEventId,
  date,
  view,
  onNavigate,
  onView,
  onEventSelect,
  onSelectSlot,
  onEventDrop,
  onEventResize
}) => {
  const calendarContainerRef = useRef<HTMLDivElement>(null);
  const initialScrollTimeRef = useRef(new Date());


  // No locale setup needed - date-fns localizer handles it

  // Convert events to RBC format using the adapter
  const rbcEvents = useMemo(() => {
    debugConsole.log('🔄 REACT BIG CALENDAR - Processing events:', { 
      eventsProvided: !!events, 
      eventsCount: events?.length || 0,
      eventsData: events?.filter(event => !event.privateAppointment).slice(0, 2)
    });
    
    if (!events || events.length === 0) {
      debugConsole.log('❌ REACT BIG CALENDAR - No events provided!');
      return [];
    }

    debugConsole.log('🔄 REACT BIG CALENDAR - Converting events to RBC format...');
    const convertedEvents = CalendarEventAdapter.toRBCEvents(events);
    debugConsole.log('🔄 REACT BIG CALENDAR - Converted events:', { 
      originalCount: events.length, 
      convertedCount: convertedEvents.length,
      convertedEvents: convertedEvents.filter(event => !toCalendarEventViewModel(event)?.resource.privateAppointment).slice(0, 2)
    });
    
    // Validate converted events
    const validEvents = convertedEvents.filter(event => {
      const isValid = event && event.start && event.end && event.title;
      if (!isValid) {
        debugConsole.warn('❌ REACT BIG CALENDAR - Invalid event found:', event);
      }
      return isValid;
    });

    debugConsole.log(`✅ REACT BIG CALENDAR - Final result: ${validEvents.length} valid events out of ${convertedEvents.length} total`);
    debugConsole.log('✅ REACT BIG CALENDAR - Sample events for rendering:', validEvents.filter(event => !toCalendarEventViewModel(event)?.resource.privateAppointment).slice(0, 3).map(e => ({
      id: e.id,
      title: e.title,
      start: e.start?.toISOString(),
      end: e.end?.toISOString(),
      allDay: e.allDay
    })));
    
    return validEvents;
  }, [events]);

  const overlappingEventIds = useMemo(() => {
    const overlappingIds = new Set<string>();

    for (let i = 0; i < rbcEvents.length; i += 1) {
      const currentEvent = rbcEvents[i];

      for (let j = i + 1; j < rbcEvents.length; j += 1) {
        const comparisonEvent = rbcEvents[j];
        const hasOverlap = currentEvent.start < comparisonEvent.end && comparisonEvent.start < currentEvent.end;

        if (!hasOverlap) {
          continue;
        }

        overlappingIds.add(String(currentEvent.id));
        overlappingIds.add(String(comparisonEvent.id));
      }
    }

    return overlappingIds;
  }, [rbcEvents]);

  // Event prop getter for custom styling with Grünen-CI colors
  const eventPropGetter = useCallback((event: RBCEvent) => {
    const viewModel = toCalendarEventViewModel(event);
    const originalEvent = viewModel?.resource;
    let className = '';
    const style: React.CSSProperties = {
      transition: 'all 0.2s ease',
    };

    // Color coding by type – all colors must have good contrast with white text
    const categoryColors: Record<string, string> = {
      'session': 'hsl(var(--primary))',
      'meeting': 'hsl(var(--chart-2))',
      'appointment': 'hsl(var(--chart-3))',
      'deadline': 'hsl(var(--destructive))',
      'blocked': 'hsl(var(--chart-4))',
      'veranstaltung': 'hsl(var(--chart-5))',
      'vacation': 'hsl(var(--chart-3))',
      'vacation_request': 'hsl(var(--chart-4))',
      'birthday': 'hsl(var(--primary))',
      'default': 'hsl(var(--primary))'
    };

    // Use category_color from external calendars when available, otherwise fall back to type mapping
    const bgColor = originalEvent?.category_color
      ? originalEvent.category_color
      : (categoryColors[originalEvent?.type || 'default'] || categoryColors.default);
    const hasOverlap = overlappingEventIds.has(String(event.id));
    
    style.backgroundColor = bgColor;
    style.background = bgColor;
    style.border = hasOverlap ? '1px solid white' : 'none';
    style.color = 'white';

    if (originalEvent?.type) {
      className = `event-${originalEvent.type}`;
    }

    if (!event.allDay && originalEvent?.reportedChange?.newStartTime) {
      className += ' event-reported-time';
    }

    if (originalEvent?.privateAppointment) {
      style.background = 'hsl(var(--muted))';
      style.backgroundColor = 'hsl(var(--muted))';
      style.color = 'hsl(var(--foreground))';
      style.border = '1px solid hsl(var(--muted-foreground) / 0.65)';
    }

    // Pending appointment requests: pale, dashed placeholder
    if (String(event.id).startsWith('blocked-request-')) {
      style.background = 'hsl(var(--muted))';
      style.backgroundColor = 'hsl(var(--muted))';
      style.color = 'hsl(var(--muted-foreground))';
      style.border = '1.5px dashed hsl(var(--muted-foreground) / 0.6)';
      style.opacity = 0.85;
      className = `${className} event-request`.trim();
      return { className, style };
    }

    if (event.id === focusEventId) {
      className += ' calendar-focused-event';
      style.outline = '2px solid hsl(var(--ring))';
      style.outlineOffset = '-2px';
    }

    if (originalEvent?.priority === 'high') {
      style.fontWeight = 'bold';
      style.boxShadow = '0 2px 8px rgba(0,0,0,0.2)';
    }

    return { 
      className, 
      style 
    };
  }, [focusEventId, overlappingEventIds]);

  // Day prop getter for today highlighting
  const dayPropGetter = useCallback((date: Date) => {
    const isToday = isSameDay(date, new Date());
    return {
      className: isToday ? 'rbc-today' : '',
      style: {}
    };
  }, []);

  // Handle event selection
  const handleSelectEvent = useCallback((rbcEvent: RBCEvent) => {
    const originalEvent = toCalendarEventViewModel(rbcEvent)?.resource;
    if (originalEvent && onEventSelect) {
      onEventSelect(originalEvent);
    }
  }, [onEventSelect]);

  // Handle slot selection for creating new events
  const handleSelectSlot = useCallback((slotInfo: { start: Date; end: Date; slots: Date[] }) => {
    if (onSelectSlot) {
      onSelectSlot(slotInfo);
    }
  }, [onSelectSlot]);

  // Handle event drop (drag and drop)
  const handleEventDrop = useCallback(({ event, start, end }: { event: RBCEvent; start: Date; end: Date }) => {
    const originalEvent = toCalendarEventViewModel(event)?.resource;
    if (originalEvent && onEventDrop) {
      onEventDrop(originalEvent, start, end);
    }
  }, [onEventDrop]);

  // Handle event resize
  const handleEventResize = useCallback(({ event, start, end }: { event: RBCEvent; start: Date; end: Date }) => {
    const originalEvent = toCalendarEventViewModel(event)?.resource;
    if (originalEvent && onEventResize) {
      onEventResize(originalEvent, start, end);
    }
  }, [onEventResize]);

  useEffect(() => {
    if (view !== Views.DAY && view !== Views.WEEK) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      const calendarContainer = calendarContainerRef.current;
      if (!calendarContainer) {
        return;
      }

      if (focusEventId) {
        calendarContainer.querySelector('.calendar-focused-event')?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
        return;
      }

      const currentTimeIndicator = calendarContainer.querySelector('.rbc-current-time-indicator') as HTMLElement | null;
      const timeContent = calendarContainer.querySelector('.rbc-time-content') as HTMLElement | null;

      if (!currentTimeIndicator || !timeContent) {
        return;
      }

      const targetTop = Math.max(currentTimeIndicator.offsetTop - (timeContent.clientHeight * 0.35), 0);
      timeContent.scrollTo({ top: targetTop, behavior: 'smooth' });
    }, 150);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [date, view, focusEventId]);

  useEffect(() => {
    if (view !== Views.DAY && view !== Views.WEEK) {
      return;
    }

    const calendarContainer = calendarContainerRef.current;
    if (!calendarContainer) {
      return;
    }

    const timeContent = calendarContainer.querySelector('.rbc-time-content') as HTMLElement | null;
    const timeGutter = timeContent?.querySelector('.rbc-time-gutter') as HTMLElement | null;

    if (!timeContent || !timeGutter) {
      return;
    }

    const firstDayColumn = timeContent.querySelector('.rbc-day-slot.rbc-time-column');
    if (!firstDayColumn) {
      return;
    }

    const existingSingleSpacer = timeContent.querySelector(':scope > .rbc-time-gutter-spacer') as HTMLElement | null;
    if (existingSingleSpacer) {
      existingSingleSpacer.remove();
    }

    let spacerColumn = timeContent.querySelector(':scope > .rbc-time-gutter-spacer-column') as HTMLElement | null;
    if (!spacerColumn) {
      spacerColumn = document.createElement('div');
      spacerColumn.className = 'rbc-time-gutter-spacer-column';
      spacerColumn.setAttribute('aria-hidden', 'true');
      timeContent.insertBefore(spacerColumn, firstDayColumn);
    }

    const slotGroups = firstDayColumn.querySelectorAll(':scope > .rbc-timeslot-group');
    const spacerCount = slotGroups.length;
    const existingSpacerGroups = spacerColumn.querySelectorAll(':scope > .rbc-time-gutter-spacer');

    if (existingSpacerGroups.length !== spacerCount) {
      spacerColumn.replaceChildren();

      for (let index = 0; index < spacerCount; index += 1) {
        const spacer = document.createElement('div');
        spacer.className = 'rbc-timeslot-group rbc-time-gutter-spacer';
        spacerColumn.appendChild(spacer);
      }
    }
  }, [date, view]);

  return (
    <div ref={calendarContainerRef} className="h-full min-h-0 w-full bg-background">
      <DnDCalendar
        localizer={localizer}
        events={rbcEvents}
        startAccessor={(event: RBCEvent) => event.start}
        endAccessor={(event: RBCEvent) => event.end}
        titleAccessor={(event: RBCEvent) => event.title}
        allDayAccessor={(event: RBCEvent) => event.allDay || false}
        resourceAccessor={(event: RBCEvent) => event.resource}
        view={view as View}
        date={date}
        onNavigate={onNavigate}
        onView={onView}
        onSelectEvent={(event: RBCEvent) => handleSelectEvent(event)}
        onSelectSlot={handleSelectSlot}
        onEventDrop={(args) => handleEventDrop(args as { event: RBCEvent; start: Date; end: Date })}
        onEventResize={(args) => handleEventResize(args as { event: RBCEvent; start: Date; end: Date })}
        eventPropGetter={eventPropGetter}
        dayPropGetter={dayPropGetter}
        messages={messages}
        formats={{
          dayFormat: 'd',
          weekdayFormat: 'EEE',
          monthHeaderFormat: 'MMMM yyyy',
          dayHeaderFormat: 'EEEE, dd. MMMM yyyy',
          dayRangeHeaderFormat: ({ start, end }) => 
            `${format(start, 'dd. MMMM', { locale: de })} – ${format(end, 'dd. MMMM yyyy', { locale: de })}`,
          agendaDateFormat: 'EEEE, dd. MMMM',
          agendaTimeFormat: 'HH:mm',
          agendaTimeRangeFormat: ({ start, end }) => 
            `${format(start, 'HH:mm', { locale: de })} – ${format(end, 'HH:mm', { locale: de })}`,
          timeGutterFormat: 'HH:mm',
          eventTimeRangeFormat: ({ start, end }) => 
            `${format(start, 'HH:mm', { locale: de })} – ${format(end, 'HH:mm', { locale: de })}`,
          dateFormat: 'd',
          selectRangeFormat: ({ start, end }) =>
            `${format(start, 'dd. MMM', { locale: de })} – ${format(end, 'dd. MMM', { locale: de })}`
        }}
        toolbar={false}
        selectable
        draggableAccessor={(event: RBCEvent) => !toCalendarEventViewModel(event)?.resource.privateAppointment}
        resizableAccessor={(event: RBCEvent) => !toCalendarEventViewModel(event)?.resource.privateAppointment}
        resizable
        popup
        showMultiDayTimes
        scrollToTime={initialScrollTimeRef.current}
        enableAutoScroll
        step={30}
        timeslots={2}
        views={[Views.MONTH, Views.WEEK, Views.DAY, Views.AGENDA]}
        defaultView={Views.WEEK}
        components={{
          event: TimeGridEvent as React.ComponentType<EventProps<RBCEvent>>,
          week: {
            header: WeekHeader,
          },
          month: {
            event: MonthEvent as React.ComponentType<EventProps<RBCEvent>>,
          },
        }}
        className="rbc-calendar"
        style={{ height: '100%', minHeight: 0 }}
      />
    </div>
  );
}

export { ProperReactBigCalendar };
