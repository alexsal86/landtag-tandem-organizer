import type { Demographic } from "./types";
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ElectionAnalysis from './ElectionAnalysis';

const queries = vi.hoisted(() => ({ years: vi.fn(), demographics: [] as Demographic[] }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'user-1' }, loading: false }) }));
const result = { data: [], isLoading: false, error: null, refetch: vi.fn() };
vi.mock('./useElectionAnalysis', () => ({
  useAnalysisYears: (enabled: boolean) => {
    queries.years(enabled);
    return { ...result, data: [2026, 2021, 2006, 1988, 1952].map((year, index) => ({ year, period_number: 18 - index })) };
  },
  useAnalysisRows: (section: string) => section === 'demographics' ? { ...result, data: queries.demographics } : result,
  useStateComparisonSeries: () => result,
}));
vi.mock('./StateShareChart', () => ({ StateShareChart: () => null }));
vi.mock('./StateSeatDistribution', () => ({ StateSeatDistribution: () => null }));
vi.mock('./StateHistoryPanels', () => ({
  StateHistoryPanel: ({ year, initiallyShowTurnout }: { year: number; initiallyShowTurnout: boolean }) => <p>Historie {year} {initiallyShowTurnout ? 'mit Wahlkreisen' : ''}</p>,
  FlowMatrixPanel: () => <p>Wanderungsmatrix</p>,
  WorkbookAuditPanel: ({ year }: { year: number }) => <p>Quellenprotokoll {year}</p>,
  WorkbookSourceNotice: () => null,
}));
vi.mock('./DeputyDirectory', () => ({ default: () => <p>Personenarchiv</p> }));
vi.mock('./research/ResearchWorkbench', () => ({ default: ({ section, year }: { section: string; year: number }) => <p>Modul {section} {year}</p> }));

function Location() {
  const location = useLocation();
  const navigate = useNavigate();
  return <><output aria-label="Auswahl-URL">{location.search}</output><button onClick={() => navigate(-1)}>Zurück</button><button onClick={() => navigate(1)}>Vorwärts</button></>;
}
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
function open(query: string) {
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/daten?${query}`]}><ElectionAnalysis /><Location /></MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Navigation der Wahlanalyse', () => {
  beforeEach(() => { queries.demographics = []; });
  it('zeigt vier Säulen und nur deren Unterauswahl, unterstützt Browsernavigation', async () => {
    open('dataTab=land&sub=state');
    expect(within(screen.getByRole('navigation', { name: 'Datenbereiche' })).getAllByRole('button')).toHaveLength(4);
    expect(screen.queryByRole('button', { name: 'Wahlkreisvergleich' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Wahlkreise & Regionen' }));
    await screen.findByText('Modul profile 2026');
    expect(screen.getByLabelText('Auswahl-URL')).toHaveTextContent('dataTab=wahlkreise&sub=profile');
    expect(screen.getByRole('button', { name: 'Wahlkreisvergleich' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zurück' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Aktuelle Wahl' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Vorwärts' }));
    await screen.findByText('Modul profile 2026');
  });

  it('öffnet den gesetzlichen Rechner direkt und behält die Forschung separat', async () => {
    open('dataTool=rechner&analysisYear=2021');
    await screen.findByText('Modul seats 2026');
    expect(screen.queryByRole('button', { name: 'Sitzrechner & weitere Werkzeuge' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Szenariolabor & Typologien' }));
    await screen.findByText('Modul research 2021');
    expect(screen.getByLabelText('Auswahl-URL')).not.toHaveTextContent('researchTool=seats');
  });

  it('zeigt Datenprüfung und Quellenabgleich auch mit alten Parametern nicht mehr unter Daten', async () => {
    open('dataTab=wahlkreise&sub=profile&analysisYear=2021&analysisCheck=sources');
    await screen.findByText('Modul profile 2021');
    expect(screen.queryByRole('button', { name: 'Quellenabgleich' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Datenqualität' })).not.toBeInTheDocument();
    expect(screen.queryByText('Quellenprotokoll 2021')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Wahl für Datenprüfung')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Auswahl-URL')).not.toHaveTextContent('analysisCheck=');
  });

  it('öffnet das Personenarchiv ohne die Wahljahre abzufragen', async () => {
    open('dataTab=parlament&sub=deputies');
    await screen.findByText('Personenarchiv');
    expect(queries.years).toHaveBeenLastCalledWith(false);
    expect(screen.queryByLabelText('Wahl / Legislaturperiode')).not.toBeInTheDocument();
  });

  it('erhält auch historische Wahlkreisansichten aus älteren Importen', async () => {
    open('dataTab=wahlkreise&sub=profile&analysisYear=1988');
    await screen.findByText('Modul profile 1988');
    expect(screen.getByLabelText('Wahl / Legislaturperiode')).toHaveValue('1988');
  });

  it('ordnet die Altersgruppe neben Geschlecht ein und behält die Tabellenfilterung', () => {
    queries.demographics = [
      { year: 2026, ballot: 'second', party: 'CDU', age_group: 'Insgesamt', gender: 'Insgesamt', share: 25, notes: 'Statistikhinweis' },
      { year: 2026, ballot: 'second', party: 'CDU', age_group: '16–24', gender: 'Insgesamt', share: 33.3, notes: null },
    ];
    open('dataTab=land&sub=demographics&analysisYear=2026');
    const gender = screen.getByLabelText('Geschlecht');
    const age = screen.getByLabelText('Altersgruppe für die Tabelle');
    expect(gender.parentElement?.parentElement).toContainElement(age);
    fireEvent.change(age, { target: { value: '16–24' } });
    const table = screen.getByRole('table');
    expect(within(table).getByText('33,3 %')).toBeInTheDocument();
    expect(within(table).queryByText('25 %')).not.toBeInTheDocument();
    const note = screen.getByText(/Repräsentative Wahlstatistik:/);
    expect(table.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('erhält alte Beteiligungslinks samt ausgewählter Wahl', async () => {
    open('analysisSection=turnout&analysisYear=2021&analysisBallot=single');
    await screen.findByText('Historie 2021 mit Wahlkreisen');
    expect(screen.getByLabelText('Auswahl-URL')).toHaveTextContent('sub=history');
    expect(screen.getByLabelText('Auswahl-URL')).toHaveTextContent('historyDetails=turnout');
  });
});
